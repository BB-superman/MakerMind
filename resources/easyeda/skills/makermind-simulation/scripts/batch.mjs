function casesOf(run){
  const cases=new Map()
  for(const row of run.summary){
    const key=JSON.stringify([row.kind,row.net,row.c,row.refs])
    if(!cases.has(key))cases.set(key,[])
    cases.get(key).push(row)
  }
  return cases
}

export function compareRuns(before,after){
  const a=casesOf(before),b=casesOf(after)
  const changes=[]
  for(const key of new Set([...a.keys(),...b.keys()])){
    if(JSON.stringify(a.get(key))!==JSON.stringify(b.get(key)))changes.push({key,before:a.get(key),after:b.get(key)})
  }
  return {conditionsChanged:JSON.stringify(before.plan)!==JSON.stringify(after.plan),cases:after.summary.length,changes}
}
