import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdtempSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {verifyNativeBoard} from './design-loop.mjs'
import {runPcbLoop,pcbReference,comparePcb} from './pcb-loop.mjs'
import {repairOffline,resumeCheckpoint,problemId,actionsFor,mayAdopt} from './pcb-repair.mjs'
const rules={layers:2,minWidth:.2,minEdge:.2,minClearance:.2,minAssembly:.2,minDrill:.2,minAnnular:.1,
 planes:{},highSpeed:[],differentialPairs:[],supplies:[],thermalPairs:[],alignmentGroups:[],access:[],locks:[],keepouts:[],
 fixedSize:{width:12,height:8}}
function input(){
 const parts=[2,10].map((x,i)=>({x,y:4,ref:'R'+i,angle:0,width:1,height:1,footprint:'r',layer:1,locked:true}))
 return {revision:'synth',width:12,height:8,parts,tracks:[],vias:[],pours:[],
  pads:parts.map(({ref,x,y})=>({ref,x,y,layer:1,pin:1,width:.6,height:.6,net:'S'}))}
}
test('module seed enters the same routing queue without altering the input',()=>{
 const board=input()
 const result=runPcbLoop({board,rules,moduleLayout:{variant:'module-fit',modules:[{refs:['R0','R1']}]}})
 const seed=result.candidates.find(c=>c.id==='moduleSeed')
 assert.equal(seed.algorithms.placementVariant,'module-fit')
 assert.ok(seed.board.tracks.length)
 assert.equal(seed.rating.fingerprint,result.reference.fingerprint)
 assert.equal(board.tracks.length,0)
})
test('same inventory, immutable budget, locked and optimizable poses',()=>{
 const board=input(),fp=()=>pcbReference(board,rules,{}).fingerprint
 const orig=fp()
 board.parts[0].x++;board.pads[0].x++
 assert.notEqual(fp(),orig)
 board.parts[0].locked=false
 const unlocked=fp()
 board.parts[0].x++;board.pads[0].x++
 assert.equal(fp(),unlocked)
 assert.notEqual(pcbReference(board,rules,{limit:1}).fingerprint,unlocked)
 board.pads[0].net='OTHER'
 assert.notEqual(fp(),unlocked)
})
test('four strategies, one reference, remeasured copper, no production flag',()=>{
 const board=input()
 const result=runPcbLoop({board,rules})
 assert.equal(result.candidates.length,4)
 assert.ok(result.winner,JSON.stringify(result.diagnostic?.issues??result.rejected))
 assert.ok(result.winner.board.tracks.length)
 assert.equal(result.winner.productionEligible,false)
 assert.equal(result.comparisons.length,3)
 assert.equal(board.tracks.length,0)
 assert.ok(result.candidates.every(c=>c.rating.fingerprint===result.reference.fingerprint))
 const report=JSON.parse(readFileSync(join(result.dir,'summary.json')))
 assert.equal(report.selected,result.winner.id)
 for(const c of report.candidates){
  assert.ok(c.algorithms.pools.selected)
  assert.ok(c.algorithms.congestion)
  assert.ok(Array.isArray(c.algorithms.visual.rows))
 }
})
test('blocked result cannot win, conflict retains failed frame',()=>{
 const board=input()
 const result=runPcbLoop({board,rules:{...rules,maxWidth:5}})
 assert.equal(result.winner,null)
 assert.equal(result.rejected.length,4)
})
test('array quality reaches scoring and diagnosis without displacing locked parts',()=>{
 const board=input()
 const result=runPcbLoop({board,rules:{...rules,alignmentGroups:[
  {refs:['R0','R1'],axis:'x',tolerance:.1}]},budget:{repairLimit:1}})
 const c=result.winner
 assert.ok(c)
 assert.ok(c.rating.metrics.visual<100)
 assert.ok(c.issues.some(i=>i.code==='excessPitch'&&i.severity==='quality'))
 assert.equal(c.history[0].action,'align')
 assert.deepEqual(c.board.parts.map(p=>p.x),[2,10])
 assert.equal(actionsFor({code:'returnCorridor'})[0],'stitch')
})
test('plane-only terminals require real fill, routing weights are excluded',async()=>{
 const board=input()
 for(const p of board.pads)p.net='GND'
 const result=runPcbLoop({board,rules:{...rules,powerEntryRef:'R0'}})
 assert.ok(result.winner,JSON.stringify(result.diagnostic?.issues))
 assert.ok(result.winner.rating.notApplicable.includes('routing'))
 assert.equal(result.winner.board.tracks.length,0)
 const {evaluateBoard}=await import('./board-evaluation.mjs')
 const empty=evaluateBoard({board,reference:result.reference,stage:'postPour'})
 assert.equal(empty.passed,false)
 assert.ok(empty.issues.some(i=>i.code==='missingFill'))
})
test('failed signals defer plane checks without creating islands or a winning candidate',()=>{
 const board=input()
 board.pads.push(...board.pads.map(p=>({...p,pin:2,y:5,net:'GND'})))
 const result=runPcbLoop({board,rules:{...rules,powerEntryRef:'R0',maxExpanded:80,
  routeKeepouts:[{x:6,y:4,width:2,height:8}]},budget:{repairLimit:0}})
 assert.equal(result.winner,null)
 const d=result.diagnostic
 assert.equal(d.rating.stage,'prePour')
 assert.equal(d.rating.checks.groundConnected,null)
 assert.equal(d.rating.checks.noIslands,null)
 assert.deepEqual(d.deferredPlanes,['GND'])
 assert.ok(d.issues.some(i=>i.code==='open'&&i.net==='S'))
 assert.ok(!d.issues.some(i=>['island','missingFill','returnCorridor'].includes(i.code)||i.net==='GND'))
 assert.equal(d.rating.passed,false)
 const report=JSON.parse(readFileSync(join(result.dir,'summary.json')))
 assert.deepEqual(report.candidates[0].deferredPlanes,['GND'])
})
test('a completed repair must pass both stages and cannot win by cross-stage score',()=>{
 const before={rating:{stage:'prePour',fingerprint:'input',passed:false,score:100}}
 const after={rating:{stage:'postPour',fingerprint:'input',passed:true,checks:{locks:true},score:40},
  prePour:{fingerprint:'input',passed:true}}
 assert.ok(comparePcb(after,before)<0)
 assert.ok(mayAdopt(before,after,{added:[]}))
 assert.ok(!mayAdopt(before,after,{added:[{severity:'hard',code:'short'}]}))
 after.prePour.passed=false
 assert.ok(!mayAdopt(before,after,{added:[]}))
 after.prePour.passed=true
 after.rating.passed=false
 assert.ok(!mayAdopt(before,after,{added:[]}))
})
const open=(net,at)=>({net,at,code:'open',severity:'hard'})
const candidate=(...issues)=>({board:input(),issues,id:'compact',rating:{score:20,passed:false,
 checks:{locks:true},stage:'postPour',fingerprint:'a'}})
