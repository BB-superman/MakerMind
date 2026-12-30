import test from "node:test";
import assert from "node:assert/strict";
import {localCandidate,improves} from "./placement.mjs";

const design={board:{width:800,height:400},pcb:{place:{R1:[100,100,0],J1:[600,200,0]}}};
const geometry={footprints:Object.entries(design.pcb.place).map(([ref,[x,y]])=>({
  ref,bbox:{x1:-30,x2:30,y1:-20,y2:20},pads:[{boardAt:[x,y],net:"SIG",width:20,height:20}]
}))};

test("moves an unlocked passive without touching the connector or input",()=>{
  const candidate=localCandidate(design,geometry);
  assert.deepEqual(candidate.moved,["R1"]);
  assert.deepEqual(candidate.place.J1,design.pcb.place.J1);
  assert.deepEqual(design.pcb.place.R1,[100,100,0]);
  assert.ok(candidate.after.total<candidate.before.total);
  assert.ok(Math.abs(candidate.place.R1[0]-600)>=140||Math.abs(candidate.place.R1[1]-200)>=120);
  assert.equal(localCandidate(design,geometry,["R1"]),undefined);
});

test("lower score alone cannot authorize more vias, unverified or longer routes",()=>{
  const original={cost:100,status:"scored",vias:0,copper:{status:"checked"},
    metrics:{total_length_mm:10,bends_acute_foldback_count:0,component_passthrough_count:0,via_in_pad_count:0}};
  const better={...original,cost:90};
  assert.ok(improves(original,better));
  assert.ok(!improves(original,{...better,quality:{blockers:["longDiagonal"]}}));
  assert.ok(!improves(original,{...better,vias:2}));
  assert.ok(!improves(original,{...better,copper:{status:"failed"}}));
  assert.ok(!improves(original,{...better,metrics:{...better.metrics,total_length_mm:11}}));
});
