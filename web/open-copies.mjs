import {endpoint, normalizeCopy, versionName} from './open-model.mjs';

const snapshots = fetch(new URL('./data/open-copies.json',import.meta.url))
  .then(response => response.ok ? response.json() : null).catch(() => null);
const recent = new Map(), pending = new Map();
let retryAt = 0;
function liveEntry(id) {
  const entry = recent.get(id);
  return entry && Date.now() - Date.parse(entry.at) < 15*60*1000 ? entry : null;
}
async function retrieve(id) {
  if (Date.now() < retryAt) throw Error('OpenAlex is limiting requests. Try again later.');
  const response = await fetch(endpoint(id),{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(25000)});
  if (response.status === 429) {
    const delay = Number(response.headers.get('Retry-After')) || 60;
    retryAt = Date.now()+Math.max(30,delay)*1000;
    throw Error('OpenAlex is limiting requests. Try again later.');
  }
  if (!response.ok && response.status !== 404) throw Error('OpenAlex is unavailable. Try again later.');
  const copy = normalizeCopy(id,response.status === 404 ? null : await response.json());
  const entry = {copy, at:new Date().toISOString()};
  if (recent.size >= 100) recent.delete(recent.keys().next().value);
  recent.set(id,entry);
  return entry;
}
export function openPanel(id, el, link) {
  const box = el('section',undefined,'detail-block open-copy');
  box.append(el('h3','Open access for this DOI'));
  const result = el('div'), feedback = el('p','','help');
  feedback.setAttribute('role','status');
  const button = el('button','Check OpenAlex');
  button.type = 'button';
  box.append(result,button,el('p','Checking sends this DOI to OpenAlex. Results are reused in this tab for 15 minutes.','help'),feedback);
  function show({copy, at}, label) {
    result.replaceChildren();
    if (copy.status === 'listed') {
      result.append(el('p',[versionName(copy.version),copy.venue,copy.organization].filter(Boolean).join(' · ')),
        el('p','Licence '+(copy.license?.toUpperCase() || 'unreported')+' · Link host '+copy.host));
      const links = el('p');
      if (copy.landing) links.append(link('Open landing page',copy.landing));
      if (copy.landing && copy.pdf) links.append(' · ');
      if (copy.pdf) links.append(link('Open PDF',copy.pdf));
      result.append(links);
    } else {
      result.append(el('p',copy.status === 'not-indexed' ? 'No matching OpenAlex DOI record.' : 'No open location listed for this DOI. Other copies may exist.'));
    }
    const source = el('p',label+' '+at.slice(0,10)+' UTC','help');
    if (copy.source) source.append(' · ',link('OpenAlex record',copy.source));
    result.append(source);
  }
  let requested = false;
  const cached = liveEntry(id);
  if (cached) show(cached,'Checked');
  else snapshots.then(data => {
    if (!requested && data?.records?.[id]) show({copy:data.records[id],at:data.checkedAt},'Saved check');
  });
  button.addEventListener('click',async () => {
    requested = true;
    const known = liveEntry(id);
    if (known) { show(known,'Checked'); feedback.textContent='Reused this tab’s recent check.'; return; }
    button.disabled = true; feedback.textContent='Checking the DOI…';
    try {
      if (!pending.has(id)) pending.set(id,retrieve(id).finally(() => pending.delete(id)));
      show(await pending.get(id),'Checked'); feedback.textContent='Check complete.';
    } catch (error) {
      feedback.textContent = error.message.startsWith('OpenAlex') ? error.message : 'The DOI check could not be completed. Try again later.';
    } finally { button.disabled = false; }
  });
  return box;
}
