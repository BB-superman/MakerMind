import {transformPart,placementBounds} from './placement-transform.mjs'
import {placementGraph} from './placement-graph.mjs'

const union=items=>({
 left:Math.min(...items.map(i=>i.box.left)),right:Math.max(...items.map(i=>i.box.right)),
 top:Math.min(...items.map(i=>i.box.top)),bottom:Math.max(...items.map(i=>i.box.bottom))
})
const width=b=>b.right-b.left,height=b=>b.bottom-b.top
function shift(item,x,y){
 const move=p=>({...p,x:p.x+x,y:p.y+y})
 const b=item.box
 return {part:move(item.part),pads:item.pads.map(move),
  box:{left:b.left+x,right:b.right+x,top:b.top+y,bottom:b.bottom+y}}
}
function* sites(a,b,gap){
 const xs=[a.left-b.left,a.right-b.right,(a.left+a.right-b.left-b.right)/2]
 const ys=[a.top-b.top,a.bottom-b.bottom,(a.top+a.bottom-b.top-b.bottom)/2]
 for(const x of xs)for(const y of [a.top-gap-b.bottom,a.bottom+gap-b.top])yield [x,y]
 for(const y of ys)for(const x of [a.left-gap-b.right,a.right+gap-b.left])yield [x,y]
}
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)
const roleRank=r=>['mcu','processor','controller'].includes(r)?0:r==='ic'?1:
 ['power','regulator','driver'].includes(r)?2:
 ['sensor','display','usb','header','connector','button','switch'].includes(r)?3:4
const contact=(item,pin)=>item.pads.find(p=>String(p.pin)===String(pin))

