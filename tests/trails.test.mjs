import test from 'node:test';
import assert from 'node:assert/strict';
import {initialTrends,bestPair,sharedReferences,chartData,citation,crossrefURL,exactDOI,phrase,pubmedURL} from '../web/trail-model.mjs';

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

test('Data Drawer links select saved series and year only on initial trend view',()=>{
  const series=['SciX','PubMed'].flatMap(index=>['wildfire','Sea ice','microplastics'].map(name=>({index,name})));
  series.push({index:'PubMed',name:'local visitor phrase',live:true});
  const open=search=>initialTrends(series,[2020,2021,2022],search);
  assert.deepEqual(open('?view=trends&index=PubMed&topic=microplastics&year=2021'),{selected:[5,2],yearIndex:1});
  assert.deepEqual(open('?view=trends&index=SciX&topic=sea-ice&other=wildfire&year=2020'),{selected:[1,0],yearIndex:0});
  assert.deepEqual(open('?view=trends&index=SciX&topic=sea-ice&other=sea-ice&year=2020.0'),{selected:[1,4],yearIndex:2});
  for (const s of ['?view=trails&index=PubMed&topic=sea-ice&year=2020','?view=trends&index=PubMed&topic=local-visitor-phrase&year=2030','?view=trends&index=unrecognized&topic=wildfire']){
    assert.deepEqual(open(s), {selected:[0,3],yearIndex:2});
  }
});
