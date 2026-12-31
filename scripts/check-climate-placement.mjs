import {readFileSync} from 'node:fs'
import {c3MmInput,c3AntennaConflicts} from '../runtime/mm/c3-mm-adapter.mjs'
import {climateFrames,selectClimateFrame} from '../runtime/mm/c3-frame-search.mjs'
import assert from 'node:assert/strict'
const root=process.argv[2]
assert.ok(root,'Pass a C3Climate native geometry directory')
const read=k=>JSON.parse(readFileSync(root+'/'+k+'.json'))
const args=['design','geometry','placement'].map(read)
import {bindC3Copper,readC3PadShapes} from '../runtime/mm/c3-pad-shapes.mjs'
import {generatePlacements} from '../runtime/mm/placement-search.mjs'
args[1]=bindC3Copper(args[1],readC3PadShapes(root+'/C3Climate.eprj3/pcb/PCB1.epcb2'))
for(const options of [{locked:{U2:[0,0,0]}},
 {constraints:{mountCentersMm:[]}},{constraints:{maxWidth:25}}]){
 assert.deepEqual(climateFrames(args[0],args[1],options),[])
}
const seed={place:Object.fromEntries(args[1].footprints.map(f=>[f.ref,[0,0,0]]))}
const {best,trials}=selectClimateFrame(args[0],args[1],seed)
assert.deepEqual(new Set(trials.map(t=>t.usbSide)),new Set(['top','right','bottom','left']))
assert.deepEqual(new Set(trials.map(t=>t.id)),new Set(['compact','electrical','channel','mechanical','visual','balanced']))
assert.ok(climateFrames(args[0],args[1],{side:'left'}).every(f=>f.buttonSide==='left'))
const fixed=climateFrames(args[0],args[1],{constraints:{fixedSize:{width:40,height:30}}})
assert.ok(fixed.length&&fixed.every(f=>f.w===40&&f.h===30))
assert.ok(best.row.width*best.row.height < args[0].board.width*args[0].board.height*.0254**2)
assert.ok(best.row.services.every(p=>p.pathMm>0&&p.vias===0&&!p.returnVerified))
assert.ok(best.row.services.every(p=>p.returnNet==='GND'))
assert.ok(trials.some(t=>t.serviceEdits?.some(e=>e.oldPath===null&&e.newPath>0&&Math.abs(e.from-e.to)<1e-6)))
console.log(JSON.stringify({selected:best.row,trials:trials.length,feasible:trials.filter(t=>!t.failure).length}))
assert.deepEqual(best.row.issues,[])
{
 const d={...args[0],board:best.board},p=best.placement
 const {board,rules}=c3MmInput(d,args[1],p)
 assert.equal(board.holes.length,4)
 assert.ok(board.holes.every(h=>h.drill===2.2&&h.plated===false))
 assert.deepEqual(c3AntennaConflicts(board,p.antennaKeepoutMil),[])
 const previous=structuredClone(p)
 const [x,y,u,v]=p.antennaKeepoutMil
 previous.place.SW3=[(x+u)/2,(y+v)/2,0]
 assert.ok(c3AntennaConflicts(c3MmInput(d,args[1],previous).board,p.antennaKeepoutMil).some(i=>i.ref==='SW3'))
 const layouts=generatePlacements(board,rules,{limit:0})
 const limits={C1:1.58,C2:3.74,C3:3.18,C4:3.18,C5:2.03,C6:2.03}
 assert.equal(layouts.length,6)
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
