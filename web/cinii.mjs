import {joinPages,selectRecords} from './cinii-model.mjs';

const $=id=>document.getElementById('cinii-'+id);
const stamp=s=>new Date(s).toISOString().slice(0,16).replace('T',' ')+' UTC';
const count=n=>n.toLocaleString('en-CA');
function node(tag,text){
  const item=document.createElement(tag);
  item.textContent=text;
  return item;
}
const messages={
  missing:'Access is not configured.',rejected:'CiNii rejected access.',quota:'CiNii request limit reached.',
  upstream:'CiNii could not be reached.',invalid:'The returned data failed validation.'
};

function render(sample){
  const {terms,groups}=sample;
  const rows=joinPages(sample);
  const shared=selectRecords(rows,'both').length;
  const summary=$('summary');
  summary.replaceChildren();
  for(const [i,{total,rows:page}] of groups.entries()){
    const panel=node('article','');
    panel.append(node('h2',terms[i]),node('strong',count(total)),node('small','index matches · first '+page.length+' saved'));
    summary.append(panel);
  }
  const overlap=node('article','');
  overlap.append(node('h2','On both pages'),node('strong',count(shared)),node('small',count(rows.length)+' distinct IDs in total'));
  summary.append(overlap);
  $('explanation').textContent='The “'+terms[1]+'” page adds '+count(groups[1].rows.length-shared)+
    ' records beyond the “'+terms[0]+'” page. This comparison covers only the saved pages. The full searches may share more records.';
  const set=$('set'),decade=$('decade'),topic=$('topic');
  set.replaceChildren(new Option('Either page','all'),new Option('Both pages','both'),
    ...terms.map((t,i)=>new Option(t,i)),...terms.map((t,i)=>new Option('Only '+t,'only'+i)));
  const decades=[...new Set(rows.map(r=>r.decade))].sort((a,b)=>(parseInt(b)||0)-(parseInt(a)||0));
  const topics=[...new Set(rows.flatMap(r=>r.topics))].sort();
  decade.replaceChildren(new Option('All decades',''),...decades.map(d=>new Option(d,d)));
  topic.replaceChildren(new Option('All titles',''),...topics.map(t=>new Option(t,t)),new Option('No keyword match','other'));
  $('note').textContent='Title clues come from simple keyword matches. Filters stay on your device.';
  const more=$('more'),list=$('results');
  let results,shown;
  function next(){
    const old=shown;
    for(const {id,ranks,year,topics} of results.slice(shown,shown+10)){
      const row=node('li',''),link=node('a',id+' ↗');
      link.href='https://cir.nii.ac.jp/crid/'+id+'?lang=en';
      link.rel='noopener noreferrer';link.target='_blank';
      row.append(node('strong',year??'—'),link,node('span',topics.join(' · ')||'No keyword match'),
        node('span',terms.flatMap((t,i)=>ranks[i]?[t+' #'+ranks[i]]:[]).join(' · ')));
      list.append(row);
      shown++;
    }
    more.hidden=shown===results.length;
    if(old)list.children[old]?.querySelector('a')?.focus();
  }
  function paint(){
    results=selectRecords(rows,set.value,decade.value,topic.value);
    shown=0;
    $('count').textContent=count(results.length)+(results.length===1?' record':' records');
    list.replaceChildren();
    next();
    if(!results.length)list.append(node('li','No records match this selection. Try either page or reset filters.'));
  }
  more.onclick=next;
  set.onchange=decade.onchange=topic.onchange=paint;
  $('reset').onclick=()=>{set.value='all';decade.value=topic.value='';paint();};
  paint();
  $('board').hidden=false;
}

let loaded=false;
export async function openCinii(){
  if(loaded)return;
  loaded=true;
  const status=$('status');
  try{
    const response=await fetch('./data/cinii.json',{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(18000)});
    if(!response.ok)throw Error();
    const doc=await response.json();
    if(doc.status==='pending'){
      status.textContent='No saved CiNii comparison yet.';
      return;
    }
    const checked=Date.parse(doc.checkedAt),saved=Date.parse(doc.lastSuccessAt);
    const success=doc.status==='ok';
    if(!Number.isFinite(checked)||checked>Date.now()+300000||(!success&&!Object.hasOwn(messages,doc.status))||
       (doc.sample ? (!Number.isFinite(saved)||saved>checked||success!==(saved===checked)) : success||doc.lastSuccessAt!==null))throw Error();
    const late=Date.now()-checked>216*3600000;
    status.classList.toggle('warning',late||!success);
    status.textContent='Checked '+stamp(checked)+'. '+(late?'Weekly check overdue. ':'')+
      (success?'':messages[doc.status]+(doc.sample?' Showing the comparison saved '+stamp(saved)+'.':' No earlier sample is available.'));
    if(doc.sample)render(doc.sample);
  }catch{
    loaded=false;
    $('board').hidden=true;
    status.classList.add('warning');
    status.textContent='Could not verify the saved CiNii comparison. Try opening this tab again or visit CiNii Research below.';
  }
}
