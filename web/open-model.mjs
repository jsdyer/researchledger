// Both the snapshot collector and browser use the same exact-DOI and open-location rules.
export function doi(value) {
  const id = String(value || '').trim().toLowerCase().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/, '');
  return /^10\.\d{4,9}\/[^\s<>"\\]+$/u.test(id) && id.length <= 300 &&
    !id.split('/').some(part => part === '.' || part === '..') ? id : '';
}
export function endpoint(value) {
  const id = doi(value);
  if (!id) throw Error('Invalid DOI');
  return 'https://api.openalex.org/works/https://doi.org/' + id.split('/').map(encodeURIComponent).join('/') +
    '?select=id,doi,display_name,open_access,best_oa_location,updated_date';
}
function httpsLink(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return '';
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
export function normalizeCopy(requested, work) {
  const id = doi(requested);
  if (!id) throw Error('Invalid DOI');
  if (work === null) return {doi:id, status:'not-indexed'};
  if (doi(work.doi) !== id || typeof work.open_access?.is_oa !== 'boolean') throw Error('Unexpected OpenAlex DOI record');
  const record = {doi:id, title:String(work.display_name || id), status:'unlisted',
    source:/^https:\/\/openalex\.org\/W\d+$/.test(work.id) ? work.id : '', providerUpdated:work.updated_date || ''};
  const at = work.best_oa_location;
  if (!work.open_access.is_oa || at?.is_oa !== true) return record;
  const landing = httpsLink(at.landing_page_url), pdf = httpsLink(at.pdf_url);
  if (!landing && !pdf) return record;
  return {...record, status:'listed', landing, pdf, venue:String(at.source?.display_name || ''),
    organization:String(at.source?.host_organization_name || ''), host:new URL(pdf || landing).hostname, version:String(at.version || ''), license:String(at.license || '')};
}
export function versionName(value) {
  return ({publishedVersion:'Published version', acceptedVersion:'Accepted manuscript', submittedVersion:'Submitted manuscript'})[value] || value || 'Version unreported';
}
