"""CI browser check: saved metadata, real UI interactions, and a deterministic API fixture."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def cinii_check(browser, base):
    def row(i):
        return dict(id=str(1000000000000000000+i),year=2010+i,topics=['Pacific coast'] if i==2 else [])
    at='2026-12-18T00:00:00Z'
    sample=dict(terms=['Canada','カナダ'],limit=2,groups=[dict(total=521,rows=[row(1),row(2)]),
                                                   dict(total=240,rows=[row(2),row(3)])])
    for width in [360,1280]:
        page=browser.new_page(viewport={'width':width,'height':880})
        payload=dict(status='ok',sample=sample,checkedAt=at,lastSuccessAt=at)
        page.route('**/data/cinii.json',lambda route:route.fulfill(json=payload))
        page.goto(base+'?view=cinii')
        expect(page.locator('#cinii-count')).to_have_text('3 records')
        expect(page.locator('#cinii-summary')).to_contain_text('521')
        page.select_option('#cinii-set','both')
        expect(page.locator('#cinii-count')).to_have_text('1 record')
        expect(page.locator('#cinii-results a')).to_have_attribute('href','https://cir.nii.ac.jp/crid/1000000000000000002?lang=en')
        page.select_option('#cinii-topic','other')
        expect(page.locator('#cinii-count')).to_have_text('0 records')
        page.click('#cinii-reset')
        expect(page.locator('#cinii-count')).to_have_text('3 records')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.click('#ledger-show')
        page.click('#cinii-show')
        expect(page.locator('#cinii-board')).to_be_visible()
        payload.update(status='rejected',checkedAt='2026-12-19T00:00:00Z')
        page.reload()
        expect(page.locator('#cinii-status.warning')).to_contain_text('rejected access')
        expect(page.locator('#cinii-count')).to_have_text('3 records')
        payload.update(sample=None,lastSuccessAt=None)
        page.reload()
        expect(page.locator('#cinii-status')).to_contain_text('No earlier sample')
        expect(page.locator('#cinii-board')).to_be_hidden()
        page.close()


def main():
    screenshots=ROOT/'browser-checks'; screenshots.mkdir(exist_ok=True)
    records=json.loads((ROOT/'web/data/ledger.json').read_text())['captures'][0]['records']
    topic_count=sum('wildfire' in r['topics'] for r in records)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT/'dist',Path(temporary)/'researchledger')
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=temporary))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
                page=browser.new_page(viewport={'width':1440,'height':1100})
                errors=[]; page.on('pageerror',lambda error:errors.append(str(error)))
                page.goto(f'http://127.0.0.1:{server.server_port}/researchledger/')
                expect(page.locator('#record-count')).to_have_text(str(len(records)))
                expect(page.locator('#detail')).to_contain_text('Capture comparison')
                page.wait_for_selector('.group-link')
                base=page.url
                cinii_check(browser,base)
                assert page.evaluate("""() => [...document.querySelectorAll('.group-link')].every(a=>{
                    a.click();
                    return document.querySelectorAll('.record').length===Number(a.querySelector('strong').textContent)
                      && document.activeElement.id==='matches';
                })""")
                page.goto(base+'browse/')
                page.locator('.browse-link').first.click()
                expect(page.locator('#matches')).to_be_focused()
                expect(page.locator('.record.active')).to_have_count(1)
                page.locator('#reset-view').click()
                expect(page.locator('#record-count')).to_have_text(str(len(records)))
                page.locator('#surprise').click()
                first=page.locator('.record.active').get_attribute('data-doi')
                page.locator('#surprise').click()
                assert page.locator('.record.active').get_attribute('data-doi')!=first
                page.locator('#example').click()
                if not page.locator('.related-paper').count():
                    page.locator('#reset-view').click()
                    for row in page.locator('.record').all():
                        row.click()
                        if page.locator('.related-paper').count(): break
                next_title=page.locator('.related-paper span').first.inner_text()
                assert page.locator('.related-paper small').first.inner_text()
                page.locator('.related-paper').first.click()
                expect(page.locator('#detail h2')).to_have_text(next_title)
                page.goto(base)
                for width in (390,1440):
                    page.set_viewport_size({'width':width,'height':844})
                    page.locator('#find-paper').click()
                    expect(page.locator('#search-query')).to_be_focused()
                    page.locator('#institution').select_option('dal')
                    page.locator('#example').click()
                    expect(page.locator('#detail')).to_be_focused()
                    expect(page.locator('#detail')).to_contain_text('Award:')
                    expect(page.locator('#institution')).to_have_value('')
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                    page.locator('.return-record').click()
                    expect(page.locator('.record.active')).to_be_focused()
                    page.locator('.record').first.click()
                    if width == 390:
                        expect(page.locator('#detail')).to_be_focused()
                source_funder = '10.13039/501100008638'
                def funder_matches(record, award=''):
                    return any(f.get('DOI') == source_funder and (not award or any(award in a for a in f.get('award', [])))
                               for f in record['work'].get('funder', []))
                page.get_by_role('link', name='How to trace an award').click()
                expect(page.locator('h1')).to_have_text('Trace a funder and award in Crossref')
                expect(page.get_by_role('table')).to_contain_text('GCXE23P093')
                page.get_by_role('link', name='open that award search').click()
                expect(page.locator('#funder')).to_have_value(source_funder)
                expect(page.locator('#record-count')).to_have_text(str(sum(funder_matches(r, 'GCXE18P102') for r in records)))
                if sum(funder_matches(r) for r in records)>1:
                    page.locator(f'.more-funder[data-funder="{source_funder}"]').first.click()
                    expect(page.locator('#award')).to_have_value('')
                else:
                    page.locator('#award').fill('')
                expect(page.locator('#record-count')).to_have_text(str(sum(funder_matches(r) for r in records)))
                page.locator('#funder').select_option('missing')
                expect(page.locator('#award')).to_be_disabled()
                expect(page.locator('#record-count')).to_have_text(str(sum(not r['work'].get('funder') for r in records)))
                page.locator('#funder').select_option('')
                page.locator('#funder').focus()
                page.keyboard.press('Tab')
                expect(page.locator('#award')).to_be_focused()
                page.locator('[data-topic="wildfire"]').click()
                expect(page.locator('#record-count')).to_have_text(str(topic_count))
                page.locator('#filter').fill('no-record-could-match-this')
                expect(page.locator('#record-count')).to_have_text('0')
                page.locator('#filter').fill('')
                page.locator('.record').first.click()
                with page.expect_download() as download:
                    page.locator('#save-receipt').click()
                receipt=json.loads(Path(download.value.path()).read_text())
                assert receipt['provider']=='Crossref' and receipt['capturedAt'].endswith('Z')
                assert receipt['record']['DOI'].startswith('10.')
                with page.expect_download() as csv_download: page.locator('#export-csv').click()
                csv_text = Path(csv_download.value.path()).read_text()
                assert 'Crossref cited-by' in csv_text and receipt['capturedAt'] in csv_text
                assert 'Funding entries (JSON)' in csv_text
                page.screenshot(path=str(screenshots/'desktop.png'),full_page=True)
                fixture={'status':'ok','message':{'items':[{'DOI':'10.1234/test','title':['<img src=x onerror="alert(1)"> Fixture record'],'author':[{'given':'Test','family':'Researcher'}],'published':{'date-parts':[[2024,3]]},'is-referenced-by-count':0}],'total-results':1}}
                page.route('https://api.crossref.org/**',lambda route:route.fulfill(status=200,content_type='application/json',body=json.dumps(fixture)))
                page.locator('#discover summary').click()
                with page.expect_request('https://api.crossref.org/**') as sent:
                    page.locator('#live-examples button').first.click()
                from urllib.parse import parse_qs,urlsplit
                assert parse_qs(urlsplit(sent.value.url).query)['query']==[page.locator('#search-query').input_value()]
                expect(page.locator('#results')).to_contain_text('Fixture record')
                page.reload()
                expect(page.locator('#record-count')).to_have_text(str(len(records)))
                page.locator('#live-mode').click(); page.locator('#search-query').fill('fixture research'); page.locator('#search-submit').click()
                expect(page.locator('#results')).to_contain_text('Fixture record')
                assert page.locator('#results img').count()==0
                expect(page.locator('#detail')).to_contain_text('No funding metadata')
                page.locator('#funder').select_option('missing')
                expect(page.locator('#record-count')).to_have_text('1')
                page.locator('#funder').select_option('')
                page.locator('#award').fill('unknown')
                expect(page.locator('#record-count')).to_have_text('0')
                page.locator('#award').fill('')
                page.locator('#save-search').click()
                expect(page.locator('#saved-searches')).to_contain_text('fixture research')
                page.reload()
                expect(page.locator('#saved-searches')).to_contain_text('fixture research')
                page.locator('#institution').select_option('dal')
                expect(page.locator('#institution-feed a')).to_have_attribute('href','./feeds/dal.xml')
                feed=page.request.get(f'http://127.0.0.1:{server.server_port}/researchledger/feeds/dal.xml')
                assert feed.ok and '<rss' in feed.text()
                page.locator('#institution').select_option('')
                page.locator('#saved-mode').click()
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
                page.screenshot(path=str(screenshots/'mobile.png'),full_page=True)
                guide=browser.new_context(java_script_enabled=False,viewport={'width':390,'height':844}).new_page()
                base=f'http://127.0.0.1:{server.server_port}/researchledger/'
                guide.goto(base+'open-copies/')
                assert guide.locator('article').count()>0
                assert guide.get_by_role('link',name='OpenAlex record').count()>0
                assert guide.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
                checked=json.loads((ROOT/'web/data/open-copies.json').read_text())
                doi=next(iter(checked['records']))
                page.goto(base+'?paper='+doi)
                # Stable configuration DOIs may rotate out of the current Crossref sample.
                if any(r['work']['DOI']==doi for r in records):
                    expect(page.locator('#filter')).to_have_value(doi)
                    expect(page.locator('.open-copy')).to_contain_text('Saved check '+checked['checkedAt'][:10])
                page.locator('#live-mode').click()
                page.locator('#search-query').fill('fixture research')
                page.locator('#search-submit').click()
                expect(page.locator('#detail')).to_contain_text('Fixture record')
                requests=[]
                response={'doi':'https://doi.org/10.1234/test','id':'https://openalex.org/W123',
                          'open_access':{'is_oa':True},'best_oa_location':{'is_oa':True,'version':'acceptedVersion',
                          'source':{'display_name':'Public repository'},'landing_page_url':'https://repo.example/item'}}
                def lookup(route):
                    requests.append(route.request.url)
                    route.fulfill(status=200,content_type='application/json',body=json.dumps(response))
                page.route('https://api.openalex.org/**',lookup)
                expect(page.locator('.open-copy')).to_contain_text('Checking sends this DOI')
                page.get_by_role('button',name='Check OpenAlex').click()
                expect(page.locator('.open-copy')).to_contain_text('Accepted manuscript')
                expect(page.locator('.open-copy')).to_contain_text('Licence unreported')
                expect(page.get_by_role('link',name='Open landing page')).to_have_attribute('href','https://repo.example/item')
                page.get_by_role('button',name='Check OpenAlex').click()
                expect(page.locator('.open-copy')).to_contain_text('Reused this tab')
                assert len(requests)==1 and '/10.1234/test?' in requests[0]
                page.goto(base+'?view=trails')
                expect(page.locator('#paper-A option').first).to_be_attached()
                expect(page.locator('#paper-pair')).to_contain_text('references with DOIs')
                assert page.locator('#paper-A').input_value()!=page.locator('#paper-B').input_value()
                first=page.locator('#paper-A').input_value()
                page.locator('#trail-surprise').click()
                assert page.locator('#paper-A').input_value()!=first
                page.locator('#trail-back').click()
                assert page.locator('#paper-A').input_value()==first
                page.locator('#ref-filter').fill('nomatch-example-unique')
                expect(page.locator('#trail-refs .paper-row')).to_have_count(0)
                page.locator('#trends-show').click()
                expect(page.locator('#trend-board button')).to_have_count(10)
                page.locator('#trend-scale').select_option('shape')
                page.locator('#trend-board button').first.click()
                expect(page.locator('#trend-year')).to_contain_text('% of peak')
                for width in (320,390,1200):
                    page.set_viewport_size({'width':width,'height':800})
                    for name in ('trails','trends'):
                        page.locator('#'+name+'-show').click()
                        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                assert page.locator('#trend-scale').input_value()=='shape'
                page.locator('#ledger-show').click()
                expect(page.locator('#record-count')).to_have_text(str(len(records)))
                live_calls=[]
                page.on('request',lambda r: live_calls.append(r.url) if r.url.startswith('https://') else None)
                for params, series_a, series_b, year in [
                    ('index=PubMed&topic=microplastics&year=2021','PubMed · microplastics','SciX · microplastics','2021'),
                    ('index=SciX&topic=sea-ice&other=wildfire&year=2020','SciX · sea ice','SciX · wildfire','2020')]:
                    page.goto(base+'?view=trends&'+params)
                    expect(page.locator('#trend-A option:checked')).to_have_text(series_a)
                    expect(page.locator('#trend-B option:checked')).to_have_text(series_b)
                    expect(page.locator('#trend-year h2')).to_have_text(year)
                    page.locator('#trend-board button').first.click()
                    change=page.locator('#trend-year h2').inner_text()
                    page.click('#trails-show')
                    page.click('#trends-show')
                    expect(page.locator('#trend-year h2')).to_have_text(change)
                page.locator('#trend-year button').first.click()
                expect(page.locator('#dataset-from')).to_have_value(change)
                expect(page.locator('#dataset-to')).to_have_value(change)
                page.goto(base+'?view=datasets')
                expect(page.locator('#dataset-counts button')).to_have_count(2)
                expect(page.locator('#dataset-list-title')).to_contain_text('Canada')
                page.locator('#dataset-counts button').last.click()
                expect(page.locator('#dataset-list-title')).to_contain_text('United Kingdom')
                for width in (320,390,760,1280):
                    page.set_viewport_size({'width':width,'height':900})
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
                    if width in (390,1280):
                        page.screenshot(path=str(screenshots/f'datasets-{width}.png'),full_page=True)
                page.click('[data-fill=wildfire]')
                assert not live_calls, live_calls
                from urllib.parse import parse_qs,urlsplit
                def datacite(route):
                    q=parse_qs(urlsplit(route.request.url).query)
                    if 'fail' in q['query'][0]:
                        return route.fulfill(status=503)
                    n=int(q['page[number]'][0])
                    items=[{'id':f'10.1234/record{n}-{i}', 'attributes':{
                          'publicationYear':2022,'types':{'resourceTypeGeneral':'Dataset'},
                          'titles':[{'title':'<script>not markup</script>'}],
                          'relatedIdentifiers':[{'relatedIdentifierType':'DOI','relatedIdentifier':'10.1234/study','relationType':'References'}]
                          }} for i in range(8 if n==1 else 1)]
                    route.fulfill(status=200,content_type='application/json',body=json.dumps({'data':items,'meta':{'page':n,'total':9}}))
                page.route('https://api.datacite.org/**',datacite)
                page.select_option('#dataset-a','BR')
                page.click('#dataset-submit')
                expect(page.locator('#dataset-caption')).to_contain_text('wildfire')
                assert len(live_calls)==2
                expect(page.locator('#dataset-list-title')).to_contain_text('Brazil')
                assert not page.locator('#dataset-results script').count()
                page.locator('#dataset-results summary').first.click()
                expect(page.locator('#dataset-results details a').first).to_have_attribute('href','https://doi.org/10.1234/study')
                page.click('#dataset-next')
                expect(page.locator('#dataset-results li')).to_have_count(1)
                assert len(live_calls)==3
                page.click('#dataset-prev')
                expect(page.locator('#dataset-results li')).to_have_count(8)
                assert len(live_calls)==3
                page.fill('#dataset-query','fail')
                page.click('#dataset-submit')
                expect(page.locator('#dataset-status')).to_contain_text('previous results')
                expect(page.locator('#dataset-caption')).to_contain_text('wildfire')
                page.click('#dataset-restore')
                expect(page.locator('#dataset-caption')).to_contain_text('sea ice')
                europe = []
                def epmc(route):
                    url=urlsplit(route.request.url)
                    europe.append(url)
                    if url.path.endswith('/citations'):
                        data={'hitCount':1,'citationList':{'citation':[
                            {'source':'MED','id':'123','title':'Later paper','pubYear':2021}]}}
                    elif url.path.endswith('/references'):
                        data={'hitCount':1,'referenceList':{'reference':[
                            {'title':'Earlier paper','pubYear':1999}]}}
                    elif 'fail' in url.query:
                        return route.fulfill(status=503)
                    else:
                        data={'hitCount':1,'resultList':{'result':[
                            {'source':'MED','id':'27004149','title':'<img>Orcas','pubYear':'2016','citedByCount':2}]}}
                    route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
                page.route('https://www.ebi.ac.uk/**',epmc)
                page.goto(base+'?view=citations')
                expect(page.locator('#citation-form')).to_be_visible()
                assert not europe
                page.locator('#citation-examples button').first.click()
                expect(page.locator('#citation-list')).to_contain_text('<img>Orcas')
                assert not page.locator('#citation-list img').count()
                assert parse_qs(europe[0].query)['query']==['DOI:"10.7717/peerj.1657"']
                page.locator('#citation-list button').first.click()
                expect(page.locator('#citation-list')).to_contain_text('5 years later')
                expect(page.locator('#citation-summary')).to_contain_text('paper record reports 2')
                assert europe[-1].path.endswith('/MED/27004149/citations')
                for width in (320,390,760,1280):
                    page.set_viewport_size({'width':width,'height':900})
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
                page.locator('#citation-list button').last.click()
                expect(page.locator('#citation-list')).to_contain_text('22 years earlier')
                assert europe[-1].path.endswith('/MED/123/references')
                assert not page.locator('#citation-list button').count()
                page.click('#citation-back')
                page.click('#ledger-show')
                page.click('#citations-show')
                expect(page.locator('#citation-list')).to_contain_text('Later paper')
                assert len(europe)==3
                page.click('#citation-focus button')
                expect(page.locator('#citation-list')).to_contain_text('17 years earlier')
                assert europe[-1].path.endswith('/MED/27004149/references')
                page.fill('#citation-query','fail')
                page.click('#citation-form button')
                expect(page.locator('#citation-status')).to_contain_text('last results')
                expect(page.locator('#citation-list')).to_contain_text('Earlier paper')
                page.click('#ledger-show')
                page.locator('#detail').get_by_text('Find in Europe PMC').click()
                expect(page.locator('#citation-list')).to_contain_text('Orcas')
                assert parse_qs(europe[-1].query)['query'][0].startswith('DOI:"10.')
                assert not errors,errors
                browser.close()
            print('Browser checks passed: saved collection, filtering, receipt/CSV, live query, safe text and mobile layout')
        finally: server.shutdown()
if __name__=='__main__': main()
