import test from "node:test";
import assert from "node:assert/strict";
import {climateSpec} from "./c3-firmware.mjs";

function snapshot(strap="GND"){
  const components={},placement=[];
  for(const [ref,pins] of Object.entries({U2:{6:"UNIT",19:"SDA",20:"SCL"},U1:{1:"SDA",2:"ADDR",4:"SCL",5:"3V3"},
    R3:{1:"ADDR",2:strap},SW3:{1:"GND",2:"GND",3:"UNIT",4:"UNIT"},J1:{1:"3V3",2:"SDA",3:"SCL",4:"GND"}})){
    const props={Designator:ref,Name:({U2:"ESP32-C3-MINI-1-N4",U1:"SHT30-DIS-B2.5KS"})[ref]};
    const pinInfoMap=Object.entries(pins).map(([number,net])=>({number,net}));
    components[ref]={props,pinInfoMap};
    placement.push({ref,pads:pinInfoMap.map(({number,net})=>({num:number,net}))});
  }
  return {pcb:{components},sch:{components:structuredClone(components)},placement,check:{state:"passed"}};
}

test("select SHT30 address from strap and OLED address separately",()=>{
  assert.deepEqual(climateSpec(snapshot()).ports,[{sda:5,scl:6},{address:68},{address:60}]);
  assert.deepEqual(climateSpec(snapshot("3V3"),61).ports,[{sda:5,scl:6},{address:69},{address:61}]);
  assert.throws(()=>climateSpec(snapshot("SDA")),/地址/);
});
test("refuse mismatched schematic, PCB and actual pad nets",()=>{
  const a=snapshot(),b=snapshot();
  a.sch.components.U2.pinInfoMap[0].net="GND";
  b.placement.find(x=>x.ref==="SW3").pads[2].net="GND";
  assert.throws(()=>climateSpec(a),/网表/);
  assert.throws(()=>climateSpec(b),/SW3/);
});
