import test from 'node:test'
import assert from 'node:assert/strict'
import {actionsFor} from './pcb-repair.mjs'
import {reliefOptions,relievePin} from './pin-relief.mjs'
import {scoringReference,evaluateBoard} from './board-evaluation.mjs'
import {routeZoneIssues} from './path-search.mjs'
import {reevaluateRepair} from './route-offline.mjs'

const rules={minClearance:.254,minWidth:.254,layers:2,minDrill:.2,minAnnular:.1,planes:{},
 maxDiagonalMm:3,locks:[],keepouts:[{ref:'H',x:3,y:2,width:5,height:5}]}
const pin={ref:'U9',net:'RESET',pin:2,x:4,y:5.65,width:.25,height:.7,angle:90,layer:1,shape:'rect'}
const power={...pin,pin:1,y:5.15,net:'VDD'}
const job={net:'VDD',width:.508,kind:'power',spec:{}}
const board={width:12,height:10,pads:[pin,power,{...power,ref:'C9',x:6}],vias:[],tracks:[
 {net:'VDD',layer:1,width:.508,x1:6,y1:5.15,x2:5.875,y2:5.025},
 {net:'VDD',layer:1,width:.508,x1:5.875,y1:5.025,x2:4.477,y2:5.025}
]}
test('supply elbow adjustment retains copper width, rejects the standoff and preserves the input',()=>{
 const original=structuredClone(board)
 const edits=[...reliefOptions(board,pin,job,rules)]
 assert.equal(edits.length,1)
 const [edit]=edits
 assert.equal(edit.step,.508/32)
 assert.equal(edit.added[1].x2,board.tracks[1].x2)
 assert.ok(edit.added.every(t=>t.width===job.width))
 assert.deepEqual(routeZoneIssues(edit.board,rules),[])
 assert.deepEqual(board,original)
 assert.deepEqual([...reliefOptions(board,pin,{...job,protectedNet:true},rules)],[])
})
test('do not shift a branched, via-terminated, locked or tapered supply',()=>{
 const [bend,leg]=board.tracks
 const end={x:leg.x2,y:leg.y2}
 for(const change of [
  {vias:[{...end,net:job.net,diameter:.6,drill:.3}]},
  {tracks:[bend,leg,{...leg,x1:end.x,y1:end.y,x2:end.x,y2:4.9}]},
  {tracks:[{...bend,locked:true},leg]},
  {tracks:[bend,{...leg,protected:true}]},
  {tracks:[{...bend,width:.254},leg]}
 ])assert.deepEqual([...reliefOptions({...board,...change},pin,job,rules)],[])
})
test('trapped signal recovers locally while an adjacent locked route remains untouched',()=>{
 const parts=[['U9',4,6],['C9',6,5.15],['R1',8,5.65],['R2',8,7]].map(([ref,x,y])=>
  ({ref,x,y,width:1,height:ref==='U9'?2:1,angle:0,layer:1,footprint:'fixture'}))
 const fixed={net:'AUX',layer:1,width:.254,x1:4,y1:7,x2:8,y2:7,locked:true}
 const b={...board,revision:'test',parts,pours:[],tracks:[...board.tracks,fixed],
  pads:[{...pin,width:.24},...board.pads.slice(1),{...pin,ref:'R1',x:8},{...pin,net:'AUX',pin:3,y:7},
   {...pin,ref:'R2',net:'AUX',x:8,y:7}]}
 const r={...rules,minWidthByNet:{VDD:.508},minEdge:.2,minEdgeMm:.2,minAssembly:.2,
  thermalPairs:[],alignmentGroups:[],access:[],highSpeed:[],differentialPairs:[],supplies:[]}
 const issue={net:pin.net,code:'routeFailed',blockedTerminals:[{...pin,code:'NO_LEGAL_PAD_EXIT'}]}
 const reference=scoringReference(b,r)
 const before=structuredClone(b)
 const result=relievePin(b,reference,issue)
 assert.ok(result)
 assert.deepEqual(result.edit.rerouted,[])
 assert.ok(result.legs.length)
 assert.deepEqual(result.board.tracks.filter(t=>t.net===fixed.net),[fixed])
 assert.deepEqual(b,before)
 const {issues}=evaluateBoard({board:result.board,reference,stage:'prePour'})
 assert.deepEqual(issues.filter(i=>['open','short','copperEvidence','clearance'].includes(i.code)),[])
 for(const net of [pin.net,power.net]){
  assert.equal(relievePin(b,scoringReference(b,{...r,protectedNets:[net]}),issue),null)
 }
 assert.throws(()=>relievePin(b,reference,issue,AbortSignal.abort()),{name:'AbortError'})
})
test('mechanical keepout detects copper edge and through vias on opposite face',()=>{
 const zone={...rules.keepouts[0],layer:1}
 const b={tracks:[1,2].map(layer=>({...board.tracks[1],layer,y1:5,y2:5})),
  vias:[{net:'X',diameter:.6,x:5,y:5}]}
 const issues=routeZoneIssues(b,{...rules,keepouts:[zone]})
 assert.deepEqual(issues.map(i=>i.net),['VDD','X'])
 assert.ok(issues.every(i=>i.actual<i.required&&i.severity==='hard'))
})
test('skip immutable footprint conflicts, attempt relief only for a copper blocker',()=>{
 const blocked={code:'NO_LEGAL_PAD_EXIT',clearance:.254}
 const issue={net:'RESET',code:'routeFailed',blockedTerminals:[blocked],blockers:[{net:'VDD'}]}
 assert.equal(actionsFor(issue)[0],'relievePin')
 assert.deepEqual(actionsFor({...issue,blockedTerminals:[{...blocked,maxPossibleGapMm:.24}]}),[])
 const result=reevaluateRepair({...board,parts:[],pours:[]},rules,[issue])
 assert.ok(result.blocked)
 assert.deepEqual(result.board.tracks,board.tracks)
 assert.equal(result.feedback[0].net,'RESET')
})

