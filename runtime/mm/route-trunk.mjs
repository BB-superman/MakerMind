// Simplify generated legs against the completed route inventory.
// Reattach only inside a terminal or at an existing trunk junction.
const eps=1e-7
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const length=ps=>ps.slice(1).reduce((s,p,i)=>s+distance(ps[i],p),0)
const direction=(a,b)=>Math.round(Math.atan2(b.y-a.y,b.x-a.x)*4/Math.PI)
export function candidates(a,b,r,width){
 const x=b.x-a.x,y=b.y-a.y,dx=Math.abs(x),dy=Math.abs(y)
 if(Math.min(dx,dy)<eps)return [[a,b]]
 const cap=Math.min(dx,dy,r.maxDiagonalMm/Math.SQRT2)
 const short=Math.min(cap,Math.max(2*width,r.minSegmentMm??0))
 const result=[]
 for(const d of new Set([short,cap])){
  const u=Math.sign(x)*d,v=Math.sign(y)*d
  for(const ps of [[a,{x:b.x-u,y:a.y},{x:b.x,y:a.y+v},b],
                   [a,{x:a.x,y:b.y-v},{x:a.x+u,y:b.y},b]])
   result.push(ps.filter((p,i)=>!i||distance(p,ps[i-1])>eps))
 }
 return result
}
export function legal(ps,r,clear,width,layer){
 let prev
 for(let i=1;i<ps.length;i++){
  const a=ps[i-1],b=ps[i],d=distance(a,b),dir=direction(a,b)
  if(d<Math.max(eps,r.minSegmentMm??0)-eps/2)return false
  if(prev!=null&&![1,7].includes(Math.abs(dir-prev)))return false
  if(dir%2&&d>r.maxDiagonalMm+eps)return false
  if(!clear({...a,layer},{...b,layer},width))return false
  prev=dir
 }
 return true
}
export function streamlineLeg(tracks,rules,clear,terminals=[],peers=[]){
 if(tracks.length<3||!(rules.maxDiagonalMm>0)||rules.minEscapeMm>0)return tracks
 const {width,layer}=tracks[0]
 if(tracks.some(t=>t.layer!==layer||t.width!==width||t.locked||t.protected))return tracks
 const points=[{x:tracks[0].x1,y:tracks[0].y1},...tracks.map(t=>({x:t.x2,y:t.y2}))]
 let best=points
 const limit=length(points)*1.15
 const cost=ps=>length(ps)+ps.length*Math.max(width*2,rules.bendCost??.35)+
  ps.slice(1).reduce((s,p,i)=>s+(direction(ps[i],p)%2?distance(ps[i],p)*.48:0)+
   (i>0&&i<ps.length-2&&distance(ps[i],p)<width*1.5?width*5:0),0)
 let score=cost(points)
 function consider(ps){
  if(ps.length>points.length||length(ps)>limit+eps)return
  const c=cost(ps)
  if(c>=score-eps||!legal(ps,rules,clear,width,layer))return
  best=ps
  score=c
 }
 const a=points[0],b=points.at(-1)
 // Extend a neighbouring trunk instead of doubling back out of a pad.
 // Only tap existing same-layer junctions with a continuous incoming axis.
 for(const t of peers){
  if(t.layer!==layer||t.width<width||t.net!==tracks[0].net)continue
  const p={x:t.x1,y:t.y1},q={x:t.x2,y:t.y2}
  for(const [from,tap] of [[p,q],[q,p]]){
   if(distance(a,tap)>Math.min(6*width,length(points)/2))continue
   if(!peers.some(u=>u!==t&&u.layer===layer&&u.net===t.net&&
    (Math.hypot(u.x1-tap.x,u.y1-tap.y)<eps||Math.hypot(u.x2-tap.x,u.y2-tap.y)<eps)))continue
   for(const path of candidates(tap,b,rules,width))
    if(direction(from,tap)===direction(tap,path[1]))consider(path)
  }
 }
 // A short step between two long diagonal runs often indicates that the
 // search hit the diagonal limit. Try a shared axis with two short chamfers.
 for(let i=0;i+5<points.length;i++){
  const [p,q,s,t,u,v]=points.slice(i,i+6)
  const axis=direction(p,q)%2===0&&direction(p,q)===direction(u,v)
  if(!axis||!((direction(q,s)%2)&&(direction(t,u)%2)))continue
  const x=p.x===q.x?'y':'x',y=x==='x'?'y':'x'
  const sign=Math.sign(q[x]-p[x]),rise=Math.sign(v[y]-p[y])
  const k=Math.min(2*width,rules.maxDiagonalMm/Math.SQRT2,Math.abs(v[y]-p[y])/3)
  for(const center of [s[x],t[x],(s[x]+t[x])/2,q[x],u[x]]){
   if((center-p[x])*sign<=k||(v[x]-center)*sign<=k)continue
   consider([...points.slice(0,i+1),
    {[x]:center-k*sign,[y]:p[y]},{[x]:center,[y]:p[y]+k*rise},
    {[x]:center,[y]:v[y]-k*rise},{[x]:center+k*sign,[y]:v[y]},
    ...points.slice(i+5)])
  }
 }
 for(const [p,q] of [[a,b],[b,a]]){
  const pad=terminals.find(t=>t.layer===layer&&distance(t,p)<eps&&!t.drill&&!t.hole)
  if(!pad)continue
  const radius=(Math.min(pad.width,pad.height)-width)/2
  for(const aligned of [{x:p.x,y:q.y},{x:q.x,y:p.y}]){
   if(distance(aligned,p)<=radius+eps&&distance(aligned,q)>eps)
    consider(p===a?[aligned,q]:[q,aligned])
  }
 }
 // Keep both sides of an obstacle when a whole-leg elbow is impossible.
 for(let span=points.length-1;span>=3;span--){
  for(let i=0;i+span<points.length;i++){
   for(const path of candidates(points[i],points[i+span],rules,width))
    consider([...points.slice(0,i),...path,...points.slice(i+span+1)])
  }
  if(best.length<=3)break
 }
 if(best===points)return tracks
 return best.slice(1).map((p,i)=>({...tracks[i],x1:best[i].x,y1:best[i].y,x2:p.x,y2:p.y}))
}
