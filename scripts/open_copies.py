"""Check a bounded, configurable set of exact DOI records without submitting personal contact data."""
from datetime import datetime, timezone
from html import escape
import json
from pathlib import Path
import subprocess
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
API = 'https://api.openalex.org/works/https://doi.org/'
FIELDS = 'id,doi,display_name,open_access,best_oa_location,updated_date'


def fetch(doi):
    url = API + quote(doi,safe='/') + '?' + urlencode({'select':FIELDS})
    for attempt in range(3):
        try:
            req = Request(url, headers={'User-Agent':'CoolCode Research Ledger (+https://coolcode.ca/researchledger/)'})
            with urlopen(req,timeout=35) as response:
                return json.load(response)
        except HTTPError as err:
            if err.code == 404:
                return None
            if err.code not in (429,500,502,503,504) or attempt == 2:
                raise
            raw_delay = err.headers.get('Retry-After','2')
            if not raw_delay.isdecimal():
                raise
            delay = int(raw_delay)
            if delay > 40:
                raise
            time.sleep(max(delay, 2**attempt))


def collect():
    ids = json.loads((ROOT/'web/config.json').read_text())['openCopyExamples']
    if not ids or len(ids) != len(set(ids)):
        raise ValueError('Expected a nonempty list of distinct example DOIs')
    entries = [{'doi':doi,'work':fetch(doi)} for doi in ids]
    normalized = subprocess.run(['node',str(ROOT/'scripts/normalize-copies.mjs')],input=json.dumps(entries),
                                text=True,check=True,capture_output=True)
    rows = json.loads(normalized.stdout)
    now = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00','Z')
    payload = {'checkedAt':now,'count':len(rows),'records':{row['doi']:row for row in rows}}
    path = ROOT/'web/data/open-copies.json'
    stage = path.with_suffix('.tmp')
    stage.write_text(json.dumps(payload,indent=2,ensure_ascii=False)+'\n')
    stage.replace(path)


def link(url, label):
    return f'<a href="{escape(url,quote=True)}">{escape(label)}</a>'


def generate(stage):
    data = json.loads((stage/'data/open-copies.json').read_text())
    entries = []
    versions = {'publishedVersion':'Published version','acceptedVersion':'Accepted manuscript','submittedVersion':'Submitted manuscript'}
    for doi,row in data['records'].items():
        lines = [f'<article><h3>{escape(row.get("title",doi))}</h3>',
                 '<p>DOI '+link('https://doi.org/'+quote(doi,safe='/'),doi)+'</p>']
        if row['status'] == 'listed':
            version = versions.get(row['version'],row['version'] or 'Version unreported')
            licence = (row['license'] or 'Unreported').upper()
            lines.append('<p>'+escape(version)+' · '+escape(row['venue'] or 'Publication venue unreported')+
                         (' · '+escape(row['organization']) if row.get('organization') else '')+' · Licence '+escape(licence)+'</p>')
            links = [link(row[key],label) for key,label in [('landing','Open landing page'),('pdf','Open PDF')] if row[key]]
            lines.append('<p>'+' · '.join(links)+' · '+escape(row['host'])+'</p>')
        else:
            message = 'No matching OpenAlex DOI record.' if row['status']=='not-indexed' else 'No open location listed for this DOI.'
            lines.append('<p>'+message+'</p>')
        evidence = [link('../?'+urlencode({'paper':doi})+'#workspace','Inspect this DOI in Research Ledger')]
        if row.get('source'):
            evidence.append(link(row['source'],'OpenAlex record'))
        entries.append(''.join(lines)+'<p>'+' · '.join(evidence)+'</p></article>')
    path=stage/'open-copies/index.html'
    path.write_text(path.read_text().replace('{{CHECK_DATE}}',escape(data['checkedAt'][:10])).replace('{{EXAMPLES}}',''.join(entries)))


if __name__ == '__main__':
    collect()
