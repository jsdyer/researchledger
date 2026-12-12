import test from 'node:test';
import assert from 'node:assert/strict';
import {citationURL, readCitations} from '../web/citation-model.mjs';

const search = {kind:'search',query:'https://doi.org/10.7717/PeerJ.1657'};
const paper = {source:'MED',id:'27004149'};
test('A DOI selects one paper. A title stays a query and a cursor stays on the EBI host.', () => {
  const url = new URL(citationURL(search));
  assert.equal(url.origin, 'https://www.ebi.ac.uk');
  assert.equal(url.searchParams.get('query'),'DOI:"10.7717/peerj.1657"');
  const request = {...search,query:'harbour & ship noise'};
  const page = readCitations(request,{hitCount:15,nextCursorMark:'Q+1/=',nextPageUrl:'https://example.net/',
    resultList:{result:[{...paper,title:'Noise &amp; &lt;i&gt;sound&lt;/i&gt;',citedByCount:0,pubYear:'2016'}]}});
  assert.equal(page.papers[0].title,'Noise & sound');
  assert.equal(page.papers[0].count,0);
  assert.equal(page.papers[0].year,2016);
  const next = new URL(citationURL(page.next));
  assert.equal(next.origin,url.origin);
  assert.equal(next.searchParams.get('cursorMark'),'Q+1/=');
  assert.equal(next.searchParams.get('query'),request.query);
  assert.throws(()=>citationURL({...search,query:'  '}));
});
test('Citing and cited papers use distinct lists. Link by source and ID, never a title.', () => {
  const request = {kind:'citations',paper};
  const page = readCitations(request,{hitCount:9,citationList:{citation:[{source:'PPR',id:'PPR740'}]}});
  assert.equal(page.papers[0].link,'https://europepmc.org/article/PPR/PPR740');
  assert.match(citationURL(page.next),/MED\/27004149\/citations\?format=json&page=2&pageSize=8$/);
  assert.throws(()=>readCitations(request,{hitCount:1,referenceList:{reference:[paper]}}));
  const refs = {kind:'references',paper};
  assert.match(citationURL(refs),/MED\/27004149\/references\?format=json&page=1&pageSize=8$/);
  const result = readCitations(refs,{hitCount:2,referenceList:{reference:[{title:'Unmatched'}, {...paper,id:'../x'}]}});
  assert.deepEqual(result.papers.map(row=>row.link),['','']);
  assert.equal(result.next,null);
  assert.deepEqual(readCitations(request,{hitCount:0}).papers,[]);
});
test('No invented article URLs or malformed responses', () => {
  for (const id of ['..','1?other','JS/12',null]) {
    assert.throws(()=>citationURL({kind:'references',paper:{...paper,id}}));
  }
  assert.throws(()=>citationURL({kind:'article',paper}));
  assert.throws(()=>readCitations(search,{}));
  assert.throws(()=>readCitations(search,{hitCount:1,resultList:{result:{}}}));
});
