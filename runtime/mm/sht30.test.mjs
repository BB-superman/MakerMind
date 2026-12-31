import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {sht30Circuit,verifySensorGeometry,verifySensorNetlist,sensorPins} from "./sht30.mjs";
import {canonicalSchematic} from "./wish.mjs";

const recipe=JSON.parse(readFileSync(new URL("../../resources/easyeda/skills/easyeda-eprj3-skill/recipe/i2c-sensor.json",import.meta.url)));

test("SHT30 address, reset, supply and pull-up options",()=>{
  for(const address of [0x44,0x45]){
    const design=sht30Circuit(recipe,{address,pullups:address===0x44});
    const parts=Object.fromEntries(design.parts.map(p=>[p.id,p]));
    assert.equal(parts.U1.lcsc,"C77361");
    assert.equal(parts.U1.pins[9],"GND");
    assert.equal(parts.U1.pins[3],"NC");
    assert.equal(parts.C1.value,"100nF");
    assert.deepEqual(parts.R3.pins,{1:"ADDR",2:address===0x44?"GND":"3V3"});
    assert.deepEqual(parts.R4.pins,{1:"NRST",2:"3V3"});
    assert.equal(!!parts.R1&&!!parts.R2,address===0x44);
  }
  assert.throws(()=>sht30Circuit(recipe,{address:0x46}));
});

test("native symbol stubs point away from body and missing EPAD fails",()=>{
  const pins=sensorPins.map((name,i)=>({num:i+1,name}));
  const g={parts:[{ref:"U1",pins}],footprints:[{ref:"U1",pads:structuredClone(pins)}]};
  verifySensorGeometry(g);
  g.footprints[0].pads.pop();
  assert.throws(()=>verifySensorGeometry(g));
  Object.assign(pins[0],{rotation:180,sheetAt:[100,670],net:"SDA"});
  const sch=canonicalSchematic({parts:[{id:"U1",ic:"SHT30-DIS-B2.5KS"}]},g);
  // Allow the SDA text to fit above the outward wire without a connector.
  assert.deepEqual(sch.wires[0],{net:"SDA",points:[[100,670],[70,670]],label:true});
  assert.deepEqual(sch.ports,[]);
});

test("reject changed addresses and mistakenly wired ALERT on readback",()=>{
  const design=sht30Circuit(recipe);
  const parts=design.parts.map(p=>({ref:p.id,device:p.ic,footprint:p.ic?"DFN-8_L2.5-W2.5-P0.50-BL-EP":p.footprint.name??p.footprint,
    pins:{...p.pins}}));
  parts[0].pins[3]="";
  assert.equal(verifySensorNetlist(design,{parts}).pins,23);
  parts[0].pins[3]="GND";
  parts.find(p=>p.ref==="R3").pins[2]="3V3";
  assert.deepEqual(verifySensorNetlist(design,{parts}).differences,["U1.3","R3.2"]);
});
