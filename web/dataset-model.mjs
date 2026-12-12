// DataCite Public API. A country refers to a creator/contributor affiliation.
// ISO 3166 alpha-2 codes from the public-domain tzdata iso3166.tab.
import {doi} from './open-model.mjs';
export const countries='AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
export const pageSize=8;
export const sampleSpec=year=>({topic:'sea ice',from:year-10,to:year-1,codes:['CA','GB']});
export function validateSpec({topic,from,to,codes}){
  const words=String(topic||'').trim().replace(/\s+/g,' ');
  if(!words||words.length>120||/["\\]/.test(words))throw Error('Enter a phrase of up to 120 characters without double quotes or backslashes.');
  if(![from,to].every(n=>Number.isInteger(+n)&&+n>=1000&&+n<=new Date().getUTCFullYear())||+from>+to)
    throw Error('Enter publication years in order, ending no later than this year.');
  if(!Array.isArray(codes)||codes.length<1||codes.length>2||codes.some(c=>c!=='world'&&!countries.includes(c)))
    throw Error('Choose a valid affiliation.');
  if(codes[0]===codes[1])throw Error('Choose two different affiliations or select No comparison.');
  return {topic:words,from:+from,to:+to,codes};
}
export function datasetURL(spec,code,page=1){
  const {topic,from,to,codes}=validateSpec(spec);
  if(!codes.includes(code)||!Number.isInteger(page)||page<1||page*pageSize>10000)throw Error('Narrow the topic or dates to see more results.');
  const params=new URLSearchParams({
    query:'"'+topic+'" AND publicationYear:['+from+' TO '+to+']',
    'resource-type-id':'dataset','page[size]':String(pageSize),'page[number]':String(page)
  });
  if(code!=='world')params.set('affiliation-country',code);
  return 'https://api.datacite.org/dois?'+params;
}
const text=value=>typeof value==='string'?value.trim():'';
const array=v=>Array.isArray(v)?v:[];
export function datasetPage(body,spec,code,page=1){
  const total=body?.meta?.total;
  if(!Number.isSafeInteger(total)||total<0||!Array.isArray(body?.data)||body.meta.page!==page||
     body.data.length!==Math.min(pageSize,Math.max(total-(page-1)*pageSize,0)))
    throw Error('DataCite returned an incomplete page. Run the search again.');
  const items=body.data.map(row=>{
    const a=row?.attributes,id=doi(row?.id);
    if(!id||a?.types?.resourceTypeGeneral!=='Dataset'||!Number.isInteger(+a.publicationYear)||
       +a.publicationYear<spec.from||+a.publicationYear>spec.to)
      throw Error('A record did not match the requested type or publication years.');
    const links=array(a.relatedIdentifiers).filter(r=>r?.relatedIdentifierType==='DOI'&&doi(r.relatedIdentifier))
      .map(r=>({id:doi(r.relatedIdentifier),relation:text(r.relationType).replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()}));
    return {id,title:text(a.titles?.[0]?.title)||id,year:+a.publicationYear,publisher:text(a.publisher),
      authors:array(a.creators).slice(0,3).map(c=>text(c?.name)).filter(Boolean),creatorCount:array(a.creators).length,
      rights:text(a.rightsList?.[0]?.rightsIdentifier)||text(a.rightsList?.[0]?.rights),
      related:links.slice(0,5),relatedCount:links.length};
  });
  return {code,page,total,items};
}
export function doiURL(id){
  const key=doi(id);
  return key?'https://doi.org/'+key.split('/').map(encodeURIComponent).join('/'):'';
}
