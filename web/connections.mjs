import {buildIndex,filter,calendar,records,types,csv,countLabel} from './connection-model.mjs';
const $=id=>document.getElementById(id);
const node=(tag,value,cls='')=>{const n=document.createElement(tag);n.className=cls;if(value!=null)n.textContent=value;return n};
function link(text,href){const a=node('a',text);a.href=href;a.rel='noreferrer';return a}
function button(text,fn,cls){const b=node('button',text,cls);b.onclick=fn;return b}
let cache,deck;
export async function openConnections(){
  const panel=$('connections-view');
  try{
    if(!cache){
      panel.textContent='Opening the grant index…';
      const response=await fetch('./data/connections.json');
      if(!response.ok)throw Error();
      cache=buildIndex(await response.json());
      deck=mount(panel,cache);
    }
    deck(new URLSearchParams(location.search));
  }catch(e){
    cache=null;
    panel.replaceChildren(node('p','The grant edition could not open.'),button('Try again',openConnections));
  }
}
function mount(panel,{grants,shared}){
  panel.innerHTML=`
   <div class="eyebrow">Reported funding · NIH projects</div>
   <h1>What grew from one grant?</h1>
   <p class="gc-intro">Start with a UBC ultrasound project, then follow a grant number across papers, US patents and research datasets. A shared award connects the records. It cannot show that a paper led to a particular patent.</p>
   <div class="gc-presets" id="grant-examples"></div>
   <div class="gc-controls">
     <label>Search within projects<input type="search" maxlength="120" id="grant-term" placeholder="Topic, institution, grant, PMID, patent or DOI"></label>
     <label>Collection<select id="grant-scope"><option value="all">All selected projects</option><option value="bc">BC institutions on patents</option><option value="all3">All three record types</option></select></label>
   </div>
   <label><span id="grant-number" role="status"></span><select id="grant-pick"></select></label>
   <div id="grant-body">
    <div class="gc-head"><div><div class="eyebrow" id="grant-id"></div><h2 id="grant-org"></h2><span id="grant-origin"></span></div><div class="gc-nav"><a id="grant-url">Link to selection</a><button id="grant-export">Project CSV</button></div></div>
    <div id="grant-modes"></div>
    <div class="gc-time"><strong>Publication years</strong> · 2008–2025 papers and dataset publication years<br><span>Choose a bar to see the papers and datasets for that year. Patents stay visible across years because the NIH link table omits their dates.</span>
    <div id="grant-years"></div></div>
    <div class="gc-controls"><label>Find within these records<input type="search" id="grant-sub" maxlength="100" placeholder="Filter titles and identifiers"></label><button id="grant-clear">Show all years and records</button></div>
    <p id="grant-count" role="status"></p><div id="grant-list"></div>
    <button id="grant-more">More records</button>
   </div>
   <details id="grant-method"><summary>How these records connect · sources and limits</summary>
    <p>December 2026 edition. We matched US patent numbers to NIH core project numbers and matched those projects to PubMed IDs in NIH’s 2008–2025 publication and link tables. Only projects with linked papers and either selected British Columbia patent organizations or matching DataCite dataset awards are included.</p>
    <p>For datasets we searched for R01 funding references and matched the activity code, institute and six-digit grant serial. Each registered DOI counts separately, including versions. Missing funding codes and variations in how awards are reported leave gaps. A blank count means no match here. Several awards can be acknowledged by the same work.</p>
    <p>Organization names are from the patent file. They do not identify all research partners or establish ownership. Counts describe the saved edition. Publication dates differ from grant dates.</p>
    <p>Search stays in this tab. A shared link includes your filters. Outside links open the selected source.</p>
    <p><a href="https://reporter.nih.gov/exporter/patents">NIH patents</a> · <a href="https://reporter.nih.gov/exporter/linktables">Project links</a> · <a href="https://reporter.nih.gov/exporter/publications">NLM publication metadata via NIH</a> · <a href="https://commons.datacite.org/">DataCite</a> · <a href="./data/connections.json">Saved index</a> · <a href="/patentattic/?view=inventions">Explore technology history</a></p>
   </details>`;
  const term=$('grant-term'),scope=$('grant-scope'),pick=$('grant-pick'),sub=$('grant-sub');
  let p,kind,year,max;
  function select(id){
    term.value='';scope.value='all';clear();choices(id);$('grant-id').scrollIntoView({block:'center'});
  }
  function clear(){sub.value='';year='';kind='all';max=9}
  for(const [id,label] of [['R21CA120232','UBC imaging'],['R01AT009263','Brain interfaces'],['R01DC004290','Signals in noise']]){
    if(grants.some(g=>g.id===id))$('grant-examples').append(button(label,()=>select(id)));
  }
  $('grant-examples').append(button('Surprise me',()=>select(grants[Math.floor(Math.random()*grants.length)].id)));
  function choices(id){
    const list=filter(grants,term.value,scope.value);
    pick.replaceChildren(...list.map(g=>new Option(g.id+' · '+g.orgs.join(' / '),g.id)));
    $('grant-number').textContent=list.length+' of '+grants.length+' projects'+(list.length?' · choose one':' · try a shorter phrase or another collection');
    p=list.find(g=>g.id===id)||list[0];
    pick.hidden=$('grant-body').hidden=!p;
    if(p){
      pick.value=p.id;
      $('grant-id').textContent='NIH project '+p.id;
      $('grant-org').textContent=p.orgs.join(' / ');
      $('grant-origin').replaceChildren(link('Look up this award on NIH RePORTER','https://reporter.nih.gov/quickSearch/'+encodeURIComponent(p.id)),document.createTextNode(' · Patent organization shown above'));
      const cal=calendar(p),peak=Math.max(1,...cal.map(a=>a.papers+a.datasets));
      if(!cal.some(v=>v.year===year))year='';
      const bars=$('grant-years');bars.replaceChildren();
      for(let y=cal[0].year;y<=cal.at(-1).year;y++){
        const r=cal.find(c=>c.year===y)||{papers:0,datasets:0};
        const b=button(null,()=>{year=year===y?'':y;kind='all';sub.value='';max=9;draw()});
        b.dataset.y=y;b.title=y+' · '+countLabel(r.papers,'papers')+' · '+countLabel(r.datasets,'datasets');b.setAttribute('aria-label',b.title);
        const h=node('span');h.style.height=72*(r.papers+r.datasets)/peak+'px';
        b.append(node('small',String(r.papers+r.datasets)),h,node('small',y));bars.append(b);
      }
    }
    draw();
  }
  function draw(){
    const q=new URLSearchParams({view:'connections'});
    if(term.value)q.set('find',term.value);if(scope.value!=='all')q.set('set',scope.value);
    if(p){
      q.set('grant',p.id);if(year)q.set('published',year);if(kind!=='all')q.set('show',kind);if(sub.value)q.set('within',sub.value);
    }
    $('grant-url').href='?'+q;
    if(!panel.hidden)history.replaceState(null,'','?'+q);
    if(!p)return;
    for(const b of $('grant-years').children)b.setAttribute('aria-pressed',String(+b.dataset.y===year));
    const list=$('grant-list'),modes=$('grant-modes');
    list.replaceChildren();modes.replaceChildren();
    const result=Object.fromEntries(types.map(t=>[t,records(p,t,sub.value,year)]));
    for(const t of ['all',...types]){
      const label=t==='all'?'All':countLabel(result[t].length,t);
      const b=button(label,()=>{
        kind=t;
        max=9;
        draw();
        modes.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
      });
      b.setAttribute('aria-pressed',String(t===kind));modes.append(b);
    }
    const shown=types.flatMap(t=>kind==='all'||t===kind?result[t].map(r=>[t,r]):[]);
    $('grant-count').textContent=(year?year+' publications · patents from all years · ':'')+
      (shown.length?'Showing '+Math.min(max,shown.length)+' of '+countLabel(shown.length,'records')+'.':'No records match here. Try another filter or project.');
    if(!p.datasets.length&&!sub.value&&(kind==='all'||kind==='datasets'))$('grant-count').textContent+=' No matching dataset award was found in this sample.';
    for(const [t,r] of shown.slice(0,max)){
      const [id,title,y,journal,funder]=r,c=node('article'),meta=node('div',null,'eyebrow');
      let url;
      if(t==='patents'){
        meta.textContent='US patent · '+id;
        url='/patentattic/date-my-find/?country=US&number='+id;
      }else if(t==='papers'){
        meta.textContent='Paper · '+y+' · PMID '+id;url='https://pubmed.ncbi.nlm.nih.gov/'+id+'/';
      }else{
        meta.textContent='Dataset · '+y+' · '+id;url='https://doi.org/'+id;
      }
      const h=node('h3');h.append(link(title+'',url));
      c.append(meta,h,node('p',t==='patents'?y:t==='papers'?journal:funder+' · '+journal));
      if(t==='patents')c.append(link('US grant document','https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/'+id.padStart(7,'0')));
      const also=shared.get(t+'/'+id).filter(v=>v!==p.id);
      if(also.length){
        const x=node('div','Other linked projects ','gc-presets');
        for(const gid of also)x.append(button(gid,()=>select(gid)));
        c.append(x);
      }
      list.append(c);
    }
    $('grant-more').hidden=max>=shown.length;
  }
  term.oninput=scope.onchange=()=>{clear();choices(p?.id)};
  pick.onchange=()=>{clear();choices(pick.value)};
  sub.oninput=()=>{max=9;draw()};
  $('grant-more').onclick=()=>{max+=12;draw()};
  $('grant-clear').onclick=()=>{clear();draw()};
  $('grant-export').onclick=()=>{const u=URL.createObjectURL(new Blob([csv(p)],{type:'text/csv'}));const a=link('CSV',u);a.download=p.id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)};
  return q=>{
    clear();term.value=(q.get('find')||'').slice(0,120);scope.value=['bc','all3'].includes(q.get('set'))?q.get('set'):'all';
    sub.value=(q.get('within')||'').slice(0,100);year=Number(q.get('published'))||'';
    kind=types.includes(q.get('show'))?q.get('show'):'all';
    choices(q.get('grant')||'R21CA120232');
  };
}