// All intermediate coordinates are local. The input outline plays no role in
// grouping, placing peripherals, or joining the rigid blocks.
export function moduleFloorplans(board,rules={},options={}){
 const {signal,beam=4,graph=placementGraph(board,rules)}=options
 const groups=new Map(),gap=Math.max(rules.minAssembly??0,rules.minClearance??0)
 const edge=rules.minEdge??0
 const pairs=rules.criticalPairs??[],ports=rules.access??[]
 const rank=p=>roleRank(graph.roles[p.ref])
 const filters=new Set(pairs.filter(p=>p.kind==='filter').map(p=>p.a.ref))
 for(const p of board.parts){
  const name=graph.modules[p.ref]??p.ref
  if(!groups.has(name))groups.set(name,[])
  groups.get(name).push(p)
 }
 if(groups.size<2||groups.size===board.parts.length)return []
 const blocks=[]
 const connections=new Map()
 for(const e of graph.edges){
  for(const [a,b] of [[e.a,e.b],[e.b,e.a]]){
   const key=JSON.stringify([a,b])
   if(!connections.has(key))connections.set(key,[])
   connections.get(key).push(e)
  }
 }
 function linkCost(i,j){
  let cost=0
  for(const e of connections.get(JSON.stringify([i.part.ref,j.part.ref]))??[]){
   const a=i.pads.filter(p=>p.net===e.net),b=j.pads.filter(p=>p.net===e.net)
   if(a.length&&b.length)cost+=e.weight*Math.min(...a.flatMap(p=>b.map(q=>distance(p,q))))
  }
  for(const pair of pairs){
   const [a,b]=pair.a.ref===i.part.ref?[pair.a,pair.b]:[pair.b,pair.a]
   if(a.ref!==i.part.ref||b.ref!==j.part.ref)continue
   const p=contact(i,a.pin),q=contact(j,b.pin)
   if(!p||!q)return Infinity
   const d=distance(p,q)
   cost+=d*(pair.kind==='filter'?100:10)+10000*Math.max(0,d-(pair.maxDistance??Infinity))
  }
  return cost
 }
 for(const [name,parts] of groups){
  signal?.throwIfAborted()
  const items=[]
  parts.sort((a,b)=>rank(a)-rank(b)||Number(filters.has(b.ref))-Number(filters.has(a.ref))||
   b.width*b.height-a.width*a.height)
  for(const p of parts){
   const port=ports.find(a=>a.ref===p.ref)
   let best,min=Infinity
   const angles=port?[port.angle]:p.allowedAngles??(items.length?[0,90,180,270]:[p.angle??0])
   for(const angle of angles){
    if(p.allowedAngles&&!p.allowedAngles.includes(angle))continue
    const pose=transformPart(board,p.ref,0,0,angle)
    const box=placementBounds(pose.part,pose.pads),origin={...pose,box}
    const points=items.length?items.flatMap(j=>[...sites(j.box,box,gap)]):[[0,0]]
    for(const j of items){
     for(const a of origin.pads)for(const b of j.pads){
      if(!a.net||a.net!==b.net||/^(GND|NC)/i.test(a.net))continue
      for(const x of [j.box.left-gap-box.right,j.box.right+gap-box.left])points.push([x,b.y-a.y])
      for(const y of [j.box.top-gap-box.bottom,j.box.bottom+gap-box.top])points.push([b.x-a.x,y])
     }
    }
    for(const [x,y] of points){
     const item=shift(origin,x,y),b=item.box
     if(items.some(({box:a})=>Math.max(a.left-b.right,b.left-a.right,a.top-b.bottom,b.top-a.bottom)<gap-1e-7))continue
     const bounds=union([...items,item])
     let cost=width(bounds)+height(bounds)
     for(const j of items){
      cost+=linkCost(item,j)
      const q=j.part
      if(!filters.has(p.ref)&&graph.roles[p.ref]===graph.roles[q.ref]&&p.width===q.width&&p.height===q.height)
       cost+=Math.min(Math.abs(q.x-x),Math.abs(q.y-y))*3+(q.angle===angle?0:3)
     }
     if(cost<min){min=cost;best=item}
    }
   }
   if(!best)return []
   items.push(best)
  }
  blocks.push({name,items,rank:rank(parts[0]),box:union(items)})
 }
 blocks.sort((a,b)=>a.rank-b.rank||b.items.length-a.items.length)
 let pool=[{items:[],wire:0}]
 for(const block of blocks){
  signal?.throwIfAborted()
  const next=[]
  for(const prev of pool){
   const space=gap+(rules.minWidth??0)
   const points=prev.items.length?[prev.box,...prev.items.map(i=>i.box)].flatMap(b=>[...sites(b,block.box,space)]):[[0,0]]
   const seen=new Set()
   for(const [x,y] of points){
    const key=x.toFixed(6)+'/'+y.toFixed(6)
    if(seen.has(key))continue
    seen.add(key)
    if(prev.items.some(({box:a})=>block.items.some(({box:b})=>
     Math.max(a.left-b.right-x,b.left+x-a.right,a.top-b.bottom-y,b.top+y-a.bottom)<space-1e-7)))continue
    const moved=block.items.map(i=>shift(i,x,y)),items=prev.items.concat(moved)
    const box=union(items)
    let wire=prev.wire
    for(const i of moved)for(const j of prev.items)wire+=linkCost(i,j)
    const cost=wire+width(box)+height(box)+Math.sqrt(width(box)*height(box))
    if(Number.isFinite(cost))next.push({items,box,wire,cost})
   }
  }
  pool=next.sort((a,b)=>a.cost-b.cost).slice(0,beam)
 }
 return pool.map(({items,box,wire})=>{
  const moved=items.map(i=>shift(i,edge-box.left,edge-box.top))
  const lookup=new Map(moved.map(i=>[i.part.ref,{...i,index:0}]))
  const result={...board,width:width(box)+2*edge,height:height(box)+2*edge,
   parts:board.parts.map(p=>lookup.get(p.ref).part),
   pads:board.pads.map(p=>{const i=lookup.get(p.ref);return i.pads[i.index++]})}
  return {board:result,wire,modules:blocks.map(b=>({name:b.name,refs:b.items.map(i=>i.part.ref)}))}
 })
}
