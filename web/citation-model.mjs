import {doi} from './open-model.mjs';

const endpoint = 'https://www.ebi.ac.uk/europepmc/webservices/rest/';
const size = 8;
const paths = new Map([
  ['search', 'result'],
  ['citations', 'citation'],
  ['references', 'reference']
]);

// An article key is a pair. Never infer a PubMed ID from an unindexed citation.
function hasKey(paper) {
  return /^[A-Z]{2,8}$/.test(paper?.source || '') && /^[A-Za-z0-9_-]{1,90}$/.test(paper?.id || '');
}
export function citationURL({kind, query, paper, cursor, page = 1}) {
  if (!paths.has(kind) || !Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page');
  if (kind === 'search') {
    const term = query.trim();
    if (!term || term.length > 300) throw new Error('Enter a title, topic or DOI.');
    const id = doi(term);
    const params = new URLSearchParams({query: id ? 'DOI:"' + id + '"' : term, format:'json', pageSize:size});
    if (cursor) params.set('cursorMark',cursor);
    return endpoint + 'search?' + params;
  }
  if (!hasKey(paper)) throw new Error('Missing Europe PMC identifier');
  return endpoint + paper.source + '/' + paper.id + '/' + kind + '?' +
    new URLSearchParams({format:'json', page, pageSize:size});
}

// Some records have encoded formatting and long contributor lists. Keep only readable metadata.
function clean(text, max = 550) {
  if (typeof text !== 'string') return '';
  const value = text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"').replace(/<\/?(?:i|b|em|strong|sub|sup)>/gi,'').trim();
  return value.length > max ? value.slice(0,max)+'…' : value;
}
function asPaper(row) {
  const key = hasKey(row) ? {source:row.source, id:row.id} : {};
  const link = key.id ? 'https://europepmc.org/article/' + key.source + '/' + key.id : '';
  return {
    ...key, link,
    title:clean(row?.title) || clean(row?.unstructuredInformation) || 'Title unavailable',
    authors:clean(row?.authorString,150),
    journal:clean(row?.journalTitle || row?.journalAbbreviation,100),
    year:/^\d{4}$/.test(row?.pubYear) ? Number(row.pubYear) : null,
    count:Number.isSafeInteger(row?.citedByCount) && row.citedByCount >= 0 ? row.citedByCount : null
  };
}
export function readCitations(request, data) {
  const {kind, page = 1} = request;
  const name = paths.get(kind);
  const total = data?.hitCount;
  const rows = data?.[name + 'List']?.[name] ?? (total === 0 ? [] : null);
  if (!name || !Number.isSafeInteger(total) || total < 0 || !Array.isArray(rows)) {
    throw new Error('Unexpected Europe PMC response');
  }
  const cursor = typeof data.nextCursorMark === 'string' ? data.nextCursorMark : '';
  const more = rows.length && page * size < total &&
    (kind !== 'search' || (cursor && cursor !== request.cursor));
  return {
    request, page, total, papers:rows.map(asPaper),
    next:more ? {...request,page:page+1,cursor} : null
  };
}
