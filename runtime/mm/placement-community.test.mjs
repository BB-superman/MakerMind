import test from 'node:test'
import assert from 'node:assert/strict'
import {shelfPack,arrayReview} from './placement-community.mjs'
import {placementGraph} from './placement-graph.mjs'
import {generatePlacements} from './placement-search.mjs'
import {guardedRefinement} from './placement-pools.mjs'

const rules={layers:2,minWidth:.2,minEdge:.2,minClearance:.2,minAssembly:.25,
  fixedSize:{width:12,height:8}}
function row(xs){
  return {width:12,height:8,
    parts:xs.map((x,i)=>({ref:'R'+i,x,y:4,layer:1,width:1,height:1})),
    pads:xs.map((x,i)=>({ref:'R'+i,pin:1,net:'S',x,y:4,width:.6,height:.6,layer:1}))}
}

test('shelf seeds reject oversized first item, skip holes and reserve row clearance',()=>{
  const items=[{ref:'R1',w:2,h:1},{ref:'U1',w:3,h:3}]
  assert.equal(shelfPack(items,2,.3),null)
  const result=shelfPack(items,5,.3,[{left:0,right:2,top:0,bottom:2}])
  assert.deepEqual(result.sites.get('U1'),{x:3.5,y:1.5})
  assert.deepEqual(result.sites.get('R1'),{x:1,y:3.8})
  assert.equal(result.height,4.3)
})

test('module waves propagate through local series chains but preserve ties',()=>{
  const parts=['U1','R1','R2','R3','R4','R5','U2'].map(ref=>({ref}))
  const pads=parts.slice(1).flatMap((p,i)=>[p,parts[i]].map(q=>({ref:q.ref,net:'N'+i,pin:i})))
  const g=placementGraph({parts,pads})
  assert.equal(g.modules.R2,'U1')
  assert.equal(g.modules.R4,'U2')
  assert.equal(g.modules.R3,'R3')
  assert.deepEqual(placementGraph({parts:parts.reverse(),pads:pads.reverse()}),g)
})

test('visual review differentiates uniform excess pitch, asymmetry and explicit spacing',()=>{
  const b=row([1,4,7,10]),group={axis:'x',refs:b.parts.map(p=>p.ref)}
  const inspect=()=>arrayReview(b,{...rules,alignmentGroups:[group]})
  assert.equal(inspect().rows[0].cv,0)
  assert.equal(inspect().issues.filter(i=>i.code==='excessPitch').length,3)
  group.pitch=3
  assert.equal(inspect().cost,0)
  b.parts[2].x=8.5;b.parts[2].y+=.4
  const issues=inspect().issues
  assert.deepEqual(new Set(issues.map(i=>i.code)),new Set(['rowOffset','pitchVariation','rowAsymmetry']))
  assert.deepEqual(issues.find(i=>i.code==='rowOffset').at,[8.5,4.4])
})

test('automatic uniform array measured and compacted in actual candidate generation',()=>{
  const b=row([1,2,3,4])
  for(const p of b.parts)Object.assign(p,{module:'bank',footprint:'R'})
  const [compact]=generatePlacements(b,rules)
  assert.equal(compact.visual.rows[0].pitch,1.25)
  assert.equal(compact.visual.cost,0)
  assert.equal(new Set(compact.board.parts.map(p=>p.y)).size,1)
})

test('fixed-budget double pool makes actual route probes, then discards probe copper',()=>{
  const b=row([2,10])
  const results=generatePlacements(b,rules)
  const screened=results.find(r=>r.pools.selected==='screened')
  assert.ok(screened)
  assert.equal(screened.board.tracks,undefined)
  assert.deepEqual(screened.pools.baseline.nets,['S'])
  assert.ok(screened.pools.screened.length>0)
  assert.ok(screened.pools.screened.length<=screened.pools.baseline.length)
  assert.ok(results.every(r=>r.attempts<=16))
  assert.deepEqual(generatePlacements(b,rules),results)
})

test('route guard rejects a cheaper geometry with an actual route regression',()=>{
  const b=row([2,10])
  const result=guardedRefinement(b,{...rules,placementSeed:2},{limit:2,protect:()=>true,
    score:q=>-q.pads[1].x,move:(q,ref,x,y,angle)=>{
      if(ref!=='R1')return null
      const next=structuredClone(q)
      Object.assign(next.parts[1],{x,y,angle})
      Object.assign(next.pads[1],{x,y})
      return next
    }})
  assert.equal(result.pools.selected,'baseline')
  assert.equal(result.pools.reason,'route-regression')
  assert.equal(result.board,b)
})
