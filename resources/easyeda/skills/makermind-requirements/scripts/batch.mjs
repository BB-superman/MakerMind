function sections(text){
  const groups=new Map()
  let heading='正文'
  for(const line of text.split(/\r?\n/)){
    const match=/^#{2,6}\s+(.+)/.exec(line)
    if(match)heading=match[1].trim()
    else if(line.trim())groups.set(heading,(groups.get(heading)??'')+line.trim()+'\n')
  }
  return groups
}

export function researchDelta(previous,current){
  const before=sections(previous),after=sections(current)
  const changed=[...new Set([...before.keys(),...after.keys()])].filter(key=>before.get(key)!==after.get(key))
  const sources={}
  for(const [key,body] of after)sources[key]=[...new Set(body.match(/https?:\/\/[^\s)）|>]+/g)??[])]
  return {changed,sources,missing:['市场对比','开源复用'].filter(key=>!after.has(key))}
}
