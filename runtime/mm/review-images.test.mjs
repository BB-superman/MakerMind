import test from 'node:test'
import assert from 'node:assert/strict'
import {crc32,inflateSync} from 'node:zlib'
import {renderReviewImages} from './review-images.mjs'

function read(url){
  assert.match(url,/^data:image\/png;base64,/)
  const png=Buffer.from(url.split(',')[1],'base64')
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  for(let i=8;i<png.length;){
    const end=i+8+png.readUInt32BE(i)
    assert.equal(crc32(png.subarray(i+4,end)),png.readUInt32BE(end))
    i=end+4
  }
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20)
  const rows=inflateSync(png.subarray(41,41+png.readUInt32BE(33)))
  assert.equal(rows.length,h*(1+3*w))
  return (x,y)=>rows.readUIntBE((48+y*64)*(1+3*w)+1+(32+x*64)*3,3)
}
const board={width:16,height:8,parts:[{ref:'U1',layer:1,x:3,y:2,width:1,height:3,angle:90}],
  pads:[{ref:'U1',pin:1,x:2,y:2,width:.5,height:.5,layer:1}],
  holes:[{x:7,y:4,drill:2.2}],vias:[{x:10,y:1,diameter:.8,drill:.3}],
  tracks:[{x1:1,y1:5,x2:4,y2:5,width:.25,layer:1},{points:[[9,6],[12,6]],width:.2,layer:2}]}
test('six PNGs preserve layer selection, part rotation, drills and back mirroring',async()=>{
  const result=await renderReviewImages(board)
  assert.deepEqual(Object.keys(result),['front','back','placement','routing','topCopper','bottomCopper'])
  const [front,back,placement,routing,top,bottom]=Object.values(result).map(read)
  assert.equal(front(2,2),0xf3c34d)
  assert.equal(back(14,2),0x163846)
  assert.equal(placement(4,2),0x317269)
  assert.equal(placement(3,3),0x163846)
  assert.equal(placement(3,5),0x163846)
  assert.equal(routing(3,5),0xe57751)
  assert.equal(routing(10,6),0x59aefe)
  assert.equal(bottom(6,6),0x59aefe)
  assert.equal(top(10,6),0x163846)
  assert.equal(front(7,4),0x060812)
  assert.equal(back(6,1),0x060812)
})
test('unfilled boundaries do not render as copper and holes remain open',async()=>{
  const pour={layer:1,outer:[[1,1],[15,1],[15,7],[1,7]],holes:[[[5,2],[7,2],[7,4],[5,4]]]}
  const empty=await renderReviewImages(board)
  assert.deepEqual(await renderReviewImages({...board,pours:[pour]}),empty)
  const filled=await renderReviewImages({...board,pours:[{...pour,filled:true}]})
  assert.equal(filled.bottomCopper,empty.bottomCopper)
  const top=read(filled.topCopper)
  assert.equal(top(9,3),0xb97438)
  assert.equal(top(6,3),0x163846)
  assert.equal(top(7,4),0x060812)
})
test('missing dimensions cannot produce a placeholder',async()=>{
  await assert.rejects(renderReviewImages({}),/dimensions/)
})
test('slot axes rotate before mirroring and cut through copper, labels and lands',async()=>{
  const fixture={width:16,height:8,
    parts:[{ref:'J1',x:3,y:2,width:3,height:2,angle:45,layer:1}],
    pads:[{x:3,y:2,width:3,height:2,drill:2,drill_h:.5,angle:45,layer:1}],
    holes:[{x:10,y:5,drill:.5,drillHeight:2,angle:90},{x:12,y:3,drill:2.2}],
    outline:{holes:[[[6,4],[7,4],[7,5],[6,5]]]},
    pours:[1,2].map(layer=>({layer,filled:true,outer:[[0,0],[16,0],[16,8],[0,8]]}))}
  for(const [name,url] of Object.entries(await renderReviewImages(fixture))){
    const pixel=read(url),back=name==='back'||name==='bottomCopper'
    const at=(x,y)=>pixel(back?16-x:x,y)
    assert.equal(at(3.5,2.5),0x060812,name)
    assert.equal(at(3.5,1.5),0xf3c34d,name)
    assert.equal(at(10.875,5),0x060812,name)
    assert.equal(at(12,4),0x060812,name)
    assert.equal(at(6.5,4.5),0x0a1220,name)
    assert.equal(at(10,5.5),back?0x366fa4:['placement','routing'].includes(name)?0x163846:0xb97438,name)
  }
})
test('blind drills and their copper do not leak through the opposite face',async()=>{
  const fixture={width:16,height:8,
    pads:[{x:2,y:3,width:2,height:2,drill:.4,layers:[1]}],
    vias:[{x:7,y:3,diameter:1,drill:.3,layers:[2]}]}
  const {topCopper,bottomCopper}=await renderReviewImages(fixture)
  const top=read(topCopper),bottom=read(bottomCopper)
  assert.equal(top(2,3),0x060812)
  assert.equal(top(2.5,3),0xf3c34d)
  assert.equal(bottom(14,3),0x163846)
  assert.equal(bottom(13.5,3),0x163846)
  assert.equal(top(7,3),0x163846)
  assert.equal(top(7.25,3),0x163846)
  assert.equal(bottom(9,3),0x060812)
  assert.equal(bottom(8.75,3),0xe1ad56)
})
test('conflicting or invalid slot axes cannot yield misleading views',async()=>{
  for(const drill_h of [0,1])
    await assert.rejects(renderReviewImages({...board,holes:[{x:3,y:3,drill:1,drillHeight:2,drill_h}]}),/slot/)
})
