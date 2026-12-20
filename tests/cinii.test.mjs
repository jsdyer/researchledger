import test from 'node:test';
import assert from 'node:assert/strict';
import {joinPages,selectRecords} from '../web/cinii-model.mjs';

const row=(n,year,topics=[])=>({id:'111111111111111111'+n, year, topics});
const a=row(1,1992,['Water']),b=row(2,null),c=row(3,2019);
const sample={terms:['A','B'],limit:2,groups:[{total:5,rows:[a,b]},{total:12,rows:[c,a]}]};
test('preserve full precision of IDs, unique pages and ranking',()=>{
  const rows=joinPages(sample);
  assert.equal(rows.length,3);
  assert.deepEqual(rows[0].ranks,[1,2]);
  assert.deepEqual(selectRecords(rows,'1').map(r=>r.id),[c.id,a.id]);
  assert.equal(selectRecords(rows,'both')[0].id,a.id);
  assert.equal(selectRecords(rows,'only0','Undated')[0].id,b.id);
  assert.equal(selectRecords(rows,'only1','2010s','other')[0].id,c.id);
  assert.equal(selectRecords(rows,'0','1990s','Water')[0].id,a.id);
  assert.deepEqual(selectRecords(rows,'both','2010s'),[]);
});
test('reject malformed data before constructing links',()=>{
  for(const bad of [b,{...a,id:'../example'},{...a,year:-1},{...a,id:1234567890123456789}]){
    assert.throws(()=>joinPages({...sample,groups:[{total:2,rows:[bad,b]},sample.groups[1]]}));
  }
});
