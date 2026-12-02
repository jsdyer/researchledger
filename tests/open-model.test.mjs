import test from 'node:test';
import assert from 'node:assert/strict';
import {doi,endpoint,normalizeCopy,versionName} from '../web/open-model.mjs';
const id='10.1234/paper';
const work={doi:'https://doi.org/10.1234/PAPER',id:'https://openalex.org/W123',open_access:{is_oa:true},
  best_oa_location:{is_oa:true, landing_page_url:'https://repo.example/item',pdf_url:'https://repo.example/item.pdf',
    version:'acceptedVersion',license:null,source:{display_name:'Research archive',host_organization_name:'University'}}};
test('exact DOI normalized, safe query built and URLs strictly checked',() => {
  assert.equal(doi(' doi: 10.1234/Paper '),id);
  assert.match(endpoint('10.1234/paper#1'),/paper%231\?select=/);
  assert.throws(()=>endpoint('10.1234/paper/../other'));
  assert.throws(()=>normalizeCopy('10.1234/different',work));
  assert.throws(()=>normalizeCopy(id,{doi:id}));
  const row=normalizeCopy(id,work);
  assert.equal(row.host,'repo.example');assert.equal(row.license,'');
  assert.equal(row.organization,'University');assert.equal(versionName(row.version),'Accepted manuscript');
});
test('requires both explicit open flags and a trusted protocol',() => {
  assert.equal(normalizeCopy(id,{...work,open_access:{is_oa:false}}).status,'unlisted');
  assert.equal(normalizeCopy(id,{...work,best_oa_location:{...work.best_oa_location,is_oa:false}}).status,'unlisted');
  assert.equal(normalizeCopy(id,{...work,best_oa_location:{is_oa:true,pdf_url:'javascript:alert(1)',landing_page_url:'https://account@example.com'}}).status,'unlisted');
  assert.equal(normalizeCopy(id,null).status,'not-indexed');
  assert.throws(()=>normalizeCopy('not a DOI',null));
});
