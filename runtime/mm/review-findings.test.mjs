import test from 'node:test'
import assert from 'node:assert/strict'
import {geometryDigest,evaluateBoard,scoringReference} from './board-evaluation.mjs'
import {verifyReviewFinding} from './review-findings.mjs'

const board={revision:'r',width:30,height:20,parts:[{ref:'C1',x:0,y:0},{ref:'U1',x:1,y:0}],
  pads:[{ref:'C1',pin:1,x:0,y:0,net:'V'},{ref:'U1',pin:2,x:3,y:4,net:'V'}]}
const pair={a:{ref:'U1',pin:2},b:{ref:'C1',pin:1},net:'V',maxDistance:4}
const rules={criticalPairs:[pair]}
const finding={refs:['C1','U1'],net:'V',code:'serviceDistance',basis:'观察',risk:'回路',action:'移近',protect:['U1'],recheck:'测距'}
const verify=(f={},ctx={})=>verifyReviewFinding({...finding,...f},{board,rules,...ctx})

function context(board,rules,stage){
  const reference=scoringReference(board,rules)
  const rating=evaluateBoard({id:'review',board,reference,stage})
  return {board,rules,reference,rating}
}
const base={layers:2,minWidth:.2,minEdge:.2,minClearance:.2,minAssembly:.2,minDrill:.2,minAnnular:.1,
  planes:{},highSpeed:[],differentialPairs:[],supplies:[],thermalPairs:[],alignmentGroups:[],access:[],locks:[],keepouts:[]}

test('R2 row review binds all members and rejects stale geometry and foreign rule evidence',()=>{
  const parts=[1,3,8,10].map((x,i)=>({x,y:i===1?4.4:4,ref:'R'+i,angle:0,width:1,height:1,layer:1}))
  const refs=parts.map(p=>p.ref)
  const ctx=context({revision:'r',width:12,height:8,parts,tracks:[],vias:[],pours:[],
    pads:parts.map(({ref,x,y})=>({ref,x,y,layer:1,pin:1,width:.6,height:.6,net:'S'}))},
    {...base,alignmentGroups:[{refs,axis:'x',tolerance:.1}]},'placement')
  const f={net:null,refs:[...refs].reverse(),code:'pitchVariation'}
  for(const code of ['pitchVariation','rowOffset','excessPitch'])
    assert.equal(verify({...f,code},ctx).status,'verified')
  assert.equal(verify({...f,code:'rowAsymmetry'},ctx).status,'contradicted')
  assert.equal(verify({...f,refs:refs.slice(1)},ctx).status,'unverified')
  assert.equal(verify(f,{...ctx,rules:{...ctx.rules,minClearance:.5}}).status,'unverified')
  assert.equal(verify(f,{...ctx,board:{...ctx.board,width:13}}).status,'unverified')
})

test('R2 local return requires the exact signal via, physical copper and complete entry geometry',()=>{
  const rect=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d]]
  const pads=[['IN',1,2,1,'G'],['A',1,5,1,'S'],['B',9,5,2,'S']].map(([ref,x,y,layer,net])=>
    ({ref,x,y,layer,net,pin:1,width:.5,height:.5}))
  const board={revision:'r',width:10,height:10,pads,parts:pads.map(({ref,x,y,layer})=>({ref,x,y,layer,width:1,height:1})),
    tracks:[1,2].map(layer=>({layer,x1:5,y1:5,x2:layer===1?1:9,y2:5,width:.2,net:'S'})),
    vias:[{x:5,y:5,diameter:.6,drill:.25,net:'S'},{x:5,y:6.5,diameter:.8,drill:.3,net:'G'}],
    pours:[1,2].map(layer=>({layer,net:'G',filled:true,outer:rect(.2,.2,9.8,9.8),
      holes:[layer===1?rect(.5,4.5,5.5,5.5):rect(4.5,4.5,9.5,5.5)]}))}
  const rules={...base,planes:{G:{layers:[1,2],anchor:'IN.1',minNeck:.2}},
    referenceLayers:{1:['G',2],2:['G',1]},maxStitchDistance:3}
  const f={net:'S',refs:['via-0'],code:'returnCorridor'}
  assert.equal(verify(f,context(board,rules,'postPour')).status,'contradicted')
  board.pours[1].holes.push(rect(3,4,3.2,6))
  const ctx=context(board,rules,'postPour')
  const result=verify(f,ctx)
  assert.equal(result.status,'verified')
  assert.ok(result.evidence.review.includes('interrupted_entry_strip'))
  for(const change of [{net:'G'},{refs:['via-1']},{refs:[]},{refs:['A']}])
    assert.equal(verify({...f,...change},ctx).status,'unverified')
  assert.equal(verify(f,{...ctx,rating:{...ctx.rating,stage:'prePour'}}).status,'unverified')
  board.pours.pop()
  assert.equal(verify(f,context(board,rules,'postPour')).status,'unverified')
})

test('service finding checks real pads and ignores alleged status',()=>{
  const result=verify({status:'contradicted'})
  assert.equal(result.status,'verified')
  assert.equal(result.evidence.actual,5)
  assert.equal(verify({code:'critical_distance'},{rules:{criticalPairs:[{...pair,maxDistance:5}]}}).status,'contradicted')
})
test('matching issue name cannot prove another pair or another net',()=>{
  const rating={issues:[{code:finding.code,net:'V',ref:'C1',actual:9,required:4}]}
  for(const f of [{refs:['C1','U2']},{net:'GND'},{refs:['C1']},{code:'unknown'}])
    assert.equal(verify(f,{rating}).status,'unverified')
  assert.equal(verify({},{board:{...board,pads:[...board.pads,board.pads[0]]}}).status,'unverified')
})
test('alignment compares the entire assigned row with its fixed tolerance',()=>{
  const ctx={rules:{alignmentGroups:[{refs:finding.refs,axis:'x',tolerance:.1}]}}
  const f={code:'alignment',net:null}
  assert.equal(verify(f,ctx).status,'contradicted')
  assert.equal(verify(f,{...ctx,board:{...board,parts:[board.parts[0],{...board.parts[1],y:.5}]}}).status,'verified')
})
test('frame and track claims need actual numeric evidence',()=>{
  const f={refs:[],net:null,code:'expanded'}
  assert.equal(verify(f).status,'unverified')
  assert.equal(verify(f,{rules:{maxWidth:29,maxHeight:22}}).status,'verified')
  const tracks=[{net:'V',x1:0,x2:0,y1:0,y2:0}]
  assert.equal(verify({refs:[],code:'zeroLength'},{board:{...board,tracks}}).status,'verified')
})
test('open requires complete independent groups for the current geometry and stage',()=>{
  const f={code:'open'}
  const rating={revision:'r',digest:geometryDigest(board),stage:'postPour',
    measurements:{copper:{groups:{V:[['C1.1'],['U1.2']]}}}}
  assert.equal(verify(f,{rating}).status,'verified')
  assert.equal(verify(f,{rating,board:{...board,width:33}}).status,'unverified')
  assert.equal(verify(f,{rating:{...rating,stage:'prePour'},rules:{planes:{V:{}}}}).status,'unverified')
  assert.equal(verify(f,{rating,rules:{planes:{V:{layers:[1,2]}}}}).status,'unverified')
  rating.measurements.copper.groups.V=[['C1.1']]
  assert.equal(verify(f,{rating}).status,'unverified')
  rating.measurements.copper.groups.V=[['C1.1','U1.2']]
  assert.equal(verify(f,{rating}).status,'contradicted')
})
