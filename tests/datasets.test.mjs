import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {datasetURL,datasetPage,doiURL,sampleSpec,validateSpec,countries} from '../web/dataset-model.mjs';

const spec=sampleSpec(2026);
test('affiliations and publication years are separate from registration and geography',()=>{
  assert.equal(new Set(countries).size,249);
  const url=new URL(datasetURL(spec,'CA'));
  assert.equal(url.origin,'https://api.datacite.org');
  assert.equal(url.searchParams.get('query'),'"sea ice" AND publicationYear:[2016 TO 2025]');
  assert.equal(url.searchParams.get('resource-type-id'),'dataset');
  assert.equal(url.searchParams.get('affiliation-country'),'CA');
  const world=new URL(datasetURL({...spec,codes:['world'],topic:'Māori & fisheries'},'world',4));
  assert.equal(world.searchParams.has('affiliation-country'),false);
  assert.equal(world.searchParams.get('page[number]'),'4');
  assert.match(world.searchParams.get('query'),/Māori & fisheries/);
  for(const bad of [{topic:'x" OR *'},{topic:' '},{from:2026,to:2025},{codes:['CA','CA']},{codes:['XYZ']}]){
    assert.throws(()=>validateSpec({...spec,...bad}));
  }
  assert.throws(()=>datasetURL(spec,'GB',1251));
});
test('DataCite totals stay separate from page length, and only valid DOI links resolve',()=>{
  const row={id:'10.1234/ABC',attributes:{types:{resourceTypeGeneral:'Dataset'},publicationYear:2023,
    titles:[{title:'<b>Fisheries</b>'}],relatedIdentifiers:[
      {relatedIdentifierType:'DOI',relatedIdentifier:'https://doi.org/10.2345/related',relationType:'IsSupplementTo'},
      {relatedIdentifierType:'URL',relatedIdentifier:'javascript:alert()'}]}};
  const result={meta:{total:9,page:2},data:[row]};
  const page=datasetPage(result,spec,'CA',2);
  assert.equal(page.total,9);assert.equal(page.items.length,1);
  assert.deepEqual(page.items[0].related,[{relation:'is supplement to',id:'10.2345/related'}]);
  assert.equal(doiURL('10.1234/ABC?x'),'https://doi.org/10.1234/abc%3Fx');
  assert.equal(doiURL('javascript:alert()'),'');
  assert.throws(()=>datasetPage({...result,data:[]},spec,'CA',2));
  row.attributes.publicationYear=2026;
  assert.throws(()=>datasetPage(result,spec,'CA',2));
  assert.deepEqual(datasetPage({meta:{total:0,page:1},data:[]},spec,'GB').items,[]);
});
test('saved example contains both countries and a complete first page',()=>{
  const {checked,spec,sides}=JSON.parse(readFileSync('web/data/datasets.json','utf8'));
  assert.ok(Number.isFinite(Date.parse(checked)));
  assert.deepEqual(sides.map(s=>s.code),['CA','GB']);
  assert.equal(spec.to-spec.from,9);
  for(const side of sides){
    assert.equal(side.items.length,Math.min(8,side.total));
    for(const item of side.items){
      assert.ok(doiURL(item.id));assert.ok(item.year>=spec.from&&item.year<=spec.to);
      assert.ok(!('descriptions' in item));
    }
  }
});
