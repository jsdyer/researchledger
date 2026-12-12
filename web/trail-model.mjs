import {doi} from './open-model.mjs';

export function phrase(input) {
  const value = input.trim().replace(/\s+/gu,' ');
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ’'\-]{0,59}$/u.test(value) || value.split(' ').length>7)
    throw Error('Try one to seven words using letters, numbers, apostrophes or hyphens.');
  return value;
}

export function pubmedURL(input,year,article=false) {
  if(!Number.isInteger(year)) throw Error('Invalid year');
  const term = '"'+phrase(input)+'"[Title] AND '+year+'[dp]';
  if(article) return 'https://pubmed.ncbi.nlm.nih.gov/?'+new URLSearchParams({term});
  return 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?'+new URLSearchParams({
    db:'pubmed',term,retmax:0,retmode:'json',tool:'coolcode_researchledger'
  });
}

export function exactDOI(value) {
  const id=doi(value);
  if (!id) throw Error('Use a DOI such as 10.1016/j.scitotenv.2020.138506.');
  return id.split('/').map(encodeURIComponent).join('/');
}

export function crossrefURL(value) {
  const base='https://api.crossref.org/works', text=value.trim();
  if(!text || text.length>300) throw Error('Enter a paper title, keywords or a DOI.');
  if(doi(text)) return base+'/'+exactDOI(text);
  if(/^https?:|^doi:|^10\.\d+\//i.test(text)) throw Error('Paste the DOI or its doi.org link, or type title words.');
  return base+'?'+new URLSearchParams({'query.bibliographic':text,rows:10,select:'DOI,title,published'});
}

export function citation(item,expected) {
  const id=doi(item?.DOI);
  if(!id || expected && id!==doi(expected)) throw Error('Crossref did not return the requested DOI.');
  const title=String(item?.title?.[0]||id).replace(/<[^>]*>/g,'').slice(0,450);
  const year=item?.published?.['date-parts']?.[0]?.[0];
  const references=Array.isArray(item?.reference)?item.reference:[];
  const refs=[...new Set(references.map(r=>doi(r.DOI)).filter(d=>d&&d!==id))];
  return {id,title,year:Number.isInteger(year)?year:null,refs};
}

export function sharedReferences(a,b) {
  const index=new Set(b);
  return [...new Set(a)].filter(x=>index.has(x));
}

export function bestPair(edges) {
  const list=Object.keys(edges);
  let pair=[list[0],list[1]],max=-1;
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const n=sharedReferences(edges[list[i]],edges[list[j]]).length;
    if (n>max) { pair=[list[i],list[j]];max=n; }
  }
  return pair;
}

export function chartData(rows, proportional) {
  const ceiling=Math.max(...rows.flat(),1);
  return rows.map(row=>{
    if(row.some(n=>!Number.isSafeInteger(n)||n<0)) throw Error('Invalid annual counts');
    const scale=proportional?Math.max(...row,1):ceiling;
    return row.map(n=>Math.round(n*1000/scale)/10);
  });
}

// Resolve only identifiers from the saved file. A link never submits a search.
function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
}
export function initialTrends(series, years, search) {
  const params=new URLSearchParams(search);
  const choose=params.get('view')==='trends';
  const find=key=>series.findIndex(s=>!s.live && s.index===params.get('index') && slug(s.name)===params.get(key));
  const requested=choose?find('topic'):-1;
  const first=requested<0?0:requested;
  const alternate=requested<0?-1:find('other');
  const same=series.findIndex(s=>!s.live && s.name===series[first].name && s.index!==series[first].index);
  const second=alternate>=0 && alternate!==first?alternate:same;
  const year=choose?years.findIndex(y=>String(y)===params.get('year')):-1;
  return {selected:[first,second>=0?second:(first===0?1:0)],yearIndex:year>=0?year:years.length-1};
}
