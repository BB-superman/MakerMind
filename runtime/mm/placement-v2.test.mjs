import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {generateCandidates} from "./placement-v2.mjs";

test("cancel before placement does not modify the design",()=>{
  const design={board:{width:2200,height:1800}};
  assert.throws(()=>generateCandidates(design,null,{signal:AbortSignal.abort()}),{name:"AbortError"});
  assert.equal(design.board.width,2200);
});

// Supply a verified working copy. Do not commit library device data.
const src=process.env.MM_C3_SOURCE;
test("four independent C3 placements preserve locks, board limits and source",{skip:!src},()=>{
  const read=name=>JSON.parse(readFileSync(join(src,name+".json")));
  const design=read("design"),geometry=read("geometry");
  const before=JSON.stringify([design,geometry]);
  const locked={J2:[800,180.5,0],U2:[800,900,0]};
  const rows=generateCandidates(design,geometry,{locked});
  assert.deepEqual(rows.map(x=>x.id),["compact","electrical","channel","balanced"]);
  assert.equal(new Set(rows.map(x=>JSON.stringify(Object.entries(x.place).sort()))).size,4);
  for(const r of rows){
    assert.deepEqual([r.board.width,r.board.height],[1600,1350]);
    assert.equal(Object.keys(r.place).length,design.parts.length);
    for(const [ref,pose] of Object.entries(locked))assert.deepEqual(r.place[ref],pose);
    assert.equal(r.productionEligible,false);
  }
  rows[0].place.J2[0]=1;
  assert.equal(locked.J2[0],800);
  assert.equal(rows[1].place.J2[0],800);
  assert.throws(()=>generateCandidates(design,geometry,{locked:{J2:[1800,180.5,0]}}),/conflict/);
  assert.equal(JSON.stringify([design,geometry]),before);
});
