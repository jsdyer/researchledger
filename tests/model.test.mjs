import test from 'node:test';
import assert from 'node:assert/strict';
import {connections,normalize,doi,dateParts,filterRecords,searchURL,citation,csv,compareRecord,histogram,fundingGroups,fundingMatches} from '../web/model.mjs';
const raw={DOI:'10.1234/Example',title:['Research <i>record</i>'],author:[{given:'A',family:'Researcher'}],publisher:'Publisher',published:{'date-parts':[[2020,2]]},'is-referenced-by-count':4,funder:[{name:'Funding Council',award:['123']}],'update-to':[{DOI:'10.1234/previous',type:'correction',updated:{'date-parts':[[2021,1,3]]}}]};
test('normalizes identifiers, partial dates, funding and directional update metadata',()=>{const r=normalize(raw,['water']);assert.equal(r.id,'10.1234/example');assert.equal(r.title,'Research record');assert.equal(r.published,'2020-02');assert.deepEqual(r.funders[0].awards,['123']);assert.equal(r.updates[0].kind,'correction');assert.equal(r.updates[0].id,'10.1234/previous');assert.equal(r.citations,4);assert.equal(doi('https://doi.org/10.1234/TEST'),'10.1234/test');assert.equal(doi('javascript:alert(1)'),'');assert.equal(dateParts({}),'');});
test('missing metadata is preserved as unknown, distinct from zero citations',()=>{const r=normalize({DOI:'10.1234/x'});assert.equal(r.citations,null);assert.deepEqual(r.updates,[]);assert.equal(r.published,'');assert.equal(normalize({...raw,'is-referenced-by-count':0}).citations,0);});
test('live queries encode untrusted terms and dates and keep fixed provider host',()=>{const u=new URL(searchURL({query:'government & privacy',mode:'topic',from:'2020-01-01',until:'2025-01-01'}));assert.equal(u.hostname,'api.crossref.org');assert.equal(u.searchParams.get('query'),'government & privacy');assert.equal(u.searchParams.get('mailto'),'jeffdyer@gmail.com');assert.equal(u.searchParams.get('filter'),'from-pub-date:2020-01-01,until-pub-date:2025-01-01');assert.throws(()=>searchURL({query:'x',from:'2025',until:'2020'}),/start date/);assert.throws(()=>searchURL({query:'bad',mode:'doi'}),/Enter a DOI/);assert.equal(new URL(searchURL({query:'https://doi.org/10.1234/test',mode:'doi'})).pathname,'/works/10.1234%2Ftest');});
test('filters search authors and funders; year histogram counts sample only',()=>{const r=normalize(raw,['water']);assert.equal(filterRecords([r],{query:'funding council',topic:'water'}).length,1);assert.equal(filterRecords([r],{topic:'open'}).length,0);assert.equal(filterRecords([r],{from:'2021'}).length,0);assert.deepEqual(histogram([r,r]),[['2020',2]]);});
test('comparison distinguishes absent history, sample membership, and downward count revision',()=>{const r=normalize(raw);assert.equal(compareRecord(r,null).status,'baseline');assert.equal(compareRecord(r,[]).status,'new-to-sample');const changed=normalize({...raw,title:['Changed'],'is-referenced-by-count':2});const diff=compareRecord(changed,[r]);assert.equal(diff.citationChange,-2);assert.deepEqual(diff.changedFields,['title']);});
test('CSV escapes quotes, line breaks and spreadsheet formulas; citation provides DOI',()=>{const r=normalize({...raw,title:['=HYPERLINK("x")\nrecord']});const result=csv([r]);assert.ok(result.includes('"\'=HYPERLINK(""x"")\nrecord"'));assert.ok(citation(r).includes('https://doi.org/10.1234/example'));});

test('institution filters use author affiliations and distinguish Saint Mary campuses',()=>{const r=normalize({...raw,author:[{name:'Researcher',affiliation:[{name:"Saint Mary's University, Halifax, Canada"}]}]});assert.equal(filterRecords([r],{institution:{aliases:['saint mary'],context:['halifax']}}).length,1);assert.equal(filterRecords([r],{institution:{aliases:['saint mary'],context:['texas']}}).length,0);assert.equal(filterRecords([normalize(raw)],{institution:{aliases:['dalhousie']}}).length,0)});
test('live affiliation is encoded separately from topic query',()=>{const u=new URL(searchURL({query:'marine ecology',affiliation:'Dalhousie University'}));assert.equal(u.searchParams.get('query.affiliation'),'Dalhousie University');assert.equal(u.searchParams.get('query'),'marine ecology')});

test('funding groups count distinct works and keep DOI, ROR and name-only identities separate', () => {
  const agency = '10.13039/1234';
  const ror = 'https://ror.org/01h531d29';
  const work = normalize({DOI: '10.1234/p', funder: [
    {name: 'Agency', DOI: agency, award: ['A-01']},
    {name: 'Agency alias', id: [{id: 'https://doi.org/' + agency, 'id-type': 'DOI'}], award: ['B-02']},
    {name: 'Agency', id: [{id: ror, 'id-type': 'ROR'}]},
    {name: 'Agency', award: ['C-03']},
    {name: 'Second funder', award: ['Z-99']}
  ]});
  const blank = normalize({DOI: '10.1234/q', funder: [{}]});
  const groups = fundingGroups([work, work, blank]);
  assert.deepEqual(Object.fromEntries(groups.map(g => [g.key, g.count])),
    {[agency]: 1, [ror]: 1, 'name:agency': 1, 'name:second funder': 1});
  assert.ok(fundingMatches(work, agency, ' a-0 '));
  assert.ok(fundingMatches(work, agency, 'b-02'));
  assert.equal(fundingMatches(work, agency, 'z-99'), false);
  assert.equal(fundingMatches(work, agency, 'c-03'), false);
  assert.ok(fundingMatches(work, '', 'z-99'));
  assert.ok(fundingMatches(blank, 'missing'));
  assert.equal(fundingMatches(work, 'missing'), false);
  assert.match(csv([work]), /""identifier"":""10.13039\/1234"",""awards"":\[""A-01""\]/);
});

test('suggestions explain shared evidence and keep awards scoped to their funder',()=>{
  const work=(id,data={})=>normalize({DOI:'10.1234/'+id,...data});
  const seed=normalize(raw);
  const matches=connections(seed,[seed,work('unrelated'),work('previous'),
    work('author',{author:raw.author}),work('grant',{funder:raw.funder}),
    work('other',{funder:[{name:'Other',award:['123']}]})]);
  assert.deepEqual(matches.map(m=>m.record.id),['10.1234/grant','10.1234/previous','10.1234/author']);
  assert.match(matches[0].reason,/Funding Council · 123/);
  assert.match(matches[1].reason,/Linked DOI/);
  assert.match(matches[2].reason,/Matching author name/);
});
