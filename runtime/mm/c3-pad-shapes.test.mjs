import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { padGeometry, readC3PadShapes, usbClearance } from './c3-pad-shapes.mjs';

test('polygon vertices use native footprint coordinates, not another offset',()=>{
  const p=padGeometry({centerX:5,centerY:6,padOffsetX:1,defaultPad:{
    padType:'POLYGON',path:[4,4,'L',8,4,8,8,4,4]}});
  assert.deepEqual(p.vertices,[[4,4],[8,4],[8,8]]);
  assert.deepEqual(p.center,[6,6]);
});

test('slot rotates independently and uses the distance between capsule axes',()=>{
  const p=padGeometry({centerX:0,centerY:0,padOffsetX:1,relativeAngle:90,
    defaultPad:{padType:'OVAL',width:40,height:70},hole:{holeType:'SLOT',width:40,height:20}});
  assert.ok(Math.abs(p.minRingMil-9)<1e-8);
  assert.equal(p.hole.slot.a[1],-10);
  assert.equal(p.hole.slot.b[1],10);
});

const file=new URL('../../local-data/c3-placed-9io1bL/C3Climate.eprj3/pcb/PCB1.epcb2',import.meta.url);
test('frozen C3 board resolves repeated pad numbers and all J2 gaps',{skip:!existsSync(file)},()=>{
  const board=readC3PadShapes(file);
  assert.equal(board.sha256,'3f994d6d8d22b97938aeb51c112506c6de0ff6a68bb5f0def24f6400604e5b22');
  assert.equal(board.pads.length,145);
  const repeated=board.pads.filter(p=>p.ref==='U2'&&p.pin==='49');
  assert.ok(repeated.length>1);
  assert.equal(new Set(repeated.map(p=>p.id)).size,repeated.length);
  assert.equal(board.pads.filter(p=>p.type==='POLYGON').length,5);
  const ovals=board.pads.filter(p=>p.type==='OVAL');
  assert.equal(ovals.length,4);
  for(const p of ovals) {
    assert.equal(p.layerId,12);
    assert.equal(p.net,'GND');
    assert.equal(p.plated,true);
    assert.equal(p.minRingMil,7.868);
  }
  const gaps=usbClearance(board);
  assert.equal(gaps.length,11);
  assert.deepEqual(gaps.filter(p=>p.assigned).map(p=>[p.pins.join('-'),p.gapMil]),[
    ['A1B12-A4B9',7.875],['A5-B7',7.869],['B7-A6',7.879],['A6-A7',7.869],
    ['A7-B6',7.879],['B5-B4A9',7.8775],['B4A9-B1A12',7.867]]);
  assert.equal(readC3PadShapes(file).sha256,board.sha256);
});
import {readFileSync} from 'node:fs'
import {bindC3Copper} from './c3-pad-shapes.mjs'
const geom=new URL('../../local-data/c3-placed-9io1bL/geometry.json',import.meta.url)
test('real copper fixes U2 direction and keeps unresolved J2/U1 manufacturing constraints',
 {skip:!existsSync(file)||!existsSync(geom)},()=>{
 const original=JSON.parse(readFileSync(geom))
 const source=readC3PadShapes(file)
 const result=bindC3Copper(original,source)
 const gaps=result.nativeCopper.gaps.filter(g=>g.assigned)
 assert.equal(gaps.length,10)
 assert.equal(gaps.filter(g=>g.ref==='U1').length,3)
 const pin=g=>g.footprints.find(f=>f.ref==='U2').pads.find(p=>p.num==='2')
 assert.equal(pin(original).angle,0)
 assert.equal(pin(result).angle,90)
 pin(original).net='WRONG'
 assert.throws(()=>bindC3Copper(original,source),/net mismatch/)
})