const temp=()=>mkdtempSync(join(tmpdir(),'pcb-test-'))
test('readback contract requires prior save, closed session and identical placements',()=>{
 const project=temp()
 mkdirSync(join(project,'pcb'))
 writeFileSync(join(project,'pcb','PCB1.epcb2'),'synthetic')
 const digest=x=>createHash('sha256').update(x).digest('hex')
 const sch={components:{a:{props:{Designator:'R1'},pinInfoMap:{p:{number:1,net:'S'}}}}}
 const placement=[{ref:'R1',at:[1,2,0]}],check={state:'passed',totalCount:0,violations:[]}
 let closed=0
 const cli={openProject:()=>1,invoke:()=>({sch,pcb:sch,placement,check}),closeSession:()=>closed++}
 const read=prior=>verifyNativeBoard(null,project,cli,prior).checks
 const proof={saved:true,closed:true,sha256:digest('synthetic'),placementDigest:digest(JSON.stringify(placement))}
 assert.equal(read().reopened,false)
 assert.equal(read(proof).reopened,true)
 placement[0].at[0]++
 check.totalCount=1
 const changed=read(proof)
 assert.equal(changed.reopened,false)
 assert.equal(changed.drc,false)
 assert.equal(closed,3)
})
test('right angles route to path repair and duplicate open diagnoses share one budget',()=>{
 assert.equal(actionsFor({code:'RIGHT_ANGLE'})[0],'adjustExit')
 assert.equal(problemId(open('X',[1,1])),problemId({code:'routeFailed',net:'X',ref:'U2'}))
})
test('real search failure produces diagnostic and reusable bounded checkpoints',()=>{
 const args={board:input(),rules:{...rules,maxExpanded:80,routeKeepouts:[{x:6,y:4,width:2,height:8}]},
  budget:{repairLimit:4}}
 const result=runPcbLoop(args)
 assert.equal(result.winner,null)
 const {history,feedback}=result.diagnostic
 assert.equal(feedback[0].net,'S')
 assert.equal(history.length,3)
 assert.ok(history.every(row=>!row.accepted))
 const resumed=runPcbLoop({...args,resumePath:join(result.dir,result.diagnostic.id,'latest.json')})
 assert.equal(resumed.winner,null)
 assert.deepEqual(resumed.diagnostic.history.map(h=>h.token),history.map(h=>h.token))
})
test('new critical open vetoes apparent gain, coordinates cannot reset the budget',()=>{
 const initial=candidate(open('A',[1,2]),open('B',[2,3]))
 const r=repairOffline({initial,dir:temp(),limit:12,trial:(best,action,i)=>{
  if(i.net==='A'&&action==='changeOrder')return candidate(open('USB_DP',[3,4]))
  return candidate(open('A',[9,9]))
 }})
 assert.deepEqual(r.history[0].delta.added.map(i=>i.net),['USB_DP'])
 assert.equal(r.history[0].accepted,false)
 assert.equal(r.history.length,3)
 assert.deepEqual(r.issues.map(i=>i.net),['A'])
 assert.equal(new Set(r.history.map(h=>h.action)).size,3)
 assert.equal(problemId(open('A',[1,2])),problemId(open('A',[7,7])))
})
test('cancelled trial leaves checkpoint, resume rejects unrelated design',()=>{
 const dir=temp(),controller=new AbortController(),initial=candidate(open('B',[1,1]))
 assert.throws(()=>repairOffline({dir,initial,signal:controller.signal,trial:()=>{controller.abort()}}),{name:'AbortError'})
 const file=join(dir,'before-0.json')
 assert.throws(()=>resumeCheckpoint(file,'b'))
 const resume=resumeCheckpoint(file,'a')
 const r=repairOffline({initial,dir:temp(),resume,trial:()=>candidate()})
 assert.equal(r.history.length,1)
 assert.ok(r.history[0].accepted)
})
