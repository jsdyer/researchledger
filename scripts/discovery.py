"""Build browse links and a crawlable reading list from the same retained edition."""
from html import escape, unescape
from urllib.parse import urlencode, quote
import json
import re


def clean(value):
    return ' '.join(unescape(re.sub('<[^>]*>', '', str(value))).split())


def collections(capture, config, discovery):
    works = {r['work']['DOI'].lower(): r for r in capture['records']}
    groups = []

    def add(key, name, note, category, matches):
        if not re.fullmatch('[a-z0-9-]+',key) or any(g['id']==key for g in groups):
            raise ValueError('Invalid or repeated discovery key')
        ids = [k for k,r in works.items() if matches(r)]
        if ids:
            groups.append(dict(id=key,name=name,note=note,category=category,ids=ids))

    for key,name,note,*terms in discovery['themes']:
        add(key,name,note,'Topics',lambda r:any(t.casefold() in clean((r['work'].get('title') or [''])[0]).casefold() for t in terms))
    add('awards','Follow an award','Find papers with at least one deposited award identifier.','Evidence',lambda r:any(f.get('award') for f in r['work'].get('funder',[])))
    add('updates','Check an update','Inspect the direction and type of each Crossref update link.','Evidence',lambda r:r['work'].get('update-to'))
    add('related','Follow related versions','Inspect recorded links to other works or versions.','Evidence',lambda r:any(r['work'].get('relation',{}).values()))
    add('missing','Missing funding details','See what remains unknown when the deposit omits funders.','Evidence',lambda r:not r['work'].get('funder'))
    add('cited','Most cited in this sample','Start with the highest recorded Crossref counts. Counts are incomplete and depend on publication age.','Evidence',lambda r:(r['work'].get('is-referenced-by-count') or 0)>0)
    for i in config['institutions']:
        add('campus-'+i['id'],i['label'],'Papers retained by this university search after checking supplied affiliations.','Universities',lambda r:'institution-'+i['id'] in r.get('topics',[]))
    return works,groups


def generate(stage, metrics):
    def read(path):
        return json.loads((stage/path).read_text(encoding='utf8'))
    capture=read('data/ledger.json')['captures'][0]
    works,groups=collections(capture,read('config.json'),read('discovery.json'))
    stamp=capture['capturedAt']
    (stage/'data/discovery.json').write_text(json.dumps(dict(capturedAt=stamp,groups=groups),ensure_ascii=False)+'\n',encoding='utf8')
    directory=stage/'browse'
    directory.mkdir(exist_ok=True)
    cards=[]
    for group in groups:
        ids=group['ids']
        if group['id']=='cited':
            ids=sorted(ids,key=lambda k:works[k]['work'].get('is-referenced-by-count',0),reverse=True)
        examples=[]
        for key in ids[:2]:
            work=works[key]['work']
            title=escape(clean((work.get('title') or ['Untitled work'])[0]))
            url='../?'+urlencode(dict(paper=key))+'#detail'
            examples.append(f'<li><a href="{escape(url)}">{title}</a> · <a href="https://doi.org/{quote(key,safe="/")}">DOI</a></li>')
        label='paper' if len(ids)==1 else 'papers'
        cards.append(f'<article><p class="section-label">{escape(group["category"])}</p><h2>{escape(group["name"])}</h2><p>{escape(group["note"])}</p><ul>{"".join(examples)}</ul><a class="browse-link" href="../#explore={group["id"]}">Browse {len(ids)} {label} →</a></article>')
    title='Browse Canadian research by topic, evidence and university'
    description='Start with a paper on wildfire smoke, salmon, technology or health. Follow a funder, an award or a related publication in saved Crossref records.'
    canonical='https://coolcode.ca/researchledger/browse/'
    (directory/'index.html').write_text(f'''<!doctype html><html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · CoolCode</title><meta name="description" content="{description}"><link rel="canonical" href="{canonical}">
<meta property="og:title" content="{title}"><meta property="og:description" content="{description}"><meta property="og:url" content="{canonical}">
<link rel="stylesheet" href="../style.css">{metrics}</head>
<body><header class="topbar"><a href="../">← Research Ledger</a><a href="https://coolcode.ca/">CoolCode.ca</a></header>
<main class="reading"><p class="eyebrow">SAVED CROSSREF RECORDS · {escape(stamp[:10])}</p><h1>{title}</h1>
<p>Pick a title to inspect its metadata, or browse the group. This weekly sample contains {len(works)} distinct DOIs. A paper can appear in several groups. Topic groups use title keywords. University groups come from searches checked against supplied author affiliations. A Canadian search can include research from elsewhere.</p>
<p>The questions are reading prompts. Follow the DOI to check what the authors found. You can also <a href="../funding-records/">trace a funding award</a> or <a href="../open-copies/">look for an open copy</a>.</p>
<div class="reading-grid">{''.join(cards)}</div></main></body></html>''',encoding='utf8')
