import test from 'node:test';
import assert from 'node:assert/strict';
import {bestPair,sharedReferences,chartData,citation,crossrefURL,exactDOI,phrase,pubmedURL} from '../web/trail-model.mjs';

test('Indexes only share exact normalized DOIs',()=>{
  assert.deepEqual(citation({DOI:'10.1234/ABC',title:['<i>Book</i>'],published:{'date-parts':[[2006]]},reference:[
    {DOI:'10.1234/ABC'},{DOI:'DOI:10.1234/DEF'},{DOI:'10.1234/def'}, {DOI:'junk'}]}, '10.1234/abc'),
    {id:'10.1234/abc',title:'Book',year:2006,refs:['10.1234/def']});
  assert.throws(()=>citation({DOI:'10.1234/abc'},'10.1234/other'));
  assert.throws(()=>exactDOI('10.1234/../secret'));
  assert.equal(crossrefURL('https://doi.org/10.1234/a?b'),'https://api.crossref.org/works/10.1234/a%3Fb');
  assert.equal(new URL(crossrefURL('wildfire & parks')).searchParams.get('query.bibliographic'),'wildfire & parks');
  assert.throws(()=>crossrefURL('https://unrelated.net/'));
});
test('Pairs maximize verifiable shared links and ignore duplicates',()=>{
  assert.deepEqual(sharedReferences(['b','b','c'],['b','c']),['b','c']);
  assert.deepEqual(bestPair({a:['d','b'],b:['d','a'],c:['x','d','a']}),['b','c']);
});
test('Scales have consistent denominators including an empty year',()=>{
  assert.deepEqual(chartData([[1,2],[4,0]],false),[[25,50],[100,0]]);
  assert.deepEqual(chartData([[1,2],[4,0],[0,0]],true),[[50,100],[100,0],[0,0]]);
  assert.throws(()=>chartData([[-1]],false));
});
test('PubMed requests are bounded to the title and publication year',()=>{
  assert.equal(phrase('   heat   waves   '),'heat waves');
  assert.throws(()=>phrase('virus[All Fields]'));
  assert.throws(()=>phrase('x" OR "y'));
  const url=new URL(pubmedURL('heat waves',2019));
  assert.equal(url.searchParams.get('term'),'"heat waves"[Title] AND 2019[dp]');
  assert.equal(url.searchParams.get('retmax'),'0');
  assert.equal(url.searchParams.has('api_key'),false);
});
