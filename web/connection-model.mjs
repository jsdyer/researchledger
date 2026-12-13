export const types=['patents','datasets','papers'];
export function normalize(value){
  return String(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
export function buildIndex(raw){
  const shared=new Map();
  const grants=raw.projects.map(p=>{
    const orgs=[...new Set(p.patents.map(v=>v[2]))].sort();
    const text=normalize([p.id,...types.flatMap(t=>p[t].flat())].join(' '));
    for(const t of types)for(const row of p[t]){
      const key=t+'/'+row[0];
      if(!shared.has(key))shared.set(key,[]);
      shared.get(key).push(p.id);
    }
    return {...p,orgs,text};
  }).sort((a,b)=>Number(b.bc)-Number(a.bc)||a.orgs[0].localeCompare(b.orgs[0])||a.id.localeCompare(b.id));
  return {grants,shared};
}
export function filter(grants,q,scope){
  const parts=normalize(q).split(' ');
  return grants.filter(p=>(scope!=='bc'||p.bc)&&(scope!=='all3'||p.datasets.length)&&parts.every(word=>p.text.includes(word)));
}
export function calendar(p){
  const counts=new Map();
  for(const t of ['papers','datasets'])for(const item of p[t]){
    const y=item[2];
    if(!counts.has(y))counts.set(y,{year:y,papers:0,datasets:0});
    counts.get(y)[t]++;
  }
  return Array.from(counts.values()).sort((a,b)=>a.year-b.year);
}
export function records(p,type,query='',year=''){
  const words=normalize(query).split(' ');
  return p[type].filter(row=>(!year||type==='patents'||String(row[2])===String(year))&&words.every(w=>normalize(row.join(' ')).includes(w)));
}
export function csv(p){
  const encode=v=>'"'+String(v).replace(/^\s*[=+@\-\t\r]/,m=>"'"+m).replaceAll('"','""')+'"';
  return [['Core project','Type','Identifier','Title','Publication year','Patent organization / journal / funder'],
    ...types.flatMap(t=>p[t].map(r=>[p.id,t,r[0],r[1],t==='patents'?'':r[2],r[t==='patents'?2:t==='papers'?3:4]]))]
    .map(r=>r.map(encode).join(',')).join('\r\n');
}

export function countLabel(n,plural){
  return n.toLocaleString('en-CA')+' '+(n===1?plural.slice(0,-1):plural);
}
