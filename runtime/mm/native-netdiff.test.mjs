import test from "node:test";
import assert from "node:assert/strict";
import {compareNative,alignCarrierIds} from "./native-netdiff.mjs";

const component=(Device,channel)=>({components:{a:{props:{Designator:"R1",Device,"Channel ID":channel,
  "Unique ID":"a",Footprint:"0603"},pinInfoMap:{p:{number:"1",net:"SIG"}}}}});
const sch=component("device1","$1I5"),pcb=component("device2","");
const check={state:"failed",violations:[{ruleName:"Import Changes"}]};
const row=(type,body)=>JSON.stringify({type,id:"part"})+"||"+JSON.stringify(body)+"|";
const line=row("LINE",{netName:"SIG",width:10});
const source=[row("DOCHEAD",{docType:"DEVICE",uuid:"device2"}),
  row("COMPONENT",{attrs:{"Unique ID":"a","Channel ID":"",DeviceName:JSON.stringify({uuid:"device2"})}}),
  row("ATTR",{key:"Device",parentId:"part",value:"device2"}),line].join("\n");

test("sync device and channel only, leaving copper unchanged",()=>{
  const d=compareNative(sch,pcb,check);
  assert.equal(d.matchedPins,1);
  assert.deepEqual(d.metadata.map(m=>m.key),["Device","Channel ID"]);
  const result=alignCarrierIds(source,sch,pcb,check);
  assert.ok(result.endsWith(line));
  assert.equal(result.split("device1").length,4);
  assert.ok(result.includes("$1I5"));
});

test("pin and footprint changes cannot be repaired by ID sync",()=>{
  const other=structuredClone(pcb);
  other.components.a.pinInfoMap.p.net="GND";
  assert.throws(()=>alignCarrierIds(source,sch,other,check),/mismatch/);
  other.components.a.pinInfoMap.p.net="SIG";
  other.components.a.props.Footprint="0402";
  assert.throws(()=>alignCarrierIds(source,sch,other,check),/mismatch/);
});
