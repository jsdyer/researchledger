import {citeFromLedger,traceFromLedger} from './trails.mjs';
import {connections,normalize, filterRecords, fundingGroups, fundingMatches, searchURL, citation, csv, compareRecord, histogram, validateSavedSearches} from './model.mjs';
import {openPanel} from './open-copies.mjs';
import {doi} from './open-model.mjs';
const $ = id => document.getElementById(id);
const state = {ledger: null, mode: 'saved', capture: 0, topic: '', records: [], visible: [], selected: '', liveAt: '', liveURL: '', busy: false};
let config={institutions:[],maxSavedSearches:40};let savedSearches=[];const savedKey='coolcode:researchledger:searches:v1';
let group=null,groups=[],picks=[];
const cache = new Map(); // Tab memory only; no persistent queries or visitor identifiers.
let nextRequestAt = 0;
let viewGeneration = 0;
let activeRequest = null;
const el = (tag, content, className) => { const node = document.createElement(tag); if (content !== undefined) node.textContent = content; if (className) node.className = className; return node; };
const prettyDate = value => value ? new Intl.DateTimeFormat('en-CA', {year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value)) : 'Not supplied';
const datetime = value => value ? `${prettyDate(value)} · ${String(value).slice(11,16)} UTC` : 'Not supplied';
function link(label, href) { const a = el('a', label); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
function status(message, error = false) { $('status').textContent = message; $('status').classList.toggle('error', error); }
function reveal(node) {
  node.focus({preventScroll:true});
  node.scrollIntoView({block:'start'});
}
function capture() { return state.ledger?.captures[state.capture]; }
function previousRecords() { const previous = state.ledger?.captures[state.capture + 1]; return state.mode === 'saved' && previous ? previous.records.map(r => normalize(r.work, r.topics)) : null; }
function setSaved() {
  const current = capture(); if (!current) { state.records = []; render(); status('Saved collection unavailable. Search Crossref can retrieve live records.',true); return; }
  state.records = current.records.map(r => normalize(r.work, r.topics));
  $('history-note').textContent = state.ledger.captures[state.capture + 1] ? `Compared with ${datetime(state.ledger.captures[state.capture + 1].capturedAt)}. Search sample membership can change.` : 'This is the earliest retained capture. It establishes a baseline; no earlier comparison is available.';
  render();
}
function leaveGroup(){
  if(group && location.hash==='#explore='+group.id)history.replaceState(null,'',location.pathname);
  group=null;
}
function setMode(mode, selected = '') {
  leaveGroup();
  viewGeneration++; if (activeRequest) activeRequest.abort();
  state.mode = mode; state.funder = ''; $('award').value = '';
  $('saved-controls').hidden = mode !== 'saved'; $('search-form').hidden = mode !== 'live';
  for (const option of ['saved', 'live']) { $(option + '-mode').classList.toggle('active', option === mode); $(option + '-mode').setAttribute('aria-pressed', String(option === mode)); }
  $('filter').value = ''; state.selected = selected;
  if (mode === 'saved') setSaved();
  else { state.records = []; state.liveAt = ''; state.liveURL = ''; render(); status('Enter a search to retrieve up to 40 live matches from Crossref.'); $('search-query').focus(); }
}
function render() {
  const pool=group?state.records.filter(r=>group.members.has(r.id)):state.records;
  const base = filterRecords(pool, {query:$('filter').value, topic:state.mode === 'saved' ? state.topic : '', sort:$('sort').value,institution:config.institutions.find(i=>i.id===$('institution').value)});
  const groups = fundingGroups(base);
  const selected = state.funder || '';
  const missing = base.filter(work => !work.funders.length).length;
  const choices = [new Option('Any funder', ''), new Option(`No funding metadata (${missing})`, 'missing')];
  for (const group of groups) {
    const identity = group.key.startsWith('name:') ? 'name only' : group.key.replace('https://ror.org/', 'ROR ');
    choices.push(new Option(`${group.name} · ${identity} (${group.count})`, group.key));
  }
  if (selected && !choices.some(option => option.value === selected)) {
    choices.push(new Option(`${selected.replace(/^name:/, '')} (0)`, selected));
  }
  $('funder').replaceChildren(...choices);
  $('funder').value = selected;
  $('award').disabled = selected === 'missing';
  state.visible = base.filter(work => fundingMatches(work, selected, $('award').value));
  $('funding-summary').textContent = `${state.visible.length} of ${base.length} works match the funding filters. ${missing} of ${base.length} have no deposited funding metadata.`;
  $('record-count').textContent = state.visible.length;
  $('funding-count').textContent = state.visible.filter(r => r.funders.length).length;
  $('view-label').textContent = state.mode === 'saved' ? 'CURATED SEARCH SAMPLE' : 'LIVE CROSSREF RESULTS';
  $('view-title').textContent = state.mode === 'saved' ? ({wildfire:'Wildfire & health',water:'Water & climate',open:'Open government'}[state.topic] || 'A Canadian reading room') : 'Follow your question';
  if (state.mode === 'saved' && capture()) status(`${state.visible.length} of ${state.records.length} records · captured ${datetime(capture().capturedAt)} · search sample, not complete coverage.`);
  if (state.mode === 'live' && state.liveAt) status(`${state.visible.length} of ${state.records.length} live records · captured ${datetime(state.liveAt)}.`);
  if(group)$('view-title').textContent=group.name;
  document.querySelectorAll('[data-topic]').forEach(b=>b.classList.toggle('selected',!group&&b.dataset.topic===state.topic));
  $('scope-note').textContent=(group?group.note+' ':'')+
    (state.mode==='saved'?'Filter the saved metadata in this selection. ':'Filter the returned Crossref records here. ')+
    'Text matches a phrase in titles, author names, journal, publisher, funder names or DOI. Award text and affiliations have separate filters. Full article text is outside this search.';
  const n=state.visible.length;
  $('match-count').textContent=$('view-title').textContent+' · '+n+' '+(n===1?'paper':'papers');
  const selectedName=selected&&choices.find(option=>option.value===selected)?.text;
  $('prompt').textContent=selectedName?'Funding filter · '+selectedName:group?.note||'Select a title to inspect the record and follow related papers.';
  $('next-paper').disabled=!state.visible.length;
  $('export-csv').disabled = !state.visible.length;
  renderTimeline();
  const results = $('results'); results.replaceChildren();
  if (!state.visible.some(r => r.id === state.selected)) state.selected = state.visible[0]?.id || '';
  for (const record of state.visible) {
    const button = el('button', undefined, 'record' + (record.id === state.selected ? ' active' : ''));
    button.type = 'button'; button.dataset.doi = record.id; button.setAttribute('aria-pressed', String(record.id === state.selected));
    const top = el('div', undefined, 'record-top'); top.append(el('span', record.published || 'Undated'), el('span', record.type));
    const authors = record.authors.length ? record.authors.slice(0, 2).join('; ') + (record.authors.length > 2 ? ` + ${record.authors.length - 2} more` : '') : 'Authors not supplied';
    const bottom = el('div', undefined, 'record-bottom'); bottom.append(el('span', record.citations === null ? 'Count not supplied' : `${record.citations.toLocaleString()} Crossref citations`));
    if (record.funders.length) bottom.append(el('span', 'Funding recorded'));
    if (record.updates.length) bottom.append(el('span', 'Update links recorded'));
    button.append(top, el('h3', record.title), el('p', authors), bottom);
    button.addEventListener('click', () => { state.selected = record.id; document.querySelectorAll('.record').forEach(b => { b.classList.toggle('active', b === button); b.setAttribute('aria-pressed',String(b === button)); }); renderDetail(record);
      if (matchMedia('(max-width:1100px)').matches) reveal($('detail'));
    });
    results.append(button);
  }
  if (!state.visible.length) results.append(el('p', state.records.length ? 'No works match these filters. Check the funder, award text, topic or affiliation.' : state.mode === 'live' ? 'Your next research trail starts here. Search by topic, title, author or DOI.' : 'The saved sample is unavailable. Try Search Crossref for live records.', 'empty'));
  renderDetail(state.visible.find(r => r.id === state.selected));
}
function renderTimeline() {
  const container = $('timeline'); container.replaceChildren();
  const bars = histogram(state.visible), maximum = Math.max(1, ...bars.map(b => b[1]));
  if (!bars.length) { container.append(el('p', 'Publication years appear after records are loaded.', 'help')); return; }
  for (const [year, count] of bars) { const column = el('div', undefined, 'bar-column'); column.title = `${year}: ${count} records in this view`; column.setAttribute('aria-label', column.title); const bar = el('div', undefined, 'bar'); bar.style.height = `${Math.max(5, count / maximum * 62)}px`; column.append(bar, el('small', year)); container.append(column); }
}
function section(title, contents) { const block = el('section', undefined, 'detail-block'); block.append(el('h3', title)); for (const content of contents) block.append(content); return block; }
function renderDetail(record) {
  const detail = $('detail'); detail.replaceChildren();
  if (!record) { detail.append(el('p', 'Select a research record to inspect authors, funding, updates and source dates.', 'help')); return; }
  const back = el('button','Back to selected paper in results','return-record');
  back.addEventListener('click',()=>reveal($('results').querySelector('.record.active')));
  detail.append(back);
  detail.append(el('p', 'THE RECORD / ' + record.type.toUpperCase(), 'section-label'), el('h2', record.title), el('p', record.authors.join('; ') || 'Author metadata not supplied.', 'detail-authors'));
  const doiLink = link(record.id + ' ↗', 'https://doi.org/' + record.id); doiLink.className = 'doi-link'; detail.append(doiLink);
  const actions = el('div', undefined, 'detail-actions');
  const copy = el('button', 'Copy citation'); copy.id = 'copy-citation'; copy.addEventListener('click', async () => { const value = citation(record); try { await navigator.clipboard.writeText(value); status('Bibliographic citation copied. Check formatting against your required style.'); } catch { const pre = el('pre', value); detail.append(pre); status('Copy the citation displayed below the record.'); } });
  const save = el('button', 'Save receipt JSON ↓'); save.id = 'save-receipt'; save.addEventListener('click', () => download('research-receipt.json', JSON.stringify({tool:'Research Ledger',provider:'Crossref',capturedAt:state.mode === 'saved' ? capture().capturedAt : state.liveAt,source:state.mode === 'live' ? state.liveURL : capture().sources,record:record.raw,limitations:'Metadata, not full text. Missing fields are not evidence of absence.'},null,2),'application/json'));
  const trail = el('button', 'Trace references ↗');
  trail.addEventListener('click', () => traceFromLedger(record.id));
  trail.title = 'Open Paper trails and check this DOI with Crossref';
  const citing = el('button','Find in Europe PMC ↗');
  citing.title = 'Send this DOI to Europe PMC to explore citing papers';
  citing.addEventListener('click', () => citeFromLedger(record.id));
  actions.append(copy, save, trail, citing); detail.append(actions);
  const metadata = el('dl', undefined, 'metadata');
  for (const [name, value] of [['Published',record.published || 'Not supplied'],['Cited-by in Crossref',record.citations === null ? 'Not supplied' : record.citations.toLocaleString()],['Journal / series',record.journal || 'Not supplied'],['Publisher',record.publisher || 'Not supplied']]) { const entry = el('div'); entry.append(el('dt',name),el('dd',value)); metadata.append(entry); }
  detail.append(metadata);
  detail.append(section('Recorded author affiliations',[el('p',record.affiliations.join('; ')||'No affiliations supplied in this record.')]));
  const funders = el('ul');
  for (const f of record.funders) {
    const item = el('li', f.name || 'Name not supplied');
    if (f.doi || f.key.startsWith('https://ror.org/')) {
      item.append(' · ', link(f.doi || f.key, f.doi ? 'https://doi.org/' + f.doi : f.key));
    }
    if (f.awards.length) item.append(' · Award: ' + f.awards.join(', '));
    const count=state.records.filter(r=>r.funders.some(other=>other.key===f.key)).length;
    if(f.key && count>1){
      const more=el('button','See all '+count+' papers with this funder');
      more.className='more-funder';more.dataset.funder=f.key;
      more.title='Clear filters and match this funder in the current collection';
      more.onclick=()=>{
        clearLocal();state.funder=f.key;state.selected='';
        history.replaceState(null,'',location.pathname);
        render();$('results').scrollTop=0;reveal($('matches'));
      };
      item.append(more);
    }
    funders.append(item);
  }
  actions.after(section('Funding in this record', record.funders.length ? [funders] : [el('p','No funding metadata was supplied in this record. This does not establish that the work was unfunded.')]));
  metadata.before(openPanel(record.id,el,link));
  const follow=section('Where to go next',[]);
  const related=connections(record,state.records);
  if(related.length){
    follow.append(el('p','These links use the full '+(state.mode==='saved'?'selected capture':'returned live set')+'. Opening one clears local filters. Matching names can belong to different people or organizations.'));
    for(const {record:other,reason} of related){
      const b=el('button',undefined,'related-paper');
      b.append(el('small',reason),el('span',other.title));
      b.onclick=()=>{resetView(other.id);reveal($('detail'));};
      follow.append(b);
    }
  }else follow.append(el('p','No shared award, funder, author name, publication or linked DOI was found in this set.'));
  const next=el('button','Open another paper from these results');
  next.disabled=state.visible.length<2;
  next.onclick=()=>randomPaper(state.visible);
  follow.append(next);
  if(state.mode==='saved'){
    const permalink=el('a','Link to this DOI in Research Ledger');
    permalink.href='./?paper='+encodeURIComponent(record.id)+'#detail';
    follow.append(permalink);
  }
  follow.id='follow';
  follow.tabIndex=-1;
  const jump=el('button','Explore related papers ↓');
  jump.onclick=()=>reveal(follow);
  actions.append(jump);
  metadata.before(follow);
  const updates = [...record.updates, ...record.relations];
  if (updates.length) { const list = el('ul'); for (const u of updates) { const item = el('li'); item.append(document.createTextNode(u.kind.replaceAll('-', ' ') + (u.date ? ` (${u.date})` : '') + ': ')); if (u.idType === 'doi' && /^10\.\d{4,9}\/\S+$/.test(u.id)) item.append(link(u.id,'https://doi.org/' + u.id)); else item.append(document.createTextNode(u.id)); list.append(item); } detail.append(section('Recorded updates & relationships', [list,el('p','These are directional links supplied in metadata. They may point from an update notice to the affected work; they are not a complete correction or retraction check.')])); }
  else detail.append(section('Recorded updates & relationships',[el('p','No update or relationship links were supplied in this record. Check the publisher for current status; this is not confirmation that there have been no corrections or retractions.')]));
  const comparison = compareRecord(record, previousRecords());
  const comparisonText = state.mode === 'live' ? 'Live lookup. This result is not added to the public snapshot history.' : comparison.status === 'baseline' ? 'Baseline capture. A second weekly capture is needed to compare this record over time.' : comparison.status === 'new-to-sample' ? 'New to this retained search sample. This does not mean newly published.' : `${comparison.citationChange === null ? 'Citation count not comparable' : `Crossref cited-by change: ${comparison.citationChange > 0 ? '+' : ''}${comparison.citationChange}`} · ${comparison.changedFields.length ? 'Changed metadata: ' + comparison.changedFields.join(', ') : 'No changes in the compared bibliographic fields'}. Counts may also fall when provider records are revised.`;
  detail.append(section('Capture comparison',[el('p',comparisonText)]));
  const timing = el('p', `Metadata deposited: ${record.deposited ? prettyDate(record.deposited) : 'not supplied'}. Indexed by Crossref: ${record.indexed ? prettyDate(record.indexed) : 'not supplied'}. Captured here: ${datetime(state.mode === 'saved' ? capture().capturedAt : state.liveAt)}.`);
  detail.append(section('Dates & provenance',[timing,link('Inspect the Crossref source JSON ↗', 'https://api.crossref.org/works/' + encodeURIComponent(record.id))]));
}
function download(filename, contents, type) { const url = URL.createObjectURL(new Blob([contents],{type})); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(url),1000); status('Download prepared. The receipt includes the original capture time and source.'); }
async function liveSearch(event) {
  event.preventDefault(); if (state.busy) return;
  let url; try { url = searchURL({query:$('search-query').value,mode:$('search-mode').value,from:$('from').value,until:$('until').value,affiliation:config.institutions.find(i=>i.id===$('institution').value)?.query||''}); } catch (error) { status(error.message,true); return; }
  const previous = cache.get(url);
  if (previous && Date.now() - previous.time < 15 * 60 * 1000) { applyLive(previous.payload, url, previous.at); status(`${state.records.length} results · reused this tab's 15-minute cache · captured ${datetime(previous.at)}.`); return; }
  if (Date.now() < nextRequestAt) { status(`Please wait ${Math.ceil((nextRequestAt-Date.now())/1000)} seconds before another provider request.`,true); return; }
  state.busy = true; $('search-submit').disabled = true; status('Searching Crossref…');
  const generation = viewGeneration;
  const controller = new AbortController(); activeRequest = controller; const timer = setTimeout(() => controller.abort(),30000);
  try {
    const response = await fetch(url,{signal:controller.signal,headers:{Accept:'application/json'},referrerPolicy:'no-referrer'});
    nextRequestAt = Date.now() + 1500;
    if (response.status === 429 || response.status === 503) {
      const retry = response.headers.get('Retry-After'); const seconds = /^\d+$/.test(retry || '') ? Number(retry) : Math.max(30, (Date.parse(retry) - Date.now())/1000 || 30);
      nextRequestAt = Date.now() + Math.max(30,seconds) * 1000;
      throw new Error(`Crossref is busy or limiting requests. Wait ${Math.ceil(Math.max(30,seconds))} seconds, then try again. Your existing results remain available.`);
    }
    if (response.status === 404) throw new Error('Crossref could not find that DOI. Check the identifier; some DOIs are registered with other agencies.');
    if (!response.ok) throw new Error(`Crossref returned HTTP ${response.status}. Try again later or explore the saved collection.`);
    const payload = await response.json();
    if (generation !== viewGeneration) return;
    const at = new Date().toISOString(); applyLive(payload,url,at); cache.set(url,{payload,at,time:Date.now()});
    if (cache.size > 20) cache.delete(cache.keys().next().value);
    status(`${state.records.length} ${state.records.length === 1 ? 'record' : 'ranked results'} · live capture ${datetime(at)}${payload.message?.['total-results'] ? ' · a limited page, not every matching record' : ''}.`);
  } catch (error) { if (generation !== viewGeneration) return; status(error.name === 'AbortError' ? 'Crossref did not respond within 30 seconds. Please retry or use the saved sample.' : error instanceof TypeError ? 'Could not reach Crossref. Check your connection or use the saved sample; existing results are preserved.' : error.message,true); }
  finally { clearTimeout(timer); activeRequest = null; state.busy = false; $('search-submit').disabled = false; }
}
function applyLive(payload,url,at) {
  if (payload.status !== 'ok' || !payload.message) throw new Error('Crossref returned an unexpected response. Existing results were preserved.');
  const raw = payload.message.items || (payload.message.DOI ? [payload.message] : null);
  if (!Array.isArray(raw)) throw new Error('Crossref returned an unexpected result format.');
  const byDoi = new Map(raw.map(item => { const record = normalize(item); return [record.id, record]; }));
  const records = [...byDoi.values()];
  state.funder = ''; $('award').value = '';
  state.records = records; state.liveURL = url; state.liveAt = at; state.selected = ''; $('filter').value = ''; render();
}
function renderSavedSearches(){const box=$('saved-searches');box.replaceChildren();savedSearches.forEach((query,index)=>{const row=el('div');const b=el('button',query.query);b.type='button';b.addEventListener('click',()=>{setMode('live');$('search-query').value=query.query;$('search-mode').value=query.mode;$('search-mode').dispatchEvent(new Event('change'));$('from').value=query.from;$('until').value=query.until;$('institution').value=query.institution;updateInstitution();status('Saved search restored. Select Search Crossref to request current results.');});const remove=el('button','Remove');remove.type='button';remove.setAttribute('aria-label','Remove saved search '+query.query);remove.addEventListener('click',()=>{savedSearches.splice(index,1);persistSearches();});row.append(b,remove);box.append(row);});}
function persistSearches(){try{localStorage.setItem(savedKey,JSON.stringify(savedSearches));}catch{status('Browser storage unavailable. Export searches to keep them.',true);}renderSavedSearches();}
function updateInstitution(){const item=config.institutions.find(i=>i.id===$('institution').value);$('institution-feed').replaceChildren();if(item)$('institution-feed').append(link(item.label+' RSS',`./feeds/${item.id}.xml`));render();}
$('institution').addEventListener('change',updateInstitution);
$('save-search').addEventListener('click',()=>{const query={query:$('search-query').value.trim(),mode:$('search-mode').value,from:$('from').value,until:$('until').value,institution:$('institution').value};try{searchURL(query);if(savedSearches.length>=config.maxSavedSearches)throw Error('Export or remove a saved search before adding another.');if(!savedSearches.some(x=>JSON.stringify(x)===JSON.stringify(query)))savedSearches.push(query);persistSearches();status('Search saved in this browser.');}catch(e){status(e.message,true);}});
$('export-searches').addEventListener('click',()=>download('research-searches.json',JSON.stringify({schema:'researchledger/searches/v1',searches:savedSearches},null,2),'application/json'));
$('find-paper').addEventListener('click',()=>{
  if(state.mode !== 'live') setMode('live');
  reveal($('search-query'));
});
$('browse-saved').addEventListener('click',event=>{
  if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && state.mode !== 'saved') setMode('saved');
});
function prepareExample() {
  const records = state.ledger.captures[0].records.map(r => normalize(r.work,r.topics));
  const funded = r => r.funders.some(f => f.name && f.awards.length);
  const paper = records.find(r => funded(r) && /wildfire/i.test(r.title)) || records.find(funded);
  const button = $('example');
  if (!paper) { button.hidden = true; return; }
  button.textContent = /wildfire/i.test(paper.title) ? 'See who funded a wildfire study' : 'See a paper with a funding award';
  button.disabled = false;
  button.addEventListener('click',()=>{
    state.capture = 0;
    $('capture').value = '0';
    state.topic = '';
    document.querySelectorAll('[data-topic]').forEach(b=>b.classList.toggle('selected',!b.dataset.topic));
    $('institution').value = '';
    $('institution-feed').replaceChildren();
    setMode('saved',paper.id);
    reveal($('detail'));
  });
}
$('saved-mode').addEventListener('click', () => setMode('saved'));
$('live-mode').addEventListener('click', () => setMode('live'));
$('capture').addEventListener('change', () => { leaveGroup(); state.capture = Number($('capture').value); setSaved(); });
$('topic-buttons').addEventListener('click', event => { const button = event.target.closest('button[data-topic]'); if (!button) return; leaveGroup(); state.topic = button.dataset.topic; $('filter').value = ''; document.querySelectorAll('[data-topic]').forEach(b => b.classList.toggle('selected',b===button)); render(); });
$('funder').addEventListener('change', () => {
  state.funder = $('funder').value;
  if (state.funder === 'missing') $('award').value = '';
  render();
});
$('award').addEventListener('input', render);
$('filter').addEventListener('input',render); $('sort').addEventListener('change',render);
$('search-form').addEventListener('submit',liveSearch);
$('search-mode').addEventListener('change',() => { const disabled = $('search-mode').value === 'doi'; $('from').disabled = disabled; $('until').disabled = disabled; });
$('export-csv').addEventListener('click',() => download('research-ledger.csv',csv(state.visible,state.mode === 'saved' ? capture().capturedAt : state.liveAt),'text/csv;charset=utf-8'));
try {
  const configResponse=await fetch('./config.json');if(!configResponse.ok)throw Error('Configuration unavailable');config=await configResponse.json();for(const i of config.institutions){const o=el('option',i.label);o.value=i.id;$('institution').append(o);}try{savedSearches=validateSavedSearches(JSON.parse(localStorage.getItem(savedKey)));}catch{}renderSavedSearches();
  const response = await fetch('./data/ledger.json'); if (!response.ok) throw new Error('Saved collection unavailable');
  state.ledger = await response.json(); if (!state.ledger.captures?.length) throw new Error('No captures');
  $('capture-count').textContent = state.ledger.captures.length;
  $('latest-date').textContent = prettyDate(state.ledger.captures[0].capturedAt);
  state.ledger.captures.forEach((c,i) => { const option=el('option',datetime(c.capturedAt)); option.value=i; $('capture').append(option); });
  prepareExample();
  startDiscovery().catch(()=>{$('discovery-scope').textContent='The shortcuts could not load. Browse titles below or use the collection filters.';});
  // A live search may already be underway while the large saved sample downloads.
  if (state.mode === 'saved') {
    const preset = new URLSearchParams(location.search);
    state.funder = (preset.get('funder') || '').slice(0, 300);
    $('award').value = state.funder === 'missing' ? '' : (preset.get('award') || '').slice(0, 200);
    const paper = doi(preset.get('paper'));
    if (paper && !state.ledger.captures[0].records.some(row => doi(row.work.DOI) === paper)) {
      setMode('live');
      $('search-mode').value = 'doi';
      $('search-mode').dispatchEvent(new Event('change'));
      $('search-query').value = paper;
      status('This DOI is outside the latest saved sample. Select Search Crossref to request its record.');
    } else {
      if (paper) { $('filter').value = paper; state.selected = paper; }
      setSaved();
      if(paper&&location.hash==='#detail')reveal($('detail'));
    }
  }
} catch {
  $('example').hidden = true;
  $('latest-date').textContent = 'Saved sample unavailable';
  $('capture-count').textContent='0';
  if (state.mode === 'saved') {
    state.records=[];
    render();
    status('The saved collection could not load. Search Crossref remains available for live lookups.',true);
  }
}

