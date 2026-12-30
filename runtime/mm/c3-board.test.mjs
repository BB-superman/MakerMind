import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {c3Board,verifyControlGeometry} from "./c3-board.mjs";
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

const products=JSON.parse(readFileSync(new URL("../../docs/reports/100-controls.json",import.meta.url)));
function controlGeometry(d){
  const g={parts:[],footprints:[]};
  for(const p of d.parts.filter(p=>/^SW\d+$|^J1$/.test(p.id))){
    const source=products.find(x=>x.code===p.lcsc);
    assert.equal(source.model,p.ic);
    assert.equal(p.footprint,undefined);
    assert.equal(p.symbol,undefined);
    g.parts.push({ref:p.id,pins:source.pins.map(([num,name])=>({num,name,net:p.pins[num]}))});
    g.footprints.push({ref:p.id,pads:source.pads.map(([num,x,y,width,height,drill,layer])=>({
      num,net:p.pins[num],at:[x,y],width,height,layer:layer===11?12:layer,
      hole:drill?{width:drill,height:drill,holeType:"ROUND"}:null
    }))});
  }
  return g;
}
test("public header and key selection checks package data and retains both product variants",()=>{
  for(const unitKey of [true,false]){
    const d=c3Board(read,{catalogControls:true,unitKey}).design;
    const rows=verifyControlGeometry(d,controlGeometry(d));
    assert.equal(rows.length,unitKey?4:3);
    for(const row of rows){
      assert.equal(row.footprint,products.find(p=>p.code===row.code).packageName);
      assert.deepEqual(row.missing,[]);
    }
  }
  assert.throws(()=>c3Board(read,{catalogControls:true,locked:{J1:[350,850,0]}}),/锁定器件 J1/);
  assert.equal(parts.J1.lcsc,undefined);
});
test("wrong drill, pad span, swapped bus, split pole and ambiguous model fail before PCB",()=>{
  const d=c3Board(read,{catalogControls:true}).design;
  const g=controlGeometry(d);
  for(const change of [
    x=>x.footprints[0].pads[0].hole=null,
    x=>x.footprints[1].pads[1].at[0]=100,
    x=>x.parts[0].pins[1].net="SCL",
    x=>x.parts[1].pins[0].net="BOOT"
  ]){
    const bad=structuredClone(g);
    change(bad);
    assert.throws(()=>verifyControlGeometry(d,bad),/J1|SW1/);
  }
  d.parts.find(p=>p.id==="SW1").ic="TS-1187A";
  assert.throws(()=>verifyControlGeometry(d,g),/型号/);
});
