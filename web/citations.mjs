import {citationURL, readCitations} from './citation-model.mjs';

const $ = id => document.getElementById('citation-' + id);
const status = $('status');
const history = [];
let current, active, cooldown = 0;

function element(tag, text, cls) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (cls) item.className = cls;
  return item;
}

function heading(paper) {
  const title = element(paper.link ? 'a' : 'strong',paper.title);
  if (paper.link) {
    title.href = paper.link;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const info = element('div', '', 'citation-info');
  info.append(title);
  if (paper.authors) info.append(element('p',paper.authors));
  const details = [paper.journal, paper.id ? paper.source + ' ' + paper.id : 'No indexed link'].filter(Boolean);
  info.append(element('small',details.join(' · ')));
  return info;
}

function paperRow(paper, origin) {
  const item = element('li');
  const date = element('div', paper.year ? String(paper.year) : '—', 'citation-year');
  if (paper.year && origin?.year) {
    const gap = paper.year - origin.year;
    const span = Math.abs(gap) + (Math.abs(gap) === 1 ? ' year ' : ' years ');
    date.append(element('small',gap ? span + (gap > 0 ? 'later' : 'earlier') : 'Same year'));
  }
  item.append(date,heading(paper));
  if (paper.link) {
    const actions = element('div','','citation-actions');
    for (const kind of ['citations','references']) {
      const label = kind === 'references' ? 'References' : 'Cited by' +
        (paper.count === null ? '' : ' (' + paper.count.toLocaleString() + ')');
      const button = element('button',label);
      button.setAttribute('aria-label',label + ' for ' + paper.title);
      button.onclick = () => follow({kind, paper, query:current.request.query});
      actions.append(button);
    }
    item.append(actions);
  }
  return item;
}

function display(result) {
  const {request, total, page, papers, stamp, next} = result;
  const {kind, paper, query} = request;
  $('query').value = query;
  $('heading').textContent = kind === 'search' ? 'Papers matching “' + query + '”' :
    kind === 'citations' ? 'Papers citing this study' : 'References in this study';
  const focus = $('focus');
  focus.replaceChildren();
  if (paper) {
    const opposite = kind === 'citations' ? 'references' : 'citations';
    const toggle = element('button',kind === 'citations' ? 'Show its references' : 'Show citing papers');
    toggle.onclick = () => follow({kind:opposite, paper, query});
    focus.append(element('div',String(paper.year || '—'),'citation-year'),heading(paper),toggle);
  }
  const count = total.toLocaleString() + (total === 1 ? ' result' : ' results');
  $('summary').textContent = papers.length ?
    count + ' in Europe PMC · Page ' + page + ' · ' + papers.length + ' shown' :
    kind === 'search' ? 'No matches in Europe PMC. Try a shorter title or a topic.' :
    'Europe PMC has no links on this page. Try the other direction or open the paper.';
  if (kind === 'citations' && paper.count !== null && paper.count !== total) {
    $('summary').append(element('span',
      'The paper record reports ' + paper.count.toLocaleString() +
      '. This total comes from the citing papers list, which can differ.', 'citation-note'));
  }
  $('stamp').textContent = 'Checked ' + stamp + ' · Europe PMC';
  $('back').disabled = !history.length;
  $('next').hidden = !next;
  $('list').replaceChildren(...papers.map(row => paperRow(row, paper)));
  $('output').hidden = false;
  if (!$('output').closest('[hidden]')) {
    $('heading').focus({preventScroll:true});
    $('output').scrollIntoView({block:'start'});
  }
}

async function follow(request) {
  active?.abort();
  if (Date.now() < cooldown) {
    status.textContent = 'Europe PMC is limiting requests. Please wait a minute before trying again.';
    return;
  }
  const run = new AbortController();
  active = run;
  const timer = setTimeout(() => run.abort(),65000);
  status.textContent = 'Looking up ' + (request.kind === 'search' ? 'papers' : request.kind) + ' in Europe PMC…';
  $('output').setAttribute('aria-busy','true');
  if (!status.closest('[hidden]')) status.scrollIntoView({block:'nearest'});
  try {
    const response = await fetch(citationURL(request), {
      signal:run.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'
    });
    if (run !== active) return;
    if (response.status === 429) cooldown = Date.now()+60000;
    if (!response.ok) throw new Error(String(response.status));
    const result = readCitations(request, await response.json());
    if (run !== active) return;
    result.stamp = new Date().toISOString().slice(0,16).replace('T',' ') + ' UTC';
    if (current) history.push(current);
    if (history.length > 30) history.shift();
    current = result;
    status.textContent = '';
    display(result);
  } catch (error) {
    if (run !== active) return;
    const message = error.message === '503' ? 'Europe PMC is temporarily unavailable. Try again shortly.' :
      error.message === '429' ? 'Europe PMC is busy. Try again in a minute.' :
      error.message === '400' ? 'Europe PMC could not read that query. Try a shorter phrase.' :
      error.message === '404' ? 'This list is unavailable. Try another paper or direction.' :
      'Europe PMC did not return a usable page. Please try again.';
    status.textContent = message + (current ? ' Your last results are still below.' : '');
    if (!$('status').closest('[hidden]')) status.scrollIntoView({block:'nearest'});
  } finally {
    clearTimeout(timer);
    if (run === active) {
      active = null;
      $('output').removeAttribute('aria-busy');
    }
  }
}

export function searchCitations(query) {
  $('query').value = query.trim();
  if (!$('query').value) return $('query').reportValidity();
  return follow({kind:'search',query:$('query').value});
}
$('form').onsubmit = event => {
  event.preventDefault();
  searchCitations($('query').value);
};
for (const button of $('examples').querySelectorAll('button')) {
  button.onclick = () => searchCitations(button.dataset.query);
}
$('next').onclick = () => { if (current?.next) follow(current.next); };
$('back').onclick = () => {
  if (!history.length) return;
  active?.abort();
  active = null;
  $('output').removeAttribute('aria-busy');
  status.textContent = '';
  current = history.pop();
  display(current);
};
