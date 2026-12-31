import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {reviewEngineeringDesign} from './engineering-review.mjs'
import {scoringReference} from './board-evaluation.mjs'
const cfg={name:'gpt_pro',model:'gpt-6.3-astra',key:'test',base:'https://review.invalid'}
function fixture(){
 const parts=[2,9].map((x,i)=>({ref:'R'+i,x,y:4,angle:0,width:1,height:1,layer:1,footprint:'R'}))
 const board={width:12,height:8,revision:'fixture',parts,pads:parts.map(({x,y,ref})=>({x,y,ref,net:'S',pin:1,width:.5,height:.5,layer:1})),
  tracks:[],vias:[],pours:[]}
 const rules={minWidth:.2,minEdge:.2,minAssembly:.2,minClearance:.2,minDrill:.2,minAnnular:.1,
  layers:2,planes:{},locks:[],highSpeed:[],differentialPairs:[],thermalPairs:[],access:[],supplies:[],alignmentGroups:[],
  requirements:{explanation:'PRIVATE_GENERATOR_REASON'}}
 return {board,reference:scoringReference(board,rules),cfg,stage:'placement',schematic:'R0.1 - R1.1',references:['fixture']}
}
test('blind review isolates roles, caches only matching evidence and verifies findings',async t=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'review-'))
 t.after(()=>rm(cacheDir,{recursive:true,force:true}))
 const roles=new Set()
 const send=t.mock.method(globalThis,'fetch',async(url,{body})=>{
  const {messages}=JSON.parse(body)
  roles.add(messages[0].content)
  assert.equal(messages.length,2)
  assert.equal(messages[1].content.length,7)
  assert(!body.includes('PRIVATE_GENERATOR_REASON'))
  const content=JSON.stringify({findings:[{code:'expanded',refs:[],net:null,basis:'test',risk:'test',protect:[],action:'shrink',recheck:'check',status:'verified'}],limitations:[]})
  return Response.json({model:cfg.model,choices:[{message:{content}}]})
 })
 const input={...fixture(),cacheDir}
 const first=await reviewEngineeringDesign(input)
 assert.equal(roles.size,2)
 assert.equal(first.status,'manual')
 assert.equal(first.repairs.length,0)
 const repeat=await reviewEngineeringDesign(input)
 assert(repeat.calls.every(c=>c.cached))
 assert.equal(send.mock.callCount(),2)
 await reviewEngineeringDesign({...input,schematic:'changed'})
 assert.equal(send.mock.callCount(),4)
})
test('complex designs require all five contexts, missing model never falls back',async()=>{
 const input=fixture()
 input.board.parts[0].role='sensor'
 const result=await reviewEngineeringDesign({...input,cfg:null})
 assert.equal(result.required.length,5)
 assert.equal(result.status,'incomplete')
 assert.equal(result.calls.length,0)
})
