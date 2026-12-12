// Two public requests in the weekly job. Never overwrite the saved pair with a partial response.
import {writeFile,rename} from 'node:fs/promises';
import {datasetURL,datasetPage,sampleSpec} from '../web/dataset-model.mjs';
const spec=sampleSpec(new Date().getUTCFullYear()),sides=[];
for(const code of spec.codes){
  const response=await fetch(datasetURL(spec,code),{
    headers:{'User-Agent':'CoolCode Research Ledger/1.0 (https://coolcode.ca/researchledger/)'},
    signal:AbortSignal.timeout(25000)
  });
  if(!response.ok)throw Error('DataCite returned HTTP '+response.status);
  const side=datasetPage(await response.json(),spec,code);
  if(!side.items.length)throw Error('Empty DataCite sample for '+code);
  sides.push(side);
  console.log(code,side.total,'DOIs, retained',side.items.length,'titles');
}
const dest=new URL('../web/data/datasets.json',import.meta.url),tmp=new URL(dest+'.tmp');
await writeFile(tmp,JSON.stringify({checked:new Date().toISOString(),spec,sides})+'\n');
await rename(tmp,dest);
