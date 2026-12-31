import {sht30Circuit,verifySensorGeometry,verifySensorNetlist} from "./sht30.mjs";
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";

const packages={U2:"WIFIM-SMD_ESP32-C3-MINI-1",U3:"SOT-25-5_L2.9-W1.6-P0.95-LS2.8-BL",J2:"USB-C_SMD-TYPE-C-31-M-12_1"};
// Public library measurements in docs/reports/100-controls.json. Dimensions in mil.
const keyPart={ic:"TS-1187A-B-A-B",lcsc:"C318884",pkg:"SW-SMD_4P-L5.1-W5.1-P3.70-LS6.5-TL_H1.5",
  names:["A","B","C","D"],pads:[[-118.11,72.83],[118.11,72.83],[-118.11,-72.83],[118.11,-72.83]],
  size:[39.37,29.528],drill:0};
const header={ic:"KH-2.54PH180-1X4P-L11.5",lcsc:"C2905435",pkg:"HDR-TH_4P-P2.54-V-M",
  names:["1","2","3","4"],pads:[[-150,0],[-50,0],[50,0],[150,0]],size:[66.929,66.929],drill:43.308};
const controls={J1:header,SW1:keyPart,SW2:keyPart,SW3:keyPart};
const controlNets={J1:["3V3","SDA","SCL","GND"],SW1:["GND","GND","BOOT","BOOT"],
  SW2:["GND","GND","EN","EN"],SW3:["GND","GND","UNIT","UNIT"]};

export function verifyControlGeometry(design,g){
  const rows=[];
  for(const p of design.parts){
    const ref=p.id,spec=controls[ref];
    if(!spec)continue;
    const catalog=Boolean(p.lcsc||p.ic);
    if(catalog&&(p.lcsc!==spec.lcsc||p.ic!==spec.ic))throw Error(ref+" 型号或料号不匹配");
    const pins=g.parts.find(part=>part.ref===ref)?.pins??[];
    const pads=g.footprints.find(f=>f.ref===ref)?.pads??[];
    if(pins.length!==4||pads.length!==4)throw Error(ref+" 需要四个引脚和焊盘");
    for(const [i,net] of controlNets[ref].entries()){
      const num=String(i+1),pin=pins.find(x=>String(x.num)===num),pad=pads.find(x=>String(x.num)===num);
      const name=catalog?spec.names[i]:ref==="J1"?net:i<2?"A":"B";
      if(p.pins[num]!==net||pin?.net!==net||pin.name!==name||pad?.net!==net)
        throw Error(ref+"."+num+" 引脚或网络不匹配");
      const [x,y,w,h]=catalog?[...spec.pads[i],...spec.size]:p.footprint.pads[i].slice(1);
      const drill=catalog?spec.drill:0;
      const close=(a,b)=>Math.abs(a-b)<=0.1;
      const hole=pad.hole;
      if(!close(pad.at[0],x)||!close(pad.at[1],y)||!close(pad.width,w)||!close(pad.height,h)||
        pad.layer!==(drill?12:1)||!close(hole?.width??hole??0,drill)||!close(hole?.height??hole??0,drill)||
        (drill&&typeof hole==="object"&&hole.holeType!=="ROUND"))
        throw Error(ref+"."+num+" 焊盘位置、层或孔径与封装不匹配");
    }
    rows.push({ref,code:p.lcsc??null,model:p.ic??null,footprint:catalog?spec.pkg:p.footprint.name,
      missing:catalog?[]:["商城料号","制造商型号","实物封装核对"]});
  }
  return rows;
}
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
  // Opt in on a new design only. The generic header has no holes and cannot be relabelled.
  if(options.catalogControls===true){
    d.parts=d.parts.map(p=>{
      const part=controls[p.id];
      if(!part)return p;
      if(options.locked?.[p.id]&&options.retainedModels?.[p.id]!==part.ic)throw Error("不能替换已锁定器件 "+p.id);
      return {id:p.id,ic:part.ic,lcsc:part.lcsc,pins:p.pins};
    });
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
  const place=c3Sheet(d);
  return {design:d,place};
}

const expected={
  U2:Object.fromEntries(("GND GND 3V3 NC IO2 IO3 NC EN NC NC GND IO0 IO1 GND NC IO10 NC IO4 IO5 IO6 IO7 IO8 IO9 NC NC IO18 IO19 NC NC RXD0 TXD0 NC NC NC NC"+" GND".repeat(18)).split(" ").map((name,i)=>[i+1,name])),
  U3:{1:"VIN",2:"GND",3:"EN",4:"NC",5:"VOUT"},
  J2:{A1B12:"GND",A4B9:"VBUS",B8:"SBU2",A5:"CC1",B7:"DN2",A6:"DP1",A7:"DN1",B6:"DP2",A8:"SBU1",B5:"CC2",B4A9:"VBUS",B1A12:"GND",1:"EH",2:"EH",3:"EH",4:"EH"}
};

export function verifyC3Geometry(design,g){
  verifySensorGeometry(g);
  const bindings=verifyControlGeometry(design,g);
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
  return bindings;
}

export async function buildC3(service,options={}){
  const {design,place}=c3Board(key=>JSON.parse(readFileSync(join(service.skillRoot(),"recipe",key+".json"),"utf8")),options);
  mkdirSync(service.root,{recursive:true});
  const work=mkdtempSync(join(service.root,"c3-board-"));
  const save=(key,data)=>writeFileSync(join(work,key+".json"),JSON.stringify(data,null,2));
  const read=key=>JSON.parse(readFileSync(join(work,key+".json"),"utf8"));
  save("request",design);
  const signal=options.signal??AbortSignal.timeout(360000);
  let controlBindings;
  const candidatePath=await service.buildSchematic(design,design.name,work,work,signal,undefined,g=>{
    save("geometry",g);
    controlBindings=verifyC3Geometry(design,g);
  },place);
  await service.runOfficialScript("eda.js",["netlist","--dir",candidatePath,"--out",join(work,"readback.json")],signal);
  const check=verifySensorNetlist(design,read("readback"),{...packages,
    ...Object.fromEntries(controlBindings.map(p=>[p.ref,p.footprint])),
    ...Object.fromEntries((options.passives??[]).map(p=>[p.ref,p.packageName]))});
  const {schDrc,erc,lint}=read("build-report");
  const verified=check.match&&schDrc?.passed===true&&erc?.errors?.length===0&&lint?.errors===0;
  save("verification",{check,controlBindings,verified,schDrc,erc,layout:lint.findings,productionEligible:false});
  return {work,candidatePath,check,verified};
}

export function c3Sheet(design){
  // Group by function, with shared rail columns and matched USB series resistors.
  const centers={
    J2:[210,840],R9:[420,930],R10:[420,875],R11:[420,815],R12:[420,760],
    U3:[210,590],C5:[420,620],C6:[420,560],
    U1:[210,350],C1:[470,415],R3:[470,295],R4:[470,235],
    U2:[830,760],C2:[1070,935],C3:[1070,880],C4:[1070,825],
    R5:[1070,770],R6:[1070,715],R7:[1070,660],R8:[1070,605],
    J1:[210,30],R1:[420,60],R2:[420,0],
    SW1:[830,365],SW2:[1040,365],SW3:[830,185],R13:[1040,185]
  };
  return Object.fromEntries(design.parts.map(p=>[p.id,[centers[p.id][0],Math.round(centers[p.id][1]/10)*10+130,0]]));
}
