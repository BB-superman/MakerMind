// Common fixed-placement test. Never loads witness.json or saved routes as solutions.
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {routeTree} from '../runtime/mm/route-tree.mjs'
import {routePolicy} from '../runtime/mm/route-policy.mjs'
import {findPath} from '../runtime/mm/path-search.mjs'

const cwd=resolve(process.argv[2])
const rev=execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim()
assert.equal(rev,'568b54373ee99efe3813911213ef2f5a879b81ef')
const go=process.argv[3]?resolve(process.argv[3]):'go'
const mm=n=>n*.0254, mil=n=>Math.round(n/.0254*1e6)/1e6
const point=(x,y)=>[mil(x),mil(y)]
const cases=[]
function run(name,variant,modify){
  const read=key=>JSON.parse(readFileSync(join(cwd,'pkg/pcbsolve/testdata',name,key+'.json')))
  const b=read('board'),req=read('request')
  modify?.(b,req)
  const {routing:r}=req
  function localRoute(autoCorridor,strict=false){
    const pads=b.components.flatMap(c=>c.pads.map(p=>({ref:c.ref,pin:p.padNumber,net:p.net,shape:p.shape,
      width:mm(p.width),height:mm(p.height),x:mm(p.center[0]),y:mm(p.center[1]),layer:p.layer,angle:0})))
    const board={width:mm(b.outline.bbox.maxX),height:mm(b.outline.bbox.maxY),pads,vias:[],
      tracks:(b.tracks??[]).map(({net,layer,width,points:[[x,y],[a,d]]})=>({net,layer,width:mm(width),x1:mm(x),y1:mm(y),x2:mm(a),y2:mm(d)}))}
    const rb=b.rules
    assert.equal(rb.clearance,rb.trackTrack)
    const rules={layers:2,autoCorridor,maxDetourMm:strict?mm(r.maxDetour):undefined,minWidth:mm(rb.trackWidthMinimum),minClearance:mm(rb.clearance),minEdgeMm:mm(rb.copperToEdge),
      viaDrill:mm(rb.viaDrill),viaDiameter:mm(rb.viaDiameter),gridMm:mm(r.step),maxDiagonalMm:Infinity,
      maxVias:r.demands[0].maxVias,maxExpanded:r.maxStates}
    const policy=routePolicy(board,rules)
    assert.deepEqual(policy.jobs.map(j=>j.net).sort(),r.demands.map(d=>d.net).sort())
    let available=Math.min(req.maxStates,r.maxStates)
    const result=routeTree(board,policy,(b,opts,args)=>{
      const d=r.demands.find(d=>d.net===args.net)
      assert.equal(args.width,mm(d.width))
      const leg=findPath(b,{...opts,maxExpanded:available,highSpeed:[{net:d.net,allowedLayers:d.layers,maxVias:d.maxVias}]},args)
      available-=leg.expanded??0
      return leg
    })
    assert.ok(available>=0)
    const local=[]
    for(const d of r.demands){
      const tracks=result.board.tracks.filter(t=>t.net===d.net)
      if(!tracks.length)continue
      const from=pads.find(p=>p.ref+'.'+p.pin===d.from)
      if(Math.hypot(tracks[0].x1-from.x,tracks[0].y1-from.y)>1e-6){
        tracks.reverse()
        for(const t of tracks) [t.x1,t.y1,t.x2,t.y2]=[t.x2,t.y2,t.x1,t.y1]
      }
      const routes=[],vias=[]
      for(const t of tracks){
        const prev=routes.at(-1),at=point(t.x1,t.y1)
        if(prev)assert.deepEqual(prev.points.at(-1),at)
        if(prev?.layer!==t.layer){
          if(prev){
            const via=result.board.vias.find(v=>v.net===d.net&&Math.hypot(v.x-t.x1,v.y-t.y1)<1e-6)
            assert(via)
            vias.push({id:d.id+'v'+vias.length,net:t.net,at,diameter:mil(via.diameter),drill:mil(via.drill),fromLayer:prev.layer,toLayer:t.layer})
          }
          routes.push({id:d.id+'r'+routes.length,net:t.net,width:mil(t.width),layer:t.layer,points:[at]})
        }
        routes.at(-1).points.push(point(t.x2,t.y2))
      }
      assert.equal(vias.length,result.board.vias.filter(v=>v.net===d.net).length)
      local.push({demandId:d.id,routes,vias})
    }
    return {local,expanded:result.expanded}
  }
  const before=localRoute(false),after=localRoute(true,true),automatic=localRoute(true)
  cases.push({id:name+variant,board:b,request:req,...before,adapted:after.local,adaptedExpanded:after.expanded,
    automatic:automatic.local,automaticExpanded:automatic.expanded})
}
run('fixed-route-order','')
run('joint-channel-negative','')
run('two-layer-via','')
for(const y of [10,20,25,30,35,40])run('fixed-route-order','/half-span-'+y,b=>{
  b.semanticHash+='-span'+y
  for(const c of b.components.slice(2)){
    const pos=100+(c.ref==='BT'?y:-y)
    c.anchor[1]=c.pads[0].center[1]=pos
    c.bbox.minY=pos-5;c.bbox.maxY=pos+5
  }
})
for(const x of [65,90,190,235])run('two-layer-via','/wall-'+x,b=>{
  b.semanticHash+='-wall'+x
  for(const p of b.tracks[0].points)p[0]=x
})
const rows=JSON.parse(execFileSync(go,['run',fileURLToPath(new URL('./compare-easyeda-routing.go',import.meta.url))],
  {cwd,input:JSON.stringify(cases),encoding:'utf8',env:{...process.env,GOPROXY:'off',GOTOOLCHAIN:'local'}}))
console.log(JSON.stringify({rev,rows},null,2))
