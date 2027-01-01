export function groupBom(parts){
  const seen=new Set(),groups=new Map(),unmatched=[]
  for(const {d,code} of parts){
    if(!d || seen.has(d))throw Error('位号为空或重复 '+d)
    seen.add(d)
    const id=String(code??'').trim().toUpperCase()
    if(!/^C\d+$/.test(id)){
      unmatched.push(d)
      continue
    }
    if(!groups.has(id))groups.set(id,[])
    groups.get(id).push(d)
  }
  return {refs:Object.fromEntries(groups),rows:Array.from(groups,([id,refs])=>id+':'+refs.length),unmatched}
}
