function measure(board,threshold){
  const nets=new Map()
  function metrics(net){
    if(!nets.has(net))nets.set(net,{length:0,vias:0,diagonals:0})
    return nets.get(net)
  }
  for(const line of board.Line){
    if(!line.net)continue
    const dx=line.endX-line.startX,dy=line.endY-line.startY
    const length=Math.hypot(dx,dy)
    if(!Number.isFinite(length))throw Error('走线坐标异常')
    const row=metrics(line.net)
    row.length+=length
    if(dx && dy && length>=threshold)row.diagonals++
  }
  for(const via of board.Via)if(via.net)metrics(via.net).vias++
  return nets
}

export function routingDelta(before,after,threshold=0){
  const a=measure(before,threshold),b=measure(after,threshold)
  const changes=[]
  for(const net of new Set([...a.keys(),...b.keys()])){
    const from=a.get(net),to=b.get(net)
    if(JSON.stringify(from)!==JSON.stringify(to))changes.push({net,from,to})
  }
  return {nets:b.size,changes}
}
