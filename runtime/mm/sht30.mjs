import {mkdirSync,readFileSync,mkdtempSync,writeFileSync} from "node:fs";
import {join} from "node:path";

export const sensorPins=["SDA","ADDR","ALERT","SCL","VDD","nRESET","R","VSS","EPAD"];
export function sht30Circuit(recipe,{address=0x44,pullups=true}={}){
  if(![0x44,0x45].includes(address))throw Error("Invalid SHT30 address");
  const part=id=>structuredClone(recipe.parts.find(p=>p.id===id));
  const chip={id:"U1",ic:"SHT30-DIS-B2.5KS",lcsc:"C77361",
    pins:{1:"SDA",2:"ADDR",3:"NC",4:"SCL",5:"3V3",6:"NRST",7:"GND",8:"GND",9:"GND"}};
  const resistor=(id,a,b)=>({...part("R1"),id,value:"4.7k",pins:{1:a,2:b}});
  const parts=[chip,part("C1"),resistor("R3","ADDR",address===0x44?"GND":"3V3"),
    resistor("R4","NRST","3V3"),part("J1")];
  if(pullups)parts.push(part("R1"),part("R2"));
  return {name:"SHT30Sensor",board:{...recipe.board,layers:2},sheet:recipe.sheet,powers:recipe.powers,
    parts,blocks:[{title:"SHT30-DIS",parts:["U1","C1","R3","R4"]},
      {title:"I2C",parts:parts.slice(4).map(p=>p.id)}]};
}

export function verifySensorGeometry(geometry){
  const pins=geometry.parts.find(p=>p.ref==="U1")?.pins??[];
  const pads=geometry.footprints.find(f=>f.ref==="U1")?.pads??[];
  if(pins.length!==9||pads.length!==9)throw Error("Expected nine SHT30 pins and pads including EPAD");
  for(const [index,name] of sensorPins.entries()){
    const n=String(index+1);
    if(!pins.some(p=>String(p.num)===n&&p.name===name)||!pads.some(p=>String(p.num)===n))
      throw Error("SHT30 pin or pad mismatch: "+name);
  }
}

export function verifySensorNetlist(design,readback,packages={}){
  const differences=[];
  let pins=0;
  const parts=new Map(readback.parts.map(p=>[p.ref,p]));
  if(parts.size!==design.parts.length||readback.parts.length!==parts.size)differences.push("part count");
  for(const p of design.parts){
    const actual=parts.get(p.id);
    if(!actual){differences.push(p.id);continue}
    const footprint=packages[p.id]??(p.ic?"DFN-8_L2.5-W2.5-P0.50-BL-EP":p.footprint.name??p.footprint);
    if(actual.footprint!==footprint||(p.ic&&actual.device!==p.ic))differences.push(p.id+" device/footprint");
    if(Object.keys(actual.pins).length!==Object.keys(p.pins).length)differences.push(p.id+" pin count");
    for(const [num,net] of Object.entries(p.pins)){
      if(actual.pins[num]!== (net==="NC"?"":net))differences.push(p.id+"."+num);
      else pins++;
    }
  }
  return {pins,differences,match:!differences.length};
}

export async function buildSensor(service,options={}){
  const recipe=JSON.parse(readFileSync(join(service.skillRoot(),"recipe","i2c-sensor.json"),"utf8"));
  const design=sht30Circuit(recipe,options);
  mkdirSync(service.root,{recursive:true});
  const work=mkdtempSync(join(service.root,"sht30-"));
  const save=(file,obj)=>writeFileSync(join(work,file),JSON.stringify(obj,null,2));
  const read=file=>JSON.parse(readFileSync(join(work,file),"utf8"));
  save("request.json",design);
  const signal=options.signal??AbortSignal.timeout(300000);
  const candidatePath=await service.buildSchematic(design,design.name,work,work,signal,undefined,geometry=>{
    save("sensor-geometry.json",geometry);
    verifySensorGeometry(geometry);
  });
  await service.runOfficialScript("eda.js",["netlist","--dir",candidatePath,"--out",join(work,"readback.json")],signal);
  const check=verifySensorNetlist(design,read("readback.json"));
  const {schDrc,erc,lint}=read("build-report.json");
  const verified=check.match&&schDrc?.passed===true&&erc?.errors?.length===0&&lint?.errors===0;
  save("sensor-check.json",{check,verified,productionEligible:false});
  if(!verified)throw Error("Sensor schematic verification failed: "+work);
  return {work,candidatePath,check};
}
