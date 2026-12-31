import test from 'node:test'
import assert from 'node:assert/strict'
import {spanningTree} from './terminal-tree.mjs'
const pads=[{id:'A',x:0,y:0,layer:1},{id:'B',x:1,y:0,layer:2},{id:'C',x:0,y:1,layer:1}]
test('equal distance prefers a shared face regardless of input order',()=>{
 for(const input of [pads,pads.toReversed()]){
  const edges=spanningTree(input)
  assert.equal(edges[0].end.id,'C')
  assert.equal(spanningTree(input,true)[0].start.id,'C')
 }
})
test('coincident opposite faces remain distinct terminals for path search',()=>{
 const a=pads[0],b={...a,id:'B',layer:2}
 assert.deepEqual(spanningTree([a,b]),[{start:a,end:b}])
})
test('one distance per pair and known optimal grid length',()=>{
 let reads=0
 const grid=Array.from({length:64},(_,i)=>({id:String(i),get x(){reads++;return i%8},y:i>>3,layer:1}))
 const edges=spanningTree(grid)
 assert.equal(reads,64*63+64)
 assert.equal(edges.length,63)
 assert(edges.every(({start:a,end:b})=>Math.hypot(a.x-b.x,a.y-b.y)===1))
})

