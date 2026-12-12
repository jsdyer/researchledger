import {countries,datasetPage,datasetURL,doiURL,pageSize,sampleSpec,validateSpec} from './dataset-model.mjs';

const $=id=>document.getElementById('dataset-'+id);
const el=(tag,content)=>{
  const node=document.createElement(tag);
  if(content!==undefined)node.textContent=content;
  return node;
};
const format=n=>n.toLocaleString('en-CA');
const labels=new Map([['world','Worldwide']]);
const status=text=>{$('status').textContent=text;};
let current,saved,opening,slot=0,busy=false,nextRequest=0;
const cache=new Map();

function fill(spec){
  $('query').value=spec.topic;
  $('from').value=spec.from;
  $('to').value=spec.to;
  $('a').value=spec.codes[0];
  $('b').value=spec.codes[1]||'';
}
export function prepareTopic(name,year){
  $('query').value=name;
  if(year)$('from').value=$('to').value=year;
  status('Ready to search for “'+name+'”. Check the years and affiliations, then choose Search DataCite.');
  $('query').focus();
}
function doiLink(label,id){
  const a=el('a',label+' ↗');
  a.href=doiURL(id);a.target='_blank';a.rel='noopener noreferrer';
  return a;
}
function result(entry){
  const li=el('li');
  li.append(doiLink(entry.title,entry.id),
    el('p',[entry.year,entry.publisher,entry.rights].filter(Boolean).join(' · ')),
    el('small','DOI '+entry.id));
  if(entry.authors.length)li.append(el('p',entry.authors.join(' · ')+(entry.creatorCount>entry.authors.length?' and others':'')));
  if(entry.related.length){
    const details=el('details');
    details.append(el('summary',entry.relatedCount>entry.related.length?'First '+entry.related.length+' of '+entry.relatedCount+' related DOIs':
      entry.relatedCount===1?'One related DOI':entry.relatedCount+' related DOIs'));
    for(const relation of entry.related){
      const line=el('p','This dataset '+(relation.relation||'relates to')+' ');
      line.append(doiLink(relation.id,relation.id));details.append(line);
    }
    li.append(details);
  }
  return li;
}
function display(){
  const {spec,sides,checked,live}=current;
  $('output').hidden=false;
  $('caption').textContent='“'+spec.topic+'” · '+(spec.from===spec.to?spec.from:spec.from+'–'+spec.to);
  $('stamp').textContent=(live?'Live lookup':'Saved example')+' · DataCite · '+new Date(checked).toLocaleString('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'})+' UTC';
  const max=Math.max(1,...sides.map(s=>s.total));
  $('counts').replaceChildren(...sides.map(({code,total},index)=>{
    const button=el('button'),bar=el('i'),fill=el('span');
    button.type='button';
    button.disabled=busy;
    button.setAttribute('aria-pressed',String(index===slot));
    bar.setAttribute('aria-hidden','true');
    fill.style.width=100*total/max+'%';
    bar.append(fill);
    button.append(el('strong',labels.get(code)),bar,el('b',format(total)+(total===1?' DOI':' DOIs')));
    button.onclick=()=>{slot=index;display();$('counts').children[slot].focus({preventScroll:true});};
    return button;
  }));
  $('note').textContent=(sides.length===2?'Select a bar to browse. A dataset can count on both sides. ':'')+
    'Records without a linked institution may be missing from country counts. Versions can have separate DOIs.';
  const side=sides[slot],start=(side.page-1)*pageSize;
  $('list-title').textContent=labels.get(side.code)+' · '+(side.total?
    format(start+1)+'–'+format(start+side.items.length)+' of '+format(side.total)+' dataset records':
    'No matches. Try Worldwide, a shorter phrase or a wider range of years.');
  $('results').replaceChildren(...side.items.map(result));
  $('pages').hidden=side.total<=pageSize;
  $('prev').disabled=busy||side.page===1;
  $('next').disabled=busy||start+side.items.length>=Math.min(side.total,10000);
  $('more').textContent=side.total>10000?'The live index pages through the first 10,000. Narrow the search for more specific matches.':
    'Further pages use the live DataCite index.';
}
function restore(){
  if(!saved||busy)return;
  current=saved;
  slot=0;
  fill(saved.spec);
  status('');
  display();
}
async function search(direction=0){
  if(busy)return;
  busy=true;
  $('submit').disabled=$('restore').disabled=true;
  $('output').setAttribute('aria-busy','true');
  for(const b of $('output').querySelectorAll('button'))b.disabled=true;
  let success=false;
  try{
    const spec=direction?current.spec:validateSpec({
      topic:$('query').value,from:$('from').value,to:$('to').value,
      codes:[$('a').value,$('b').value].filter(Boolean)
    });
    const sides=[];
    // Check both totals against the same query. A partial comparison never replaces a good pair.
    for(const [i,code] of spec.codes.entries()){
      const page=direction?current.sides[i].page+(i===slot?direction:0):1;
      const url=datasetURL(spec,code,page);
      let cached=cache.get(url);
      if(!cached||Date.now()-cached.time>900000){
        if(Date.now()<nextRequest)throw Error('DataCite asked us to slow down. Please wait one minute.');
        status('Checking '+labels.get(code)+' with DataCite…');
        const response=await fetch(url,{signal:AbortSignal.timeout(25000),credentials:'omit',referrerPolicy:'no-referrer'});
        if(response.status===429){
          nextRequest=Date.now()+60000;
          throw Error('DataCite has paused lookups. Try again in a minute.');
        }
        if(!response.ok)throw Error('DataCite could not complete the search (HTTP '+response.status+').');
        cached={time:Date.now(),side:datasetPage(await response.json(),spec,code,page)};
        if(!cached.side.items.length&&page>1)throw Error('The index changed. Run your search again from the first page.');
        cache.set(url,cached);
        if(cache.size>32)cache.delete(cache.keys().next().value);
      }
      sides.push(cached);
    }
    current={spec,sides:sides.map(c=>c.side),live:true,checked:Math.min(...sides.map(c=>c.time))};
    if(!direction)slot=0;
    status('Showing DataCite results for “'+spec.topic+'”.');
    success=true;
  }catch(error){
    const message=error.name==='TimeoutError'?'DataCite took too long to respond.':
      error instanceof TypeError?'The browser could not reach DataCite.':error.message;
    status(message+(current?' The previous results are still shown.':''));
    if(direction&&!$('form').closest('section').hidden)$('status').scrollIntoView({block:'center'});
  }finally{
    busy=false;
    $('output').removeAttribute('aria-busy');
    $('submit').disabled=false;
    $('restore').disabled=!saved;
    if(current)display();
    if(success&&!$('form').closest('section').hidden){
      const target=direction?$('list-title'):$('output');
      target.scrollIntoView({block:'start'});
      if(direction)target.focus({preventScroll:true});
    }
  }
}
async function start(){
  const regions=new Intl.DisplayNames(['en-CA'],{type:'region'});
  for(const code of countries)labels.set(code,regions.of(code));
  const options=[...labels].sort((a,b)=>a[1].localeCompare(b[1]));
  for(const select of [$('a'),$('b')]){
    if(select===$('b'))select.add(new Option('No comparison',''));
    for(const [code,label] of options)select.add(new Option(label,code));
  }
  const year=new Date().getUTCFullYear();
  $('from').max=$('to').max=String(year);
  fill(sampleSpec(year));
  $('restore').disabled=true;
  $('form').onsubmit=e=>{e.preventDefault();search();};
  $('prev').onclick=()=>search(-1);
  $('next').onclick=()=>search(1);
  $('restore').onclick=restore;
  for(const button of $('presets').querySelectorAll('[data-fill]'))button.onclick=()=>prepareTopic(button.dataset.fill);
  status('Loading the saved sea ice example…');
  try{
    const response=await fetch('./data/datasets.json',{credentials:'omit'});
    if(!response.ok)throw Error('Missing saved comparison');
    const example=await response.json();
    if(!Array.isArray(example?.sides)||example.sides.length!==2||!Number.isFinite(Date.parse(example.checked)))throw Error('Missing comparison');
    validateSpec(example.spec);
    saved=example;
    if(!current&&!busy){
      current=saved;
      display();
      status('');
    }
    $('restore').disabled=busy;
  }catch{
    saved=null;
    if(!current&&!busy)status('The saved comparison is unavailable. You can still search DataCite.');
  }
}
export function openDatasets(){
  opening??=start();
  return opening;
}