test('trapped pull-up slides with the end of a supply rail and respects a locked resistor',async()=>{
 const {slidePullup}=await import('./pin-relief.mjs')
 const {scoringReference:pcbReference}=await import('./board-evaluation.mjs')

 const parts=[['R1',2,5],['R2',6,8],['R3',12,3]].map(([ref,x,y])=>
  ({ref,x,y,width:ref==='R1'?2:1,height:1,angle:0,layer:1,footprint:'fixture'}))
 const pad=(ref,pin,x,y,net,layer=1)=>({ref,pin,x,y,net,layer,shape:'rect',width:.5,height:.5})
 const copper=(layer,x1,y1,x2,y2)=>({layer,x1,y1,x2,y2,net:'VDD',width:.254})
 const b={revision:'test',width:15,height:10,parts,pours:[],
  pads:[pad('R1',1,1.4,5,'KEY'),pad('R1',2,2.6,5,'VDD'),pad('R2',1,6,8,'KEY'),{...pad('R3',1,12,3,'VDD'),throughHole:true,drill:.2,layers:[1,2]}],
  tracks:[copper(1,2.6,5,3.6,5),copper(2,3.6,5,10,5),copper(2,10,5,12,3)],
  vias:[{net:'VDD',x:3.6,y:5,diameter:.6,drill:.3}]}
 const r={...rules,keepouts:[],minEdge:.2,minEdgeMm:.2,minAssembly:.2,thermalPairs:[],alignmentGroups:[],access:[],highSpeed:[],differentialPairs:[],supplies:[]}
 const issue={code:'routeFailed',net:'KEY',blockedTerminals:[{code:'TRAPPED_PAD_ESCAPE',...b.pads[0]}]}
 assert.equal(actionsFor(issue)[0],'slidePullup')
 const before=structuredClone(b)
 const q=slidePullup(b,pcbReference(b,r,{}),issue)
 assert.ok(q)
 assert.ok(q.edit.offset>0)
 assert.equal(q.board.parts[0].x,2+q.edit.offset)
 assert.ok(q.board.tracks.some(t=>t.net==='KEY'))
 assert.deepEqual(b,before)
 assert.equal(slidePullup(b,pcbReference(b,{...r,locks:[parts[0]]},{}),issue),null)
})
