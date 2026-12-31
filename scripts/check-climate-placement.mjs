import {readFileSync} from 'node:fs'
import {c3MmInput} from '../runtime/mm/c3-mm-adapter.mjs'
import assert from 'node:assert/strict'
const root=process.argv[2]
assert.ok(root,'Pass a C3Climate native geometry directory')
const read=k=>JSON.parse(readFileSync(root+'/'+k+'.json'))
const args=['design','geometry','placement'].map(read)
import {bindC3Copper,readC3PadShapes} from '../runtime/mm/c3-pad-shapes.mjs'
import {generatePlacements} from '../runtime/mm/placement-search.mjs'
args[1]=bindC3Copper(args[1],readC3PadShapes(root+'/C3Climate.eprj3/pcb/PCB1.epcb2'))
const m=x=>x/.0254
for(const [w,h] of [[32.2,27.7]]){
 const d=structuredClone(args[0]),p=structuredClone(args[2])
 d.board.width=m(w);d.board.height=m(h)
 const x=w-14.84
 p.place.U2=[m(x),m(h)-450,0];p.place.J2=[m(w/2),180.5,0];p.place.J1=[m(1.8),m(h/2-.5),90]
 for(let i=0;i<3;i++)p.place['SW'+(i+1)]=[m(w-3.9),m(h/2+(i-1)*5.75),0]
 p.antennaKeepoutMil=[m(x)-300,m(h)-225,m(x)+300,m(h)]
 p.constraints={compactTrial:true,mountCentersMm:[[2.9,2.9],[w-2.9,2.9],[2.9,h-2.9],[w-2.9,h-2.9]]}
 const {board,rules}=c3MmInput(d,args[1],p)

 const layouts=generatePlacements(board,rules,{limit:0})
 const limits={C1:1.58,C2:3.74,C3:3.18,C4:3.18,C5:2.03,C6:2.03}
 assert.equal(layouts.length,4)
 assert.ok(layouts.some(l=>l.feasible&&!l.placement.issues.length),'no clean placement')
 for(const l of layouts){
  assert.ok(l.feasible,l.id)
  assert.equal(l.board.parts.length,27)
  const distances={}
  for(const s of rules.criticalPairs.filter(s=>s.kind==='filter')){
   const [p,q]=[s.a,s.b].map(t=>l.board.pads.find(k=>k.ref===t.ref&&k.pin===t.pin))
   const d=Math.hypot(p.x-q.x,p.y-q.y)
   assert.ok(d<=limits[p.ref],l.id+' '+p.ref+' '+d)
   distances[p.ref]=d.toFixed(3)
  }
  assert.equal(Object.keys(distances).length,6)
  console.log(l.id,JSON.stringify(distances),'issues',l.placement.issues.length)
 }
}
