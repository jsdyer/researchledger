"""Compare two small CiNii Research title searches. Persist only derived observations."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
KEY = 'CINII_APP_ID'
SOURCE = 'https://cir.nii.ac.jp/opensearch/articles'
MAX_BYTES = 5_000_000
ERRORS = ('missing', 'rejected', 'quota', 'upstream', 'invalid')


class Failure(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def require(condition):
    if not condition:
        raise ValueError('Invalid CiNii observation')


def fetch(token, term, limit):
    query = urlencode({'appid': token, 'title': term, 'lang': 'en', 'format': 'json',
                       'count': limit, 'start': 1, 'sortorder': 4})
    try:
        request = Request(SOURCE + '?' + query, headers={'User-Agent': 'CoolCode.ca Research Ledger',
                                                        'Accept': 'application/json, application/ld+json'})
        with build_opener(NoRedirect()).open(request, timeout=30) as response:
            require(response.status == 200)
            data = response.read(MAX_BYTES + 1)
    except HTTPError as exc:
        # No exception, URL, header, or provider text may reach a log or public file.
        reason = {401: 'rejected', 403: 'rejected', 429: 'quota'}.get(exc.code, 'upstream')
        if exc.code == 400:
            reason = 'rejected' if b'appid' in exc.read(8192).lower() else 'invalid'
        raise Failure(reason) from None
    except (OSError, URLError):
        raise Failure('upstream') from None
    require(len(data) <= MAX_BYTES)
    doc = json.loads(data)
    if isinstance(doc, dict) and ('error' in doc or 'errors' in doc):
        msg = str(doc.get('error', doc.get('errors'))).casefold()
        if 'appid' in msg or 'application id' in msg:
            raise Failure('rejected')
        raise Failure('invalid')
    return doc


def folded(s):
    return unicodedata.normalize('NFKC', s).casefold()


def check_pair(data):
    terms, limit = data['terms'], data['limit']
    require(isinstance(terms, list) and len(terms) == 2)
    require(all(isinstance(t, str) and 1 <= len(t) <= 64 and t.isprintable() and t.strip() == t for t in terms))
    require(folded(terms[0]) != folded(terms[1]))
    require(type(limit) is int and 1 <= limit <= 200)


def summarize(doc, config):
    total = doc['opensearch:totalResults']
    require(re.fullmatch(r'[1-9][0-9]{0,9}', str(total)))
    total = int(total)
    require(str(doc.get('opensearch:startIndex', 1)) == '1')
    items = doc['items']
    require(isinstance(items, list) and len(items) == min(total, config['limit']))
    rows = []
    for item in items:
        uri = item.get('@id') or item['link']['@id']
        match = re.fullmatch(r'https://cir\.nii\.ac\.jp/crid/([0-9]{10,24})/?(?:\?lang=(?:en|ja))?', uri)
        require(match)
        year = re.match(r'^([12]\d{3})(?:$|[-/])', str(item.get('prism:publicationDate', '')))
        title = item.get('title', '')
        if isinstance(title, list):
            title = ' '.join(t for t in title if isinstance(t, str))
        require(isinstance(title, str))
        title = folded(title)
        tags = [name for name, words in config['topics'].items() if any(folded(w) in title for w in words)]
        rows.append({'id': match[1], 'year': int(year[1]) if year else None, 'topics': tags})
    return dict(total=total, rows=rows)


def check_sample(sample):
    require(set(sample) == {'terms', 'limit', 'groups'})
    check_pair(sample)
    groups = sample['groups']
    require(isinstance(groups, list) and len(groups) == 2)
    for group in groups:
        require(set(group) == {'total', 'rows'} and type(group['total']) is int and 0 < group['total'] < 10**10)
        rows = group['rows']
        require(isinstance(rows, list) and len(rows) == min(group['total'], sample['limit']))
        ids = set()
        for row in rows:
            require(set(row) == {'id', 'year', 'topics'} and re.fullmatch('[0-9]{10,24}', row['id']))
            require(row['id'] not in ids)
            ids.add(row['id'])
            year = row['year']
            require(year is None or (type(year) is int and 1000 <= year <= 2999))
            tags = row['topics']
            require(isinstance(tags, list) and len(tags) == len(set(tags)) <= 40)
            require(all(re.fullmatch(r'[A-Za-z0-9 &-]{1,60}', t) for t in tags))


def verify(doc):
    require(set(doc) == {'status', 'checkedAt', 'lastSuccessAt', 'sample'})
    at, saved = doc['checkedAt'], doc['lastSuccessAt']
    require(doc['status'] in ('ok', *ERRORS))
    for stamp in (at, saved or at):
        require(re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ', stamp))
        datetime.fromisoformat(stamp)
    require((doc['status'] == 'ok') == (at == saved))
    require((saved is None) == (doc['sample'] is None))
    if saved is not None:
        require(saved <= at)
        check_sample(doc['sample'])


def collect(token, config, now, old=None, get=fetch, pause=time.sleep):
    stamp = now.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    if old:
        verify(old)
        require(old['checkedAt'] < stamp)
    try:
        if not token:
            raise Failure('missing')
        check_pair(config)
        groups = []
        for i, term in enumerate(config['terms']):
            if i:
                pause(2)
            groups.append(summarize(get(token, term, config['limit']), config))
        sample = dict(terms=config['terms'], limit=config['limit'], groups=groups)
        check_sample(sample)
        require(token not in json.dumps(sample, ensure_ascii=False))
        return dict(status='ok', checkedAt=stamp, lastSuccessAt=stamp, sample=sample)
    except Exception as exc:
        reason = exc.args[0] if isinstance(exc, Failure) and exc.args and exc.args[0] in ERRORS else 'invalid'
        return dict(status=reason, checkedAt=stamp, lastSuccessAt=old and old['lastSuccessAt'],
                    sample=old and old['sample'])


def build_health(stage):
    path = stage / 'data/cinii.json'
    if path.exists():
        doc = json.loads(path.read_bytes())
        verify(doc)
    else:
        doc = dict(status='pending', checkedAt=None, lastSuccessAt=None, sample=None)
        path.write_text(json.dumps(doc) + '\n')
    entry = {k: doc[k] for k in ('status', 'checkedAt', 'lastSuccessAt')}
    (stage / 'api-health.json').write_text(json.dumps([dict(key=KEY, **entry)]) + '\n')


def main():
    path = ROOT / 'web/data/cinii.json'
    old = json.loads(path.read_bytes()) if path.exists() else None
    config = json.loads((ROOT / 'web/cinii-config.json').read_bytes())
    doc = collect(os.getenv(KEY, '').strip(), config, datetime.now(timezone.utc), old)
    verify(doc)
    path.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + '\n')
    print('CiNii Research', doc['status'])
    if doc['status'] != 'ok':
        if not os.environ.get('GITHUB_OUTPUT'):
            raise SystemExit(1)
        with open(os.environ['GITHUB_OUTPUT'], 'a') as out:
            print('failed=true', file=out)


if __name__ == '__main__':
    main()
