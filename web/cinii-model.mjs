const valid = condition => { if(!condition) throw Error('Invalid CiNii sample'); };

export function joinPages(sample) {
  const {terms, groups, limit}=sample;
  valid(Array.isArray(terms) && terms.length===2 && terms[0]!==terms[1] &&
        terms.every(t=>typeof t==='string' && t.length>0 && t.length<=64));
  valid(Number.isInteger(limit) && limit>0 && limit<=200 && Array.isArray(groups) && groups.length===2);
  const matches=new Map();
  for(const [page,group] of groups.entries()){
    valid(Number.isSafeInteger(group.total) && group.total>0 && Array.isArray(group.rows) &&
          group.rows.length===Math.min(limit,group.total));
    for(const [rank,row] of group.rows.entries()){
      valid(typeof row.id==='string' && /^\d{10,24}$/.test(row.id));
      valid(row.year===null || (Number.isInteger(row.year) && row.year>=1000 && row.year<=2999));
      valid(Array.isArray(row.topics) && row.topics.every(x=>typeof x==='string' && x.length<=60));
      const record=matches.get(row.id) ?? {...row,ranks:[0,0],decade:row.year?Math.floor(row.year/10)*10+'s':'Undated'};
      valid(!record.ranks[page]);
      record.ranks[page]=rank+1;
      matches.set(row.id,record);
    }
  }
  return [...matches.values()];
}

export function selectRecords(rows, group='all', decade='', topic='') {
  const matching=rows.filter(r=>{
    if(decade && r.decade!==decade)return false;
    if(topic==='other' ? r.topics.length : topic && !r.topics.includes(topic))return false;
    if(group==='both')return r.ranks.every(Boolean);
    if(group==='0' || group==='1')return r.ranks[group]>0;
    if(group==='only0' || group==='only1')return r.ranks[group.slice(-1)]>0 && r.ranks.includes(0);
    return group==='all';
  });
  if(group==='1' || group==='only1')matching.sort((a,b)=>a.ranks[1]-b.ranks[1]);
  return matching;
}
