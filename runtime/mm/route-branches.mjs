import { packages } from './skill-catalog.mjs'
// Planar routed length in mm. Through vias connect layers at zero planar
// length. This does not estimate delay, via barrel length or bus capacitance.
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {skillsDirectory} from './skills.mjs'
const load=name=>import(pathToFileURL(join(skillsDirectory(),packages.geometry,'scripts',name+'.mjs')))
const [{padContact},{edgeGap}]=await Promise.all([load('measure-routing'),load('copper-review')])
const eps=1e-7
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const xy=p=>[p.x,p.y]
const pin=p=>p.id||p.ref+'.'+p.pin

// Split unsplit tees at endpoints, pad centres and through vias. Ambiguous
// crossings and copper-only shortcuts must not silently shorten a branch.
function buildTree(board,net,pads){
 const lines=board.tracks.filter(t=>t.net===net).map(t=>({
  a:[t.x1,t.y1],b:[t.x2,t.y2],layer:t.layer,width:t.width
 }))
 const vias=(board.vias??[]).filter(v=>v.net===net)
 const graph=new Map(pads.map(p=>[p,new Map()]))
 const vertices=[]
 const points=lines.flatMap(l=>[l.a,l.b]).concat(pads.map(xy),vias.map(xy))
 const on=(line,p)=>edgeGap({...line,width:0},{a:p,b:p,width:0})<=eps
 for(const line of lines){
  const {a,b,layer,width}=line
  if(![...a,...b,width,layer].every(Number.isFinite)||width<=0||distance(a,b)<=eps)return null
  const cuts=points.filter(p=>on(line,p)).sort((p,q)=>distance(a,p)-distance(a,q))
  const nodes=[]
  for(const point of cuts){
   const last=nodes.at(-1)
   if(last&&distance(last.point,point)<=eps)continue
   const terminals=pads.filter(p=>padContact(p,{a:point,b:point,layer,width}))
   const barrel=vias.filter(v=>distance(xy(v),point)<=eps)
   if(terminals.length+barrel.length>1)return null
   let node=terminals[0]??barrel[0]
   if(!node){
    node=vertices.find(v=>v.layer===layer&&distance(v.point,point)<=eps)
    if(!node){node={layer,point};vertices.push(node)}
   }
   if(!graph.has(node))graph.set(node,new Map())
   if(last&&node!==last.node){
    const length=distance(last.point,point)
    if(graph.get(node).has(last.node))return null
    graph.get(node).set(last.node,length)
    graph.get(last.node).set(node,length)
   }
   nodes.push({node,point})
  }
  line.nodes=nodes
 }
 for(const [i,l] of lines.entries())for(const m of lines.slice(i+1)){
  if(l.layer===m.layer&&edgeGap(l,m)<=eps&&!l.nodes.some(u=>m.nodes.some(v=>u.node===v.node)))return null
 }
 if(vias.some(v=>!graph.has(v)))return null
 let edges=0
 for(const [node,adj] of graph){
  if(adj.size<(pads.includes(node)?1:2))return null
  edges+=adj.size
 }
 if(edges!==2*(graph.size-1))return null
 return graph
}

function distances(graph,start){
 const result=new Map([[start,0]])
 for(const [node,d] of result)for(const [next,w] of graph.get(node))
  if(!result.has(next))result.set(next,d+w)
 return result
}

// netRules[net].trunkPads is the pair of pad IDs defining the bus. Without
// that declaration, bound the result over all terminal pairs, never assume
// that the geometrically longest route is the intended trunk.
export function measureBranches(board,{net,pads,spec={}}){
 const {maxBranchMm:required,trunkPads}=spec
 const report={net,required,actual:null,status:'unknown',metric:'planarMm'}
 const unknown=reason=>({...report,reason})
 if(pads.length<3||new Set(pads.map(pin)).size!==pads.length)return unknown('terminalIdentity')
 const graph=buildTree(board,net,pads)
 if(!graph)return unknown('unresolvedTree')
 const endpoints=trunkPads==null?pads:Array.isArray(trunkPads)?trunkPads.map(id=>pads.find(p=>pin(p)===id)):[]
 if(trunkPads!=null&&(endpoints.length!==2||!endpoints.every(Boolean)||endpoints[0]===endpoints[1]))
  return unknown('invalidTrunk')
 const paths=endpoints.map(p=>distances(graph,p))
 if(paths.some(path=>path.size!==graph.size))return unknown('disconnected')
 let min=Infinity,max=-Infinity
 for(let i=0;i<paths.length;i++)for(let j=i+1;j<paths.length;j++){
  const a=paths[i],b=paths[j],ab=a.get(endpoints[j])
  // Distance from pin p to the unique path a--b in a weighted tree.
  let longest=0,terminal=null
  for(const p of pads){
   const d=(a.get(p)+b.get(p)-ab)/2
   if(d>longest){longest=d;terminal=p}
  }
  min=Math.min(min,longest)
  if(longest>max){
   max=longest
   report.worstCase={trunk:[pin(endpoints[i]),pin(endpoints[j])],
    terminal:terminal?pin(terminal):null,at:terminal?{x:terminal.x,y:terminal.y}:null}
  }
 }
 report.minMm=min
 report.maxMm=max
 if(max-min<=eps)report.actual=max
 if(!Number.isFinite(required)||required<0)return unknown('missingLimit')
 if(min>required+eps)return {...report,status:'fail'}
 if(max<=required+eps)return {...report,status:'pass'}
 return unknown('ambiguousTrunk')
}
