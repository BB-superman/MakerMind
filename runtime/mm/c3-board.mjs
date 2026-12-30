import {sht30Circuit,verifySensorGeometry,verifySensorNetlist} from "./sht30.mjs";
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";

const packages={U2:"WIFIM-SMD_ESP32-C3-MINI-1",U3:"SOT-25-5_L2.9-W1.6-P0.95-LS2.8-BL",J2:"USB-C_SMD-TYPE-C-31-M-12_1"};
export function c3Board(read,options={}){
  const d=sht30Circuit(read("i2c-sensor"),options);
  d.name="C3Climate";
  d.board={width:2200,height:1700,layers:2};
  d.powers.VBUS="up";
  const r=(id,value,first,second)=>({id,symbol:"RES",footprint:"R0603",value,pins:{1:first,2:second}});
  const c=(id,value,net)=>({id,symbol:"CAP",footprint:"C0603",value,pins:{1:net,2:"GND"}});
  const sw=(id,net)=>({...read("button-debounce").parts.find(p=>p.id==="SW1"),id,pins:{1:"GND",2:"GND",3:net,4:net}});
  const pins=Object.fromEntries(Array.from({length:53},(_,i)=>[i+1,[1,2,11,14].includes(i+1)||i+1>=36?"GND":"NC"]));
  Object.assign(pins,{3:"3V3",5:"STRAP2",6:options.unitKey===false?"NC":"UNIT",8:"EN",19:"SDA",20:"SCL",22:"STRAP8",23:"BOOT",26:"USB_DM",27:"USB_DP"});
  const groups=[
    ["ESP32-C3",[{id:"U2",ic:"ESP32-C3-MINI-1-N4",lcsc:"C2838502",pins},
      c("C2","10uF","3V3"),c("C3","100nF","3V3"),r("R5","10k","EN","3V3"),c("C4","1uF","EN"),
      r("R6","10k","STRAP2","3V3"),r("R7","10k","STRAP8","3V3"),r("R8","10k","BOOT","3V3")]],
    ["USB TYPE C",[{id:"J2",ic:"TYPE-C-31-M-12",lcsc:"C165948",pins:{
      A1B12:"GND",A4B9:"VBUS",B8:"NC",A5:"CC1",B7:"DN",A6:"DP",A7:"DN",B6:"DP",A8:"NC",B5:"CC2",B4A9:"VBUS",B1A12:"GND",
      1:"GND",2:"GND",3:"GND",4:"GND"}},
      r("R9","5.1k","CC1","GND"),r("R10","5.1k","CC2","GND"),r("R11","22","DN","USB_DM"),r("R12","22","DP","USB_DP")]],
    ["POWER",[{id:"U3",ic:"AP2112K-3.3TRG1",lcsc:"C51118",pins:{1:"VBUS",2:"GND",3:"VBUS",4:"NC",5:"3V3"}},
      c("C5","4.7uF","VBUS"),c("C6","10uF","3V3")]],
    ["KEYS",[sw("SW1","BOOT"),sw("SW2","EN"),...(options.unitKey===false?[]:[sw("SW3","UNIT"),r("R13","10k","UNIT","3V3")])]]
  ];
  for(const [title,items] of groups){
    d.parts.push(...items);
    d.blocks.push({title,parts:items.map(p=>p.id)});
  }
  for(const item of options.passives??[]){
    const p=d.parts.find(p=>p.id===item.ref);
    if(!p||!["CAP","RES"].includes(p.symbol)||p.footprint!==item.packageName||
      !item.description.split(/\s+/).includes(p.symbol==="RES"?p.value+"Ω":p.value)||
      !/^C\d+$/.test(item.code)||!item.mpn)throw Error("阻容建议不匹配 "+item.ref);
    p.ic=item.mpn;
    p.lcsc=item.code;
    delete p.symbol;
    delete p.footprint;
  }
  const place={};
  let y=1600;
  for(const block of d.blocks){
    block.parts.forEach((id,i)=>{place[id]=[170+i*200,y,0]});
    y-=block.title==="ESP32-C3"?340:block.title==="I2C"?330:230;
  }
  return {design:d,place};
}

const expected={
  U2:Object.fromEntries(("GND GND 3V3 NC IO2 IO3 NC EN NC NC GND IO0 IO1 GND NC IO10 NC IO4 IO5 IO6 IO7 IO8 IO9 NC NC IO18 IO19 NC NC RXD0 TXD0 NC NC NC NC"+" GND".repeat(18)).split(" ").map((name,i)=>[i+1,name])),
  U3:{1:"VIN",2:"GND",3:"EN",4:"NC",5:"VOUT"},
  J2:{A1B12:"GND",A4B9:"VBUS",B8:"SBU2",A5:"CC1",B7:"DN2",A6:"DP1",A7:"DN1",B6:"DP2",A8:"SBU1",B5:"CC2",B4A9:"VBUS",B1A12:"GND",1:"EH",2:"EH",3:"EH",4:"EH"}
};

export function verifyC3Geometry(design,g){
  verifySensorGeometry(g);
  for(const [ref,names] of Object.entries(expected)){
    const pins=g.parts.find(part=>part.ref===ref)?.pins??[];
    const pads=g.footprints.find(f=>f.ref===ref)?.pads??[];
    const nets=design.parts.find(part=>part.id===ref).pins;
    if(pins.length!==Object.keys(names).length)throw Error(ref+" symbol changed");
    for(const [n,name] of Object.entries(names)){
      if(!pins.some(p=>String(p.num)===n&&p.name===name&&p.net===nets[n])||
         !pads.some(p=>String(p.num)===n))throw Error(ref+"."+n+" expected "+name);
    }
    for(const pad of pads)if(!Object.hasOwn(nets,pad.num)||pad.net!==nets[pad.num])
      throw Error(ref+"."+pad.num+" unexpected pad net");
  }
}

export async function buildC3(service,options={}){
  const {design,place}=c3Board(key=>JSON.parse(readFileSync(join(service.skillRoot(),"recipe",key+".json"),"utf8")),options);
  mkdirSync(service.root,{recursive:true});
  const work=mkdtempSync(join(service.root,"c3-board-"));
  const save=(key,data)=>writeFileSync(join(work,key+".json"),JSON.stringify(data,null,2));
  const read=key=>JSON.parse(readFileSync(join(work,key+".json"),"utf8"));
  save("request",design);
  const signal=options.signal??AbortSignal.timeout(360000);
  const candidatePath=await service.buildSchematic(design,design.name,work,work,signal,undefined,g=>{
    save("geometry",g);
    verifyC3Geometry(design,g);
  },place);
  await service.runOfficialScript("eda.js",["netlist","--dir",candidatePath,"--out",join(work,"readback.json")],signal);
  const check=verifySensorNetlist(design,read("readback"),{...packages,...Object.fromEntries((options.passives??[]).map(p=>[p.ref,p.packageName]))});
  const {schDrc,erc,lint}=read("build-report");
  const verified=check.match&&schDrc?.passed===true&&erc?.errors?.length===0&&lint?.errors===0;
  save("verification",{check,verified,schDrc,erc,layout:lint.findings,productionEligible:false});
  return {work,candidatePath,check,verified};
}
