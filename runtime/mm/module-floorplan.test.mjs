import test from 'node:test'
import assert from 'node:assert/strict'
import {moduleFloorplans} from './module-floorplan.mjs'
import {generatePlacements} from './placement-search.mjs'

const rules={minEdge:.4,minWidth:.2,minAssembly:.35,minClearance:.2,layers:2}
function sample(){
 const parts=['sensor','regulator','mcu'].flatMap((role,i)=>[
  {ref:'U'+i,role,module:role,width:3,height:3},
  {ref:'C'+i,role:'capacitor',module:role,width:1,height:1}
 ]).map(p=>({...p,x:0,y:0,angle:0,layer:1}))
 const pads=parts.map(({ref})=>({ref,net:'P'+ref[1],pin:'1',x:ref.startsWith('C')?-.3:1.3,y:0,layer:1,width:.3,height:.3}))
 return {parts,pads,width:60,height:50,tracks:[],vias:[],pours:[]}
}
test('local placement and rigid combinations precede dimension limits',()=>{
 const b=sample(),before=structuredClone(b)
 const plans=moduleFloorplans(b,rules)
 assert.ok(plans.length>1)
 assert.deepEqual(plans,moduleFloorplans({...b,width:1,height:1},rules))
 assert.deepEqual(plans[0].modules.map(m=>m.name),['mcu','regulator','sensor'])
 for(const {board} of plans)for(const {refs} of plans[0].modules){
  const vector=b=>refs.map(ref=>b.parts.find(p=>p.ref===ref)).reduce((a,p)=>[p.x-a[0],p.y-a[1]],[0,0])
  assert.ok(vector(board).every((v,k)=>Math.abs(v-vector(plans[0].board)[k])<1e-7))
 }
 const layouts=generatePlacements(b,rules)
 assert.ok(layouts.every(l=>l.feasible&&l.placementVariant==='module-first'))
 assert.deepEqual(b,before)
 assert.ok(generatePlacements(b,{...rules,maxWidth:1}).every(l=>!l.feasible))
})
test('fixed outline and absolute lock remain authoritative',()=>{
 const b=sample()
 const fixedSize={width:25,height:20}
 const layouts=generatePlacements(b,{...rules,fixedSize,locks:[{ref:'U2',x:5,y:5,angle:0,layer:1}]},
  {modulePlan:moduleFloorplans(b,rules)[0],limit:0})
 for(const {board} of layouts){
  assert.equal(board.width,25)
  assert.equal(board.height,20)
  assert.equal(board.parts.find(p=>p.ref==='U2').x,5)
 }
})

function keys(){
 const board=sample()
 for(const ref of ['SW10','SW2','SW1']){
  board.parts.push({ref,role:'button',module:'inputs',width:7.112,height:5.08,angle:0,x:0,y:0,layer:1})
  board.pads.push({ref,pin:'1',net:ref,x:1,y:0,width:.3,height:.3,layer:1})
 }
 return board
}
test('button row preserves numerical order and rounds the mechanical pitch outwards',()=>{
 const b=keys(),before=structuredClone(b)
 const plans=moduleFloorplans(b,{...rules,minAssembly:.635})
 assert.ok(plans.length)
 for(const {board} of plans){
  const row=['SW1','SW2','SW10'].map(ref=>board.parts.find(p=>p.ref===ref))
  for(const [i,p] of row.entries()){
   assert.equal(p.angle,0)
   assert.equal(p.x,row[0].x)
   assert.ok(Math.abs(p.y-row[0].y-i*5.72)<1e-7)
  }
 }
 assert.deepEqual(b,before)
})
test('explicit control order, port angle and pitch override compact row defaults',()=>{
 const b=keys(),refs=['SW2','SW10','SW1']
 const access=refs.map(ref=>({ref,side:'bottom',angle:90}))
 const group={refs,axis:'x',pitch:6.421}
 const opts={...rules,access,alignmentGroups:[group]}
 const [{board}]=moduleFloorplans(b,opts)
 const row=refs.map(ref=>board.parts.find(p=>p.ref===ref))
 for(const [i,p] of row.entries()){
  assert.equal(p.angle,90)
  assert.equal(p.y,row[0].y)
  assert.ok(Math.abs(p.x-row[0].x-i*group.pitch)<1e-7)
  assert.ok(Math.abs(board.pads.find(q=>q.ref===p.ref).y-p.y-1)<1e-7)
 }
 // A protruding pad makes this otherwise valid pitch impossible.
 b.pads.find(q=>q.ref==='SW2').y=-4
 assert.deepEqual(moduleFloorplans(b,opts),[])
})
