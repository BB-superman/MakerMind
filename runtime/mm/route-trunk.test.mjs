import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanRoutes} from './route-cleanup.mjs'
import {streamlineLeg} from './route-trunk.mjs'
const rules={layers:2,minClearance:.2,minWidth:.2,maxDiagonalMm:3,planes:{},highSpeed:[],differentialPairs:[]}
function chain(points){
 return points.slice(1).map(([x2,y2],i)=>({x1:points[i][0],y1:points[i][1],x2,y2,width:.2,layer:1,net:'X'}))
}
const pad=(ref,x,y)=>({ref,x,y,width:.8,height:.8,net:'X',pin:1,layer:1,shape:'rect'})
test('slightly offset pad centres can share one trunk only within the pad',()=>{
 const ts=chain([[2,2],[2,4],[2.1,4.1],[2.1,7]])
 const pads=[pad('A',2,2),pad('B',2.1,7)]
 const out=streamlineLeg(ts,rules,()=>true,pads)
 assert.equal(out.length,1)
 assert.equal(out[0].x1,out[0].x2)
 assert.equal(streamlineLeg(ts,rules,()=>false,pads),ts)
 assert.equal(streamlineLeg(ts,{...rules,minEscapeMm:1},()=>true,pads),ts)
})
test('replace split diagonal with axis and two chamfers without exceeding diagonal cap',()=>{
 const ts=chain([[1,2],[5,2],[7,4],[7,4.25],[8,5.25],[12,5.25]])
 const out=streamlineLeg(ts,rules,()=>true)
 assert.notDeepEqual(out,ts)
 assert.ok(out.some(t=>t.x1===t.x2&&Math.abs(t.y2-t.y1)>1))
 for(const t of out)if(t.x1!==t.x2&&t.y1!==t.y2)
  assert.ok(Math.hypot(t.x2-t.x1,t.y2-t.y1)<=3)
})
test('continue the trunk past a short perpendicular branch, keep protected nets intact',()=>{
 const leg=chain([[6,4],[7,5],[7,7],[5,9],[5,9.25],[3.25,11],[2,11]])
 const tracks=[...chain([[5,2],[5,3.6],[5.4,4],[6,4]]),...leg]
 const board={width:15,height:15,tracks,pads:[pad('P1',5,2),pad('P2',6,4),pad('P3',2,11)],vias:[]}
 const run=r=>cleanRoutes(board,r,[{net:'X',tracks:leg}])
 const out=run(rules)
 assert.ok(out.changes.some(c=>c.kind==='trunk'))
 assert.ok(out.board.tracks.some(t=>t.x1===5&&t.x2===5&&t.y1<=3.6&&t.y2>9))
 assert.ok(out.board.tracks.some(t=>t.y1===4&&t.y2===4&&Math.min(t.x1,t.x2)===5))
 assert.deepEqual(run({...rules,protectedNets:['X']}).board,board)
})
test('via revisited by a detour becomes a tee only with a clear corridor',()=>{
 const leg=chain([[3,6],[2,5],[2,4],[5,4],[7,6]])
 const tracks=[...chain([[5,4],[3,6]]),...leg,{...chain([[5,2],[5,4]])[0],layer:2}]
 const board={width:10,height:10,tracks,pads:[pad('A',3,6),pad('B',7,6),{...pad('C',5,2),layer:2}],
 vias:[{net:'X',x:5,y:4,diameter:.6,drill:.3}]}
 const run=()=>cleanRoutes(board,rules,[{net:'X',tracks:leg}]).changes.some(c=>c.removed.tracks.length===5&&c.added.tracks.length===2)
 assert.ok(run())
 board.vias[0].locked=true
 assert.equal(run(),false)
 delete board.vias[0].locked
 board.pads.push({...pad('D',5,6),net:'Y'})
 assert.equal(run(),false)
 board.pads.pop()
 tracks.push(...chain([[4,5],[3,5]]))
 assert.equal(run(),false)
})
