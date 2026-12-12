"""Weekly bibliographic comparisons. Reject redirects and never log provider bodies, URLs or auth."""
from collections import Counter
from datetime import datetime, timezone
from html import unescape
import json
import os
from pathlib import Path
import re
import time
from collect import CONTACT
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, HTTPRedirectHandler, build_opener

OUT = Path(__file__).resolve().parents[1] / 'web' / 'data'
SCIX = 'https://api.adsabs.harvard.edu/v1/search/query'
PUBMED = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi'
S2 = 'https://api.semanticscholar.org/graph/v1/paper/batch'
CROSSREF = 'https://api.crossref.org/works/'
TOPICS = ['wildfire', 'air pollution', 'heat waves', 'microplastics', 'permafrost', 'sea ice', 'remote sensing', 'solar radiation']
LIMIT = 12_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Unavailable(Exception):
    pass


def key(name):
    token = os.environ.get(name, '').strip()
    if not token:
        raise Unavailable('missing configuration')
    return token


def request(url, headers=None, payload=None):
    common = {'User-Agent': 'CoolCodeResearchLedger/1.0 (+https://coolcode.ca/researchledger/)',
              'Accept': 'application/json', **(headers or {})}
    for attempt in range(2):
        try:
            with build_opener(NoRedirect()).open(Request(url, data=payload, headers=common), timeout=15) as res:
                raw = res.read(LIMIT + 1)
            if len(raw) > LIMIT:
                raise Unavailable('response too large')
            return json.loads(raw)
        except HTTPError as exc:
            if exc.code != 429 and exc.code < 500 or attempt:
                raise Unavailable(f'HTTP {exc.code}') from None
            wait = exc.headers.get('Retry-After', '3')
            if not wait.isdigit() or int(wait) > 12:
                raise Unavailable('rate limit') from None
            time.sleep(max(2, int(wait)))
        except OSError:
            if attempt:
                raise Unavailable('network') from None
            time.sleep(2)


def sci_years(data, years):
    pairs = data['facet_counts']['facet_fields']['year']
    if not isinstance(pairs, list) or len(pairs) % 2:
        raise ValueError()
    by_year = dict(zip(map(int, pairs[::2]), pairs[1::2]))
    values = [by_year.get(y, 0) for y in years]
    if any(type(v) is not int or v < 0 for v in values) or sum(values) != data['response']['numFound']:
        raise ValueError()
    return values


def scix(years):
    auth = {'Authorization': 'Bearer ' + key('SCIX_API_TOKEN')}
    result = {}
    for name in TOPICS:
        time.sleep(0.45)
        params = {'q': f'title:"{name}" year:[{years[0]} TO {years[-1]}]', 'rows': 0,
                  'facet': 'true', 'facet.field': 'year', 'facet.limit': 20, 'facet.mincount': 1}
        result[name] = sci_years(request(SCIX + '?' + urlencode(params), auth), years)
    return result


def pubmed(years):
    token = key('NCBI_API_KEY')
    result = {}
    for name in TOPICS:
        result[name] = []
        for year in years:
            time.sleep(.22)
            body = urlencode({'db': 'pubmed', 'term': f'"{name}"[Title] AND {year}[dp]',
                              'retmax': 0, 'retmode': 'json', 'tool': 'coolcode_researchledger',
                              'email': CONTACT, 'api_key': token}).encode()
            record = request(PUBMED, payload=body)['esearchresult']
            if record.get('errorlist') or not str(record['count']).isdigit():
                raise ValueError()
            result[name].append(int(record['count']))
    return result


def doi(value):
    d = str(value or '').strip().lower()
    if len(d) <= 300 and re.fullmatch(r'10\.\d{4,9}/[^\s<>"\\]+', d) and not {'.', '..'}.intersection(d.split('/')):
        return d
    return ''


def candidates():
    latest = json.loads((OUT / 'ledger.json').read_text())['captures'][0]['records']
    ids = [doi(r['work']['DOI']) for r in latest]
    # Keep both wildfire and water queries in the starting set.
    return list(dict.fromkeys(d for d in ids[:20]+ids[25:45] if d))


def useful_starts(ids):
    """Use Semantic Scholar only to prioritize candidate reference lists for independent verification."""
    headers = {'x-api-key': key('SEMANTIC_SCHOLAR_API_KEY'), 'Content-Type': 'application/json'}
    payload = json.dumps({'ids': ['DOI:' + d for d in ids]}).encode()
    rows = request(S2 + '?fields=externalIds,referenceCount', headers, payload)
    if not isinstance(rows, list) or len(rows) != len(ids):
        raise ValueError()
    chosen = []
    for d, row in zip(ids, rows):
        if row and doi((row.get('externalIds') or {}).get('DOI')) == d and (row.get('referenceCount') or 0) >= 5:
            chosen.append(d)
    if not chosen:
        raise ValueError()
    return chosen


def reference_graph(ids):
    edges, papers = {}, {}
    def fetch(d):
        time.sleep(.45)
        try:
            item = request(CROSSREF + quote(d, safe=''))['message']
        except Unavailable as exc:
            if str(exc) == 'HTTP 404':
                return []
            raise
        if doi(item.get('DOI')) != d or not item.get('title'):
            return []
        year = (item.get('published') or {}).get('date-parts', [[None]])[0][0]
        if not isinstance(year, int) or not 1500 <= year <= 2200:
            return []
        title = unescape(re.sub('<[^>]*>', '', item['title'][0])).strip()[:450]
        if not title:
            return []
        papers[d] = dict(title=title, year=year)
        refs = {doi(r.get('DOI')) for r in item.get('reference') or []} - {'', d}
        return sorted(refs)

    for d in ids:
        refs = fetch(d)
        if refs:
            edges[d] = refs
    counts = Counter(d for refs in edges.values() for d in refs)
    for d, _ in counts.most_common(20):
        if d not in papers:
            fetch(d)
    if len(edges) < 3 or len(counts) < 10:
        raise ValueError()
    return dict(papers=papers, edges=edges)


def run():
    now = datetime.now(timezone.utc)
    years = list(range(now.year - 10, now.year))
    results = {}
    def attempt(label, fn):
        try:
            data = fn()
            print(label, 'validated', flush=True)
            return data
        except Exception as e:
            print('::warning::' + label + ' unavailable. ' + (str(e) if isinstance(e, Unavailable) else type(e).__name__), flush=True)
    starts = attempt('Semantic Scholar internal DOI selection', lambda: useful_starts(candidates()))
    for vendor,fn in [('SciX',scix), ('PubMed',pubmed)]:
        result = attempt(vendor, lambda: fn(years))
        if result and sum(sum(v) for v in result.values()):
            results[vendor] = result
    graph = attempt('Crossref references', lambda: reference_graph(starts)) if starts else None
    if len(results) != 2 or not graph:
        print('Incomplete check. Retaining previous paper trails.')
        return
    stamp = now.isoformat(timespec='seconds')
    snapshot = dict(checked=stamp, years=years, series=results, **graph)
    status = dict(checked=stamp, topics=len(TOPICS), sources=len(graph['edges']),
                  references=len(set(d for refs in graph['edges'].values() for d in refs)))
    for name, value in [('trails', snapshot), ('trail-status', status)]:
        (OUT / (name + '.json')).write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':'))+'\n')
    print('Saved paper trails', status)


if __name__ == '__main__':
    run()
