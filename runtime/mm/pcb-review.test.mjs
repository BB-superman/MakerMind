import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MutationService,semanticChanges} from './mutation.mjs'
import {ReviewService} from './review.mjs'
import {scoringReference} from './board-evaluation.mjs'
import {compareSnapshots,reviewPcb} from './pcb-review.mjs'

function fixture(){
  const board={revision:'review-test',width:12,height:8,
    parts:[2,10].map((x,i)=>({ref:'R'+i,x,y:4,layer:1,width:1,height:1,footprint:'fixture'})),
    pads:[2,10].map((x,i)=>({ref:'R'+i,pin:1,net:'S',x,y:4,width:.6,height:.6,layer:1})),
    tracks:[{net:'S',x1:2,y1:4,x2:10,y2:4,width:.2,layer:1}],vias:[],pours:[]}
  const rules={layers:2,planes:{},minWidth:.2,minEdge:.2,minClearance:.2,minAssembly:.25,
    minDrill:.2,minAnnular:.1,maxDiagonalMm:3,expectedRefs:['R0','R1'],locks:[],
    highSpeed:[],differentialPairs:[],thermalPairs:[],access:[],alignmentGroups:[],supplies:[]}
  const reference=scoringReference(board,rules)
  return {id:'p',uuid:'p',components:board.parts.map(p=>({ref:p.ref,pads:[{number:'1',net:'S'}]})),
    hardwarePcb:{board,units:'mm',reference,stage:'postPour'}}
}
function sandbox(t){
  const directory=mkdtempSync(join(tmpdir(),'mm-review-pcb-'))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  return directory
}
test('ReviewService reports missing mil geometry separately and retains measured failures on reload',async t=>{
  const directory=sandbox(t)
  const service=new ReviewService({directory})
  const pcb=fixture(),graph={project:{uuid:'test'},boards:[{id:'a',pcb}]}
  pcb.hardwarePcb.board.tracks=[]
  const report=service.run(graph)
  assert.equal(report.hardwarePcb[0].status,'failed')
  assert.ok(report.findings.some(f=>f.ruleId==='MM-PCB-HARDWARE'&&f.severity==='error'))
  const loaded=new ReviewService({directory})
  await loaded.init()
  assert.ok(loaded.get().hardwarePcb[0].issues.some(i=>i.code==='open'))
  delete pcb.hardwarePcb
  pcb.outline=[[[0,0],[100,200]]]
  const [limited]=service.run(graph).hardwarePcb
  assert.equal(limited.status,'unknown')
  assert.equal(limited.score,null)
  assert.equal(limited.observed.outlineMm.width,2.54)
  assert.equal(limited.observed.terminalCount,2)
})
test('reject inconsistent pins, unit labels and stale candidate constraints',()=>{
  const a=fixture(),b=fixture()
  b.hardwarePcb.units='mil'
  assert.equal(reviewPcb(b).status,'unknown')
  b.hardwarePcb.units='mm'
  b.components[0].pads[0].net='USB'
  assert.equal(reviewPcb(b).status,'unknown')
  const diff=()=>compareSnapshots({pcbs:[a]},{pcbs:[b]})[0]
  assert.deepEqual(diff().terminals.added,[['R0','1','USB']])
  b.components[0].pads[0].net='S'
  b.hardwarePcb.reference=scoringReference(b.hardwarePcb.board,{...a.hardwarePcb.reference.rules,minWidth:.1})
  assert.equal(diff().status,'unknown')
})
test('candidate comparison remeasures both versions and exposes newly disconnected nets',()=>{
  const a=fixture(),b=fixture()
  b.hardwarePcb.board.tracks=[]
  b.hardwarePcb.score=100
  const [result]=compareSnapshots({pcbs:[a]},{pcbs:[b]})
  assert.equal(result.preferred,'baseline')
  assert.ok(result.delta.added.some(i=>i.net==='S'&&i.code==='open'))
  assert.equal(result.productionEligible,false)
})
test('native pin swaps remain visible when both net-name sets are unchanged',()=>{
  const a={pcbs:[{uuid:'p',components:[{ref:'R1',pins:[['1','X'],['2','Y']]}],nets:['X','Y']}]}
  const b=structuredClone(a)
  b.pcbs[0].components[0].pins.reverse()
  assert.deepEqual(semanticChanges(a,b),[])
  b.pcbs[0].components[0].pins=[['1','Y'],['2','X']]
  assert.equal(semanticChanges(a,b)[0].path,'pcb.p.components.R1.pins')
  assert.equal(compareSnapshots(a,b)[0].status,'changed')
})
test('MutationService.diff persists PCB comparison after synthetic reopened snapshot',async t=>{
  const dir=sandbox(t),sourcePath=join(dir,'sample.eprj3'),root=join(dir,'work')
  mkdirSync(sourcePath)
  writeFileSync(join(sourcePath,'index.eprj3'),'sample')
  const pcb=fixture()
  const component={ref:'R1',primitiveId:'c1',name:'10k',x:1,y:2,rotation:0}
  const current={project:'unit',schematics:[{uuid:'s',name:'page',components:[component]}],pcbs:[pcb]}
  const adapter={inspectProject:async()=>structuredClone(current),readTarget:async()=>({...component}),
    applyOperation:async path=>{
      component.name='20k'
      writeFileSync(join(path,'index.eprj3'),'changed')
    }}
  const service=new MutationService({root,adapter})
  const proposal=await service.propose({sourcePath,operation:{kind:'schematic.setComponentName',ref:'R1',value:'20k'}})
  await service.apply(proposal.id)
  const diff=await new MutationService({root,adapter}).diff(proposal.id)
  assert.ok(diff.matched)
  assert.equal(diff.hardwarePcb[0].status,'compared')
  assert.equal(diff.hardwarePcb[0].preferred,null)
  assert.deepEqual(diff.hardwarePcb[0].delta,{added:[],resolved:[],retained:[]})
})
