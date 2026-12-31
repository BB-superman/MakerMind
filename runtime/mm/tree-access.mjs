// Only tracks from earlier successful legs of this specific attempt may
// supply a tee. Never infer connectivity from a board-wide net label.
function perpendicularTap(tracks,{net,width,end},rules){
 const margin=Math.max(width,rules.minSegmentMm??0)
 let best=null
 for(const t of tracks){
  if(t.net!==net||t.layer!==end.layer||t.width<width)continue
  const dx=t.x2-t.x1,dy=t.y2-t.y1,length=Math.hypot(dx,dy)
  if(length<2*margin)continue
  const along=((end.x-t.x1)*dx+(end.y-t.y1)*dy)/length
  if(along<margin||along>length-margin)continue
  const x=t.x1+dx*along/length,y=t.y1+dy*along/length
  const distance=Math.hypot(end.x-x,end.y-y)
  if(distance<margin||best&&distance>=best.distance)continue
  best={x,y,layer:t.layer,net,distance}
 }
 return best
}

export function routeTreeLeg(findPath,board,rules,request,tracks){
 const {start,end,connected}=request
 if(!connected?.length||!tracks.length)return findPath(board,rules,request)
 const budget=rules.maxExpanded??30000
 const direct=Math.hypot(end.x-start.x,end.y-start.y)
 let spent=0
 const tap=perpendicularTap(tracks,request,rules)
 // Probe only a substantially shorter perpendicular, accepting a straight
 // connection exclusively. The same geometry checks apply as for any leg.
 if(tap&&tap.distance<direct*.85){
  const probe=findPath(board,{...rules,maxExpanded:Math.floor(budget*.1)},
   {...request,start:tap,connected:[]})
  spent+=probe.expanded??0
  if(!probe.reason&&probe.tracks.length===1&&!probe.vias.length){
   const t=probe.tracks[0]
   if(Math.hypot(t.x1-tap.x,t.y1-tap.y)<1e-7&&
    Math.hypot(t.x2-end.x,t.y2-end.y)<1e-7)
    return {...probe,access:'tee'}
  }
 }
 // At high fan-out, the forest of competing A* origins can exhaust the
 // frontier before reaching a remote leaf. Hold back part of the same
 // expansion budget for a single-source search from that leaf.
 const reserve=connected.length>=3&&direct>=12*(rules.gridMm??.25)?Math.floor((budget-spent)*.35):0
 const leg=findPath(board,{...rules,maxExpanded:budget-spent-reserve},request)
 spent+=leg.expanded??0
 if(reserve&&leg.reason==='SEARCH_LIMIT'){
  const back=findPath(board,{...rules,maxExpanded:budget-spent},
   {...request,start:end,end:start,connected:[]})
  spent+=back.expanded??0
  if(!back.reason)return {...back,expanded:spent,access:'reverse'}
 }
 return {...leg,expanded:spent}
}
