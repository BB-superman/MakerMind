import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {c3Board} from "./c3-board.mjs";
const read=key=>JSON.parse(readFileSync(new URL("../../resources/easyeda/skills/easyeda-eprj3-skill/recipe/"+key+".json",import.meta.url)));
const {design,place}=c3Board(read);
const parts=Object.fromEntries(design.parts.map(p=>[p.id,p]));

test("all block members have unique placements",()=>{
  const ids=design.blocks.flatMap(b=>b.parts);
  assert.equal(ids.length,27);
  assert.equal(new Set(ids).size,design.parts.length);
  assert.equal(new Set(ids.map(id=>place[id].join(","))).size,ids.length);
});
test("USB-C orientation, CC resistors and native USB lines",()=>{
  const usb=parts.J2.pins;
  assert.equal(usb.A6,usb.B6);
  assert.equal(usb.A7,usb.B7);
  assert.deepEqual(parts.R11.pins,{1:usb.A7,2:parts.U2.pins[26]});
  assert.deepEqual(parts.R12.pins,{1:usb.A6,2:parts.U2.pins[27]});
  for(const [pin,id] of [["A5","R9"],["B5","R10"]]){
    assert.equal(parts[id].value,"5.1k");
    assert.deepEqual(parts[id].pins,{1:usb[pin],2:"GND"});
  }
  assert.notEqual(usb.A5,usb.B5);
  assert.deepEqual(parts.U3.pins,{1:"VBUS",2:"GND",3:"VBUS",4:"NC",5:"3V3"});
});
test("shared sensor and display bus plus strap and unit key connections",()=>{
  const m=parts.U2.pins;
  assert.equal(m[19],parts.U1.pins[1]);
  assert.equal(m[20],parts.U1.pins[4]);
  assert.deepEqual(parts.J1.pins,{1:"3V3",2:m[19],3:m[20],4:"GND"});
  assert.equal(m[6],parts.SW3.pins[3]);
  for(const [pin,id] of [[5,"R6"],[22,"R7"],[23,"R8"],[8,"R5"]])
    assert.deepEqual(parts[id].pins,{1:m[pin],2:"3V3"});
  assert.equal(m[49],"GND");
  assert.equal(c3Board(read,{address:0x45}).design.parts.find(p=>p.id==="R3").pins[2],"3V3");
});

test("catalog binding keeps electrical intent and rejects mismatched package, value or duplicate",()=>{
  const item={ref:"R5",mpn:"0603WAF1002T5E",code:"C25804",packageName:"R0603",description:"10kΩ ±1% 100mW"};
  const build=(...passives)=>c3Board(read,{passives}).design.parts.find(p=>p.id==="R5");
  assert.deepEqual(build(item),{id:"R5",ic:item.mpn,lcsc:item.code,value:"10k",pins:parts.R5.pins});
  for(const changes of [{packageName:"R0402"},{description:"100kΩ"},{code:""}])
    assert.throws(()=>build({...item,...changes}),/R5/);
  assert.throws(()=>build(item,item),/R5/);
});
