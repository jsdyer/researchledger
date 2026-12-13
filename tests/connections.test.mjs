import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildIndex,filter,records,calendar,csv,countLabel} from '../web/connection-model.mjs';
const {grants,shared}=buildIndex(JSON.parse(readFileSync(new URL('../web/data/connections.json',import.meta.url))));
test('A patent number finds the UBC project and its nine PubMed records',()=>{
 const p=filter(grants,'8275182','bc').find(p=>p.id==='R21CA120232');
 assert.equal(p.papers.length,9);
 assert.equal(p.patents.length,3);
 assert.equal(filter(grants,p.id,'all3').length,0);
 assert.equal(records(p,'patents','',2012).length,3);
});
test('Project dataset links preserve co-funders and year counts',()=>{
 const p=filter(grants,'interfaces','all3').find(p=>p.id==='R01AT009263');
 assert.ok(p.datasets.length);
 assert.ok(shared.get('datasets/10.6084/m9.figshare.13123148.v1').length>=2);
 const y=calendar(p);
 assert.equal(y.reduce((s,c)=>s+c.papers,0),p.papers.length);
 assert.equal(y.reduce((s,c)=>s+c.datasets,0),p.datasets.length);
 assert.ok(csv(p).includes('12016634'));
});
test('Grant reference identifiers match the published source families',()=>{
 for(const p of grants){
   assert.ok(p.papers.length&&p.patents.length);
   assert.match(p.id,/^[A-Z0-9]{3}[A-Z]{2}[0-9]{6}$/);
   assert.ok(p.datasets.every(t=>/^10\.\d+\//.test(t[0])));
   assert.ok(p.papers.every(t=>/^\d+$/.test(t[0]) && t[2]>=2008 && t[2]<=2025));
 }
});

test('Result counts describe single records and plural groups',()=>{
 assert.equal(countLabel(1,'patents'),'1 patent');
 assert.equal(countLabel(0,'datasets'),'0 datasets');
 assert.equal(countLabel(1,'records'),'1 record');
 assert.equal(countLabel(38,'papers'),'38 papers');
});
