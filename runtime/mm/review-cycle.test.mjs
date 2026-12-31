import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {reviewCycle} from './review-cycle.mjs'
import {scoringReference} from './board-evaluation.mjs'
async function fixture(t,protect=[]){
 const checkpointDir=await mkdtemp(join(tmpdir(),'r5-cycle-'))
 t.after(()=>rm(checkpointDir,{recursive:true,force:true}))
 const parts=[2,9].map((x,i)=>({ref:'R'+i,x,y:4,angle:0,width:1,height:1,layer:1,footprint:'R'}))
 const track={x1:2,y1:4,x2:9,y2:4,net:'S',width:.25,layer:1}
 const board={width:12,height:8,revision:'fixture',parts,pads:parts.map(({x,y,ref})=>({x,y,ref,net:'S',pin:1,width:.5,height:.5,layer:1})),
  tracks:[track,{...track,x2:2}],vias:[],pours:[]}
 const rules={maxDiagonalMm:3,minWidth:.2,minEdge:.2,minAssembly:.2,minClearance:.2,minDrill:.2,minAnnular:.1,
  layers:2,planes:{},locks:[],highSpeed:[],differentialPairs:[],thermalPairs:[],access:[],supplies:[],alignmentGroups:[]}
 const cfg={name:'gpt_pro',model:'gpt-6.3-astra',key:'test',base:'https://review.invalid'}
 t.mock.method(globalThis,'fetch',async(url,{body})=>{
  const data=JSON.parse(JSON.parse(body).messages[1].content[0].text)
  const findings=data.tracks.length===2?[{refs:[],net:'S',protect,code:'zeroLength',
   basis:'2,4',risk:'redundant',action:'arbitrary text',recheck:'length'}]:[]
  const content=JSON.stringify({findings,limitations:[]})
  return Response.json({model:cfg.model,choices:[{message:{content}}]})
 })
 return {board,cfg,stage:'prePour',reference:scoringReference(board,rules),checkpointDir,
  schematic:'R0.1 - R1.1',references:['fixture']}
}
test('independent reviews converge after one verified correction and save original evidence',async t=>{
 const input=await fixture(t)
 const result=await reviewCycle(input)
 assert.equal(result.status,'reviewed')
 assert.equal(result.productionEligible,false)
 assert.equal(result.history.length,2)
 assert.equal(result.history[0].review.repairs.length,1)
 assert.equal(result.history[1].review.calls.length,2)
 assert.equal(result.board.tracks.length,1)
 assert.equal(input.board.tracks.length,2)
 assert.deepEqual(JSON.parse(await readFile(join(result.dir,'0.json'))).board,input.board)
})
test('protected network blocks a correction and preserves the diagnostic',async t=>{
 const result=await reviewCycle(await fixture(t,['S']))
 assert.equal(result.status,'repair')
 assert.equal(result.history[0].attempts[0].reason,'protected')
 assert.equal(result.board.tracks.length,2)
})
