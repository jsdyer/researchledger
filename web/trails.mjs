import {openCinii} from './cinii.mjs';
import {openConnections} from './connections.mjs';
import {searchCitations} from './citations.mjs';
import {openDatasets,prepareTopic} from './datasets.mjs';
import {initialTrends, bestPair, chartData, citation, crossrefURL, exactDOI, phrase, pubmedURL, sharedReferences} from './trail-model.mjs';
import {doi} from './open-model.mjs';

const $=id=>document.getElementById(id);
const element=(tag,text,cls)=>{
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  return n;
};
const button=(label,fn)=>{
  const b=element('button',label);
  b.type='button';
  b.onclick=fn;
  return b;
};
function link(label,url) {
  const a=element('a',label);
  a.href=url;a.target='_blank';a.rel='noopener noreferrer';
  return a;
}
const options=(input,entries,selected)=>{
  input.replaceChildren(...entries.map(([id,name])=>new Option(name,id)));
  input.value=selected;
};
const read=async url=>{
  const response=await fetch(url,{signal:AbortSignal.timeout(16000),credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error(response.status===429?'The source is limiting requests. Try again in a minute.':
    response.status===404?'That DOI was not found in Crossref.':'The source is unavailable. Try again later.');
  return response.json();
};
const format=n=>n.toLocaleString('en-CA');
const panels=['ledger','trends','trails','citations','datasets','connections','cinii'];
let saved=null,loading=null;
let pair=[],back=[],refMode='common',shown=8,busy=false;
const records=new Map(), selector=['A','B'];
const openingQuery=location.search;
let selected=[],yearIndex=0,series=[];

async function load() {
  if(loading)return loading;
  for(const id of ['trail-example','trail-surprise','trend-mix','same-topic','trend-scale'])$(id).disabled=true;
  loading=(async()=>{
    try{
      saved=await read('./data/trails.json');
      for(const [id,refs] of Object.entries(saved.edges)){
        records.set(id,{...saved.papers[id],id,refs});
      }
      $('trail-date').textContent='Saved papers checked '+saved.checked.slice(0,10)+' UTC';
      const seeds=bestPair(saved.edges);
      if(!pair.length)pair=seeds;
      for(const [index,topics] of Object.entries(saved.series))
        for(const [name,counts] of Object.entries(topics))
          series.push({name,index,counts});
      ({selected,yearIndex}=initialTrends(series,saved.years,openingQuery));
      $('trend-date').textContent='Weekly title searches last checked '+saved.checked.slice(0,10)+' UTC. The chart uses the last ten complete calendar years.';
      for(const id of ['trail-example','trail-surprise','trend-mix','same-topic','trend-scale'])$(id).disabled=false;
      renderTrends();
    }catch{
      $('trend-board').style.display='block';
      $('trend-board').textContent='Saved annual counts are unavailable. Try the paper search or open PubMed.';
      $('trend-custom').hidden=true;
      for(const n of document.querySelectorAll('#trends-view .trail-actions'))n.hidden=true;
      for(const id of ['trail-example','trail-surprise'])$(id).disabled=true;
      $('trail-date').textContent='Saved pairs are unavailable. Find two papers using the search above.';
    }
    renderPair();
  })();
  return loading;
}

// The shared header adds a single notice and mark after the page is ready.
function positionNotice(){
  const notice=document.querySelector('cc-notice[data-mark="researchledger"]');
  const heading=document.querySelector('main > :not([hidden]) h1');
  const mark=document.querySelector('h1 img[src$="/researchledger.svg"]');
  if(!notice||!heading)return;
  if(mark&&mark.parentElement!==heading)heading.prepend(mark);
  const lead=heading.nextElementSibling;
  if(lead&&lead.nextElementSibling!==notice)lead.after(notice);
}
const noticeReady=new MutationObserver(()=>{
  if(document.querySelector('cc-notice[data-mark="researchledger"]')){
    noticeReady.disconnect();
    positionNotice();
  }
});
if(!document.querySelector('cc-notice[data-mark="researchledger"]')){
  noticeReady.observe(document.querySelector('main'),{childList:true,subtree:true});
  setTimeout(()=>noticeReady.disconnect(),30000);
}

async function view(mode,update=true){
  if(!panels.includes(mode))mode='ledger';
  for(const name of panels){
    $(name+'-view').hidden=mode!==name;
    $(name+'-show').setAttribute('aria-pressed',String(mode===name));
  }
  const method={ledger:'method',trends:'trend-method',trails:'trail-method',citations:'citation-method',datasets:'dataset-method',connections:'grant-method',cinii:'cinii-method'}[mode];
  $('source-link').href='#'+method;
  $('source-link').onclick=()=>{const target=$(method);if(mode!=='ledger'&&target)target.open=true;};
  positionNotice();
  if(update){
    const url=new URL(location.href);
    if(mode==='ledger')url.searchParams.delete('view');
    else url.searchParams.set('view',mode);
    url.hash='';
    if(url.href!==location.href)history.pushState(null,'',url);
  }
  if(mode==='cinii')await openCinii();
  else if(mode==='connections')await openConnections();
  else if(mode==='datasets')await openDatasets();
  else if(mode==='trails'||mode==='trends')await load();
}
for(const name of panels)$(name+'-show').onclick=()=>view(name);
const restore=()=>view(new URLSearchParams(location.search).get('view'),false);
window.addEventListener('popstate',restore);
document.querySelector('.skip').onclick=e=>{
  if(!$('ledger-view').hidden)return;
  e.preventDefault();
  if(!$('cinii-view').hidden){$($('cinii-board').hidden?'cinii-method':'cinii-set').focus();return;}
  if(!$('connections-view').hidden){$('grant-term')?.focus();return;}
  if(!$('citations-view').hidden){$('citation-query').focus();return;}
  $(!$('datasets-view').hidden?'dataset-query':$('trails-view').hidden?'trend-phrase':'trail-query').focus();
};

function pick(slot,id){
  if(!records.has(id))return;
  if(pair[slot]===id){$('trail-feedback').textContent='That paper is already selected.';return;}
  if(pair[1-slot]===id){$('trail-feedback').textContent='Choose a different paper for the other side.';return;}
  const next=pair.slice();
  next[slot]=id;
  replacePair(next);
}
function replacePair(next,remember=true){
  if(remember&&pair.some(Boolean))back.push(pair);
  if(back.length>30)back.shift();
  pair=next;
  refMode='common';shown=8;
  $('trail-feedback').textContent='';
  $('trail-found').hidden=true;
  $('ref-filter').value='';
  renderPair();
}
function renderPair(){
  const cards=selector.map((letter,slot)=>{
    const card=element('div',undefined,'pair-card');
    const select=element('select'),label=element('label','Paper '+letter);
    select.id=label.htmlFor='paper-'+letter;
    const entries=[...records].filter(([id])=>id!==pair[1-slot]).map(([id,r])=>[id,(r.year||'—')+' · '+r.title]);
    if(!pair[slot])entries.unshift(['','Select a paper…']);
    options(select,entries,pair[slot]||'');
    select.onchange=()=>pick(slot,select.value);
    select.disabled=!records.size;
    card.append(label,select);
    const paper=records.get(pair[slot]);
    if(paper){
      card.append(element('strong',paper.title),element('p',(paper.year||'Year unknown')+' · '+format(paper.refs.length)+' references with DOIs'),
        link('Publisher ↗','https://doi.org/'+exactDOI(paper.id)),' · ',
        link('Semantic Scholar ↗','https://www.semanticscholar.org/search?utm_source=api&q='+encodeURIComponent(paper.id)));
    }
    return card;
  });
  $('paper-pair').replaceChildren(...cards);
  $('trail-back').disabled=!back.length;
  const a=records.get(pair[0])?.refs||[],b=records.get(pair[1])?.refs||[];
  const common=sharedReferences(a,b);
  const n=common.length;
  $('common-heading').textContent=pair.filter(Boolean).length===2?
    (n?format(n)+' shared reference'+(n===1?'':'s'):'No shared DOIs found'):'Choose two papers';
  $('common-summary').textContent=!a.length||!b.length?'A blank list can mean the publisher did not deposit reference DOIs. Try another paper or inspect the available list.':
    n?'The two lists overlap by '+Math.round(100*n/Math.min(a.length,b.length))+'% of the shorter list. Choose a cited work to replace A or B and continue.':
    'No DOIs occur in both lists. Try another pair or follow one paper’s references.';
  if(!n&&refMode==='common')refMode=a.length?'a':'b';
  const groups=[['common','Both',common],['a','All of A',a],['b','All of B',b]];
  $('ref-groups').replaceChildren(...groups.map(([mode,label,refs])=>{
    const b=button(label+' ('+format(refs.length)+')',()=>{
      refMode=mode;shown=8;$('ref-filter').value='';renderPair();
      $('ref-groups').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    });
    b.setAttribute('aria-pressed',String(refMode===mode));b.disabled=!refs.length;
    return b;
  }));
  const filtered=()=>renderRefs(groups.find(([mode])=>mode===refMode)[2]);
  $('ref-filter').oninput=()=>{shown=8;filtered();};
  $('ref-more').onclick=()=>{shown+=12;filtered();};
  filtered();
}
function renderRefs(ids){
  const q=$('ref-filter').value.trim().toLowerCase();
  const matches=ids.map(id=>({id,...(records.get(id)||saved?.papers?.[id]||{})}))
    .filter(r=>(r.id+' '+(r.title||'')).toLowerCase().includes(q))
    .sort((a,b)=>Number(Boolean(b.title))-Number(Boolean(a.title))||(b.year||0)-(a.year||0));
  $('ref-status').textContent=format(Math.min(matches.length,shown))+' of '+format(matches.length)+' matching reference DOIs';
  $('trail-refs').replaceChildren(...matches.slice(0,shown).map(r=>workRow(r,'li')));
  $('ref-more').hidden=matches.length<=shown;
}
function workRow(r,tag='div'){
  const row=element(tag,undefined,'paper-row'),label=element('div');
  if(r.title)label.append(element('strong',(r.year?r.year+' · ':'')+r.title));
  label.append(link(r.id+' ↗','https://doi.org/'+exactDOI(r.id)));
  row.append(label);
  selector.forEach((letter,i)=>{
    const btn=button('Use as '+letter,()=>follow(r.id,i,btn));
    btn.disabled=pair.includes(r.id);
    if(btn.disabled)btn.textContent='Selected';
    btn.setAttribute('aria-label',btn.textContent+' · '+(r.title||r.id));
    row.append(btn);
  });
  return row;
}
let nextCrossref=0;
async function crossref(text){
  const url=crossrefURL(text);
  const wait=nextCrossref-Date.now();
  if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
  nextCrossref=Date.now()+1050;
  return (await read(url)).message;
}
function feedback(text){
  $('trail-feedback').textContent=text;
  if(text)$('trail-feedback').scrollIntoView({block:'nearest'});
}
async function follow(id,slot,btn){
  if(busy)return;
  busy=true;
  if(btn)btn.disabled=true;
  try {
    if(!records.has(id)){
      if(btn)btn.textContent='Checking…';
      const paper=citation(await crossref(id),id);
      records.set(paper.id,paper);
    }
    pick(slot,id);
    if(!$('trails-view').hidden)$('paper-pair').scrollIntoView({block:'nearest'});
  }catch(e){
    feedback(e.message+' Your selection has been kept.');
    if(btn){btn.disabled=false;btn.textContent='Use as '+selector[slot];}
  }finally{busy=false;}
}
export function citeFromLedger(id){
  view('citations');
  $('citations-show').scrollIntoView();
  searchCitations(id);
}
export async function traceFromLedger(id){
  await view('trails');
  $('trails-show').scrollIntoView();
  if(!pair.includes(id)){feedback('Looking up references…');await follow(id,0);}
  else feedback('This DOI is already selected as paper '+selector[pair.indexOf(id)]+'.');
}
$('trail-form').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  busy=true;
  const text=$('trail-query').value.trim(), id=doi(text),found=$('trail-found');
  found.hidden=true;
  feedback('Searching Crossref…');
  try{
    const result=await crossref(text);
    const works=id?[citation(result,id)]:(result?.items||[]).filter(r=>doi(r.DOI)).map(r=>citation(r));
    if(id)records.set(id,works[0]);
    found.replaceChildren(...works.map(r=>workRow(r)));
    found.hidden=!works.length;
    feedback(works.length?'Choose A or B to put a paper in the comparison.':'No works found. Try different title words.');
  }catch(e){feedback(e.message+' Your previous pair is still available.');}
  finally{busy=false;}
};
$('trail-example').onclick=()=>replacePair(bestPair(saved.edges));
$('trail-back').onclick=()=>{if(back.length)replacePair(back.pop(),false);};
$('trail-surprise').onclick=()=>{
  const ids=Object.keys(saved.edges),start=ids.filter(id=>id!==pair[0]);
  const a=start[Math.floor(Math.random()*start.length)];
  const b=ids.filter(d=>d!==a).sort((l,r)=>sharedReferences(saved.edges[a],saved.edges[r]).length-sharedReferences(saved.edges[a],saved.edges[l]).length)[0];
  replacePair([a,b]);
};

const seriesName=s=>s.index+' · '+s.name+(s.live?' (this visit)':'');
function renderTrends(){
  const pair=selected.map(i=>series[i]);
  const legend=selector.map((letter,k)=>{
    const card=element('div',undefined,'pair-card');
    const select=element('select'),label=element('label',letter+' · '+(k?'Rust':'Blue')+' bars');
    select.id=label.htmlFor='trend-'+letter;
    options(select,series.map((s,i)=>[String(i),seriesName(s)]),String(selected[k]));
    select.onchange=()=>{
      const n=Number(select.value);
      if(n===selected[1-k])selected[1-k]=selected[k];
      selected[k]=n; renderTrends();$(select.id).focus({preventScroll:true});
    };
    const s=pair[k],peak=Math.max(...s.counts);
    const when=saved.years[s.counts.indexOf(peak)];
    const delta=s.counts.at(-1)-s.counts[0];
    const summary=peak?'Peak of '+format(peak)+' in '+when+' · '+(delta>0?'+':'')+format(delta)+' from '+saved.years[0]+' to '+saved.years.at(-1):'No matches in these years.';
    card.append(label,select,element('p',summary));
    return card;
  });
  $('trend-options').replaceChildren(...legend);
  const alternative=series.findIndex(s=>s.name===pair[0].name&&s.index!==pair[0].index);
  $('same-topic').disabled=alternative<0;
  $('same-topic').onclick=()=>{selected[1]=alternative;renderTrends();};
  const relative=$('trend-scale').value==='shape';
  const heights=chartData(pair.map(s=>s.counts),relative);
  const board=$('trend-board');
  function inspect(i){
    yearIndex=i;
    Array.from(board.children).forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
    const year=saved.years[i];
    const detail=$('trend-year');
    detail.replaceChildren(element('h2',String(year)));
    for(const [k,s] of pair.entries()){
      const line=element('p');
      const query='title:"'+s.name+'" year:'+year;
      const url=s.index==='PubMed'?pubmedURL(s.name,year,true):
        'https://scixplorer.org/search?'+new URLSearchParams({q:query});
      line.append(element('strong',selector[k]+' · '+format(s.counts[i])+' matches'),' · ',
        link(s.name+' in '+s.index+' ↗',url));
      if(relative)line.append(' · '+heights[k][i]+'% of peak');
      if(pair.findIndex(item=>item.name===s.name)===k){
        line.append(' ',button('Find datasets for '+year,async()=>{
          await view('datasets');
          if(!$('datasets-view').hidden)prepareTopic(s.name,year);
        }));
      }
      detail.append(line);
    }
    detail.append(element('small','Open either search to see papers at the source. Counts can change as the indexes update.'));
  }
  board.replaceChildren(...saved.years.map((year,i)=>{
    const group=button('',()=>inspect(i));
    group.title=year+' · '+pair.map(s=>seriesName(s)+' '+format(s.counts[i])).join(' · ');
    group.setAttribute('aria-label',group.title);
    const bars=heights.map(row=>{
      const bar=element('b');bar.style.height=row[i]?'max(2px,'+(row[i]*.77)+'%)':'0px';return bar;
    });
    group.append(...bars,element('span',String(year)));
    return group;
  }));
  $('trend-note').textContent=(relative?'Each topic uses its own peak. ':'Both series use the same scale. ')+'Select any year for counts. The indexes overlap and cover different fields. Counts measure title matches, not the quality of research.';
  inspect(yearIndex);
}
$('trend-scale').onchange=renderTrends;
$('trend-mix').onclick=()=>{
  const pos=selected[0];
  const first=(pos+1+Math.floor(Math.random()*(series.length-1)))%series.length;
  selected=[first,(first+1+Math.floor(Math.random()*(series.length-1)))%series.length];
  renderTrends();
};
$('trend-custom').onsubmit=async event=>{
  event.preventDefault();
  const submit=$('trend-custom').querySelector('button'),note=$('trend-live');
  if(submit.disabled||!saved)return;
  submit.disabled=true;
  try{
    const name=phrase($('trend-phrase').value),slot=Number($('trend-destination').value);
    let pos=series.findIndex(s=>s.index==='PubMed'&&s.name.toLowerCase()===name.toLowerCase());
    if(pos<0){
      const counts=[];
      for(const year of saved.years){
        note.textContent='Checking '+year+' with PubMed… '+counts.length+' of '+saved.years.length+' years complete.';
        if(counts.length)await new Promise(resolve=>setTimeout(resolve,500));
        const record=(await read(pubmedURL(name,year))).esearchresult;
        if(record?.errorlist?.phrasesnotfound?.length||record?.warninglist?.quotedphrasesnotfound?.length)
          throw Error('PubMed could not match that phrase. Try a shorter one.');
        if(!/^\d+$/.test(record?.count))throw Error('PubMed did not return a complete count.');
        counts.push(Number(record.count));
      }
      pos=series.push({name,index:'PubMed',counts,live:true})-1;
    }
    if(pos===selected[1-slot])selected[1-slot]=selected[slot];
    selected[slot]=pos;
    renderTrends();
    note.textContent=seriesName(series[pos])+' is now series '+selector[slot]+'.';
    if(!$('trends-view').hidden)$('trend-options').scrollIntoView({block:'start'});
  }catch(e){note.textContent=e.message+' Kept the previous comparison.';}
  finally{submit.disabled=false;}
};
restore();
