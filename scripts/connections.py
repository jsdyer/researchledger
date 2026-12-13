"""Build a dated, identifier-linked index. No abstracts, people or contact details."""
from collections import defaultdict
import csv, json, re, sys, io
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import zipfile, shutil, datetime
ROOT = Path(__file__).resolve().parents[1]
EXPORT = 'https://reporter.nih.gov/exporter/'
YEARS = range(2008,2026)
BC = {'BRITISH COLUMBIA CANCER AGENCY','UNIVERSITY OF BRITISH COLUMBIA','UNIVERSITY OF VICTORIA'}
def text(value):
    return ' '.join(re.sub(r'</?[^>]+>', '', value or '').split())

def get(out,url):
    if not out.exists():
        print('Fetching',out.name,flush=True)
        tmp = out.with_suffix('.part')
        with urlopen(Request(url,headers={'User-Agent':'Research Ledger (coolcode.ca/researchledger/)'}),timeout=180) as src,tmp.open('wb') as dst:
            shutil.copyfileobj(src,dst)
        tmp.replace(out)

def sources(folder):
    folder.mkdir(parents=True,exist_ok=True)
    get(folder/'patents.csv',EXPORT+'patents/download')
    for y in YEARS:
        get(folder/f'{y}.zip',EXPORT+'LinkTables/Download/'+str(y))
        get(folder/f'{y}-p.zip',EXPORT+'Publications/Download/'+str(y))
    start = 1
    while True:
        file=folder/f'dc{start}'
        args={'query':'fundingReferences.awardNumber:R01*','resource-type-id':'dataset','page[size]':1000,'page[number]':start,
              'fields[dois]':'doi,fundingReferences,relatedIdentifiers,titles,publicationYear'}
        get(file,'https://api.datacite.org/dois?'+urlencode(args))
        j=json.loads(file.read_bytes())
        if start>=j['meta']['totalPages']:break
        start+=1

def numbers(award):
    # Require a complete NIH core number with activity, institute and six digits.
    return re.findall(r'(?<![A-Z0-9])(?:[1-9])?(R01[A-Z]{2}[0-9]{6})(?![0-9])',re.sub(r'\bR01[\s-]*([A-Z]{2})[\s-]*(\d{6})',r'R01\1\2',str(award).upper()))

def collect(folder):
    patents=defaultdict(dict)
    canada=set()
    for r in csv.DictReader((folder/'patents.csv').open(encoding='utf-8-sig',errors='replace')):
        org=text(r['PATENT_ORG_NAME'])
        proj=r['PROJECT_ID']
        pat=r['PATENT_ID']
        if not re.fullmatch(r'[A-Z0-9]{3}[A-Z]{2}\d{6}',proj) or not re.fullmatch(r'\d{6,9}',pat):continue
        patents[proj][pat]=[pat,text(r['PATENT_TITLE']),org]
        if org in BC:canada.add(proj)
    datasets=defaultdict(dict)
    for path in sorted(folder.glob('dc[0-9]*')):
        for d in json.loads(path.read_bytes())['data']:
            a=d['attributes']
            if not re.fullmatch(r'10\.\d+/[^\s?#]+',a['doi']) or not a.get('titles'):continue
            for r in a.get('fundingReferences',[]):
                for proj in numbers(r.get('awardNumber')):
                    if proj in patents:
                        datasets[proj][a['doi']]=[a['doi'],text(a['titles'][0]['title']),a['publicationYear'],text(r['awardNumber']),text(r.get('funderName'))]
    return {k:{'id':k,'bc':k in canada,'patents':sorted(patents[k].values()),'datasets':sorted(datasets[k].values()),'papers':[]} for k in sorted(canada|set(datasets))}
def rows(path):
    with zipfile.ZipFile(path) as f:
        names=[n for n in f.namelist() if n.endswith('.csv')]
        assert len(names)==1,path
        with f.open(names[0]) as stream:
            yield from csv.reader(io.TextIOWrapper(stream,encoding='utf-8-sig',errors='replace',newline=''))
def build(folder):
    projects=collect(folder)
    print('Projects',len(projects),[k for k,v in projects.items() if v['bc']],flush=True)
    links=defaultdict(set)
    for y in YEARS:
        data=rows(folder/f'{y}.zip')
        fields=next(data); pi=fields.index('PMID'); gi=fields.index('PROJECT_NUMBER')
        for row in data:
            if row and row[gi] in projects and row[pi].isdigit():links[row[pi]].add(row[gi])
    per=defaultdict(dict)
    for y in YEARS:
        data=rows(folder/f'{y}-p.zip')
        fields=next(data)
        p,t,yy,j=[fields.index(k) for k in ('PMID','PUB_TITLE','PUB_YEAR','JOURNAL_TITLE')]
        for row in data:
            if not row or len(row)<=max(p,t,yy,j) or row[p] not in links or not row[t] or not row[yy].isdigit() or int(row[yy]) not in YEARS:continue
            for proj in links[row[p]]:
                per[proj][row[p]]=[row[p],text(row[t]),int(row[yy]),text(row[j])]
        print(y,len(per),sum(map(len,per.values())),flush=True)
    for k,r in projects.items():
        r['papers']=sorted(per[k].values(),key=lambda x:(-x[2],x[0]))
    keep=[r for k,r in projects.items() if r['papers']]
    assert len(keep)>80 and any(r['bc'] for r in keep) and any(r['datasets'] for r in keep)
    obj=dict(checked=datetime.date.today().isoformat(),projects=keep)
    file=ROOT/'web/data/connections.json'
    file.with_suffix('.tmp').write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n')
    file.with_suffix('.tmp').replace(file)
    print('Complete',len(keep),file.stat().st_size)
if __name__=='__main__':
    folder=Path(sys.argv[1])
    if '--offline' not in sys.argv:sources(folder)
    build(folder)