function clearLocal(){
  group=null;state.topic='';state.funder='';
  for(const id of ['filter','award','institution'])$(id).value='';
  $('institution-feed').replaceChildren();
  $('sort').value='newest';
  document.querySelectorAll('[data-topic]').forEach(b=>b.classList.toggle('selected',!b.dataset.topic));
}
function resetView(selected=''){
  clearLocal();state.selected=selected;render();
  history.replaceState(null,'',location.pathname);
}
function randomPaper(records){
  const options=records.length>1?records.filter(r=>r.id!==state.selected):records;
  if(!options.length)return;
  const record=options[Math.floor(Math.random()*options.length)];
  state.selected=record.id;
  render();reveal($('detail'));
}
function latest(){
  clearLocal();state.capture=0;$('capture').value='0';setMode('saved');
}
$('reset-view').onclick=()=>{resetView();reveal($('status'));};
$('next-paper').onclick=()=>randomPaper(state.visible);
$('surprise').onclick=()=>{
  history.replaceState(null,'',location.pathname);
  latest();
  if(!picks.length)picks=[...state.records];
  const pool=picks.length>1?picks.filter(r=>r.id!==state.selected):picks;
  const chosen=pool[Math.floor(Math.random()*pool.length)];
  if(!chosen)return;
  picks=picks.filter(r=>r.id!==chosen.id);
  randomPaper([chosen]);
};
function openGroup(id){
  const choice=groups.find(g=>g.id===id);
  if(!choice){
    status('This group is outside the latest saved sample. Try another starting point.');
    reveal($('discover'));return;
  }
  latest();group=choice;
  if(id==='cited')$('sort').value='citations';
  state.selected='';render();
  $('results').scrollTop=0;
  reveal($('matches'));
}
function readFragment(){
  if(location.hash.startsWith('#explore='))openGroup(location.hash.slice(9));
  else if(!location.hash && group)latest();
}
async function startDiscovery(){
  const [index,settings]=await Promise.all(['./data/discovery.json','./discovery.json'].map(async path=>{
    const response=await fetch(path);if(!response.ok)throw Error('Discovery unavailable');return response.json();
  }));
  const latestCapture=state.ledger.captures[0];
  if(index.capturedAt!==latestCapture.capturedAt)throw Error('Capture changed');
  const ids=new Set(latestCapture.records.map(r=>doi(r.work.DOI)));
  groups=index.groups.map(g=>({...g,members:new Set(g.ids.filter(id=>ids.has(id)))})).filter(g=>g.members.size);
  $('discovery-scope').textContent=ids.size.toLocaleString()+' saved works · '+prettyDate(index.capturedAt)+'. Choose a topic, clue or university. Counts overlap and cover this sample only.';
  $('surprise').disabled=!ids.size;
  for(const category of new Set(groups.map(g=>g.category))){
    const block=el('div',undefined,'group-block');
    block.append(el('h3',category));
    const grid=el('div',undefined,'group-grid');
    for(const item of groups.filter(g=>g.category===category)){
      const a=el('a',undefined,'group-link');
      a.href='#explore='+item.id;
      a.append(el('span',item.name),el('strong',item.members.size.toLocaleString()));
      a.title=item.note;
      a.onclick=e=>{
        if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
        e.preventDefault();
        const hash='#explore='+item.id;
        if(location.hash!==hash||location.search)history.pushState(null,'',location.pathname+hash);
        openGroup(item.id);
      };
      grid.append(a);
    }
    block.append(grid);$('groups').append(block);
  }
  for(const term of settings.live){
    const button=el('button',term+' ↗');
    button.onclick=()=>{
      if(state.busy){reveal($('status'));return;}
      history.replaceState(null,'',location.pathname);
      clearLocal();setMode('live');
      $('search-mode').value='topic';$('search-mode').dispatchEvent(new Event('change'));
      $('from').value='';$('until').value='';$('search-query').value=term;
      $('search-form').requestSubmit();reveal($('status'));
    };
    $('live-examples').append(button);
  }
  window.addEventListener('hashchange',readFragment);
  readFragment();
}
