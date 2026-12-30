import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {SimulationService,parseRequest} from "./simulation.mjs";
import {compareNative} from "./native-netdiff.mjs";

const hash=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const read=file=>JSON.parse(readFileSync(file,"utf8"));
export function extractBranches(design,native){
  const diff=compareNative(native.sch,native.pcb,native.check);
  if(diff.parts.length||diff.pins.length||!diff.matchedPins)throw Error("原理图与 PCB 网络不一致");
  const parts=Object.values(native.pcb.components);
  return ["EN","SDA","SCL"].map(net=>{
    const connected=parts.filter(p=>Object.values(p.pinInfoMap).some(pin=>pin.net===net));
    const elements=connected.filter(p=>/^[RC]\d+$/.test(p.props.Designator)).map(p=>{
      const ref=p.props.Designator;
      const item=design.parts.find(d=>d.id===ref);
      const pins=Object.values(p.pinInfoMap);
      if(!item?.value||pins.length!==2||pins.some(pin=>item.pins[pin.number]!==pin.net))
        throw Error(ref+" 与设计清单不一致");
      const remote=pins.find(pin=>pin.net!==net)?.net;
      const resistor=ref.startsWith("R");
      if(remote!==(resistor?"3V3":"GND"))throw Error(ref+" 不属于上拉或对地电容");
      const raw=item.value.replace(/[ΩF]$/,"").replace("μ","µ");
      const key=resistor?"r":"c";
      const value=parseRequest({analysis:"rc-lowpass-tran",[key]:raw})[key];
      return {ref,remote,key,value};
    });
    const rs=elements.filter(e=>e.key==="r"),cs=elements.filter(e=>e.key==="c");
    if(!rs.length||(net==="EN"&&!cs.length))throw Error(net+" 缺少上拉或复位电容");
    return {net,elements,r:1/rs.reduce((sum,e)=>sum+1/e.value,0),c:cs.reduce((sum,e)=>sum+e.value,0),
      excluded:connected.map(p=>p.props.Designator).filter(ref=>!elements.some(e=>e.ref===ref))};
  });
}

export async function simulateInterfaces(work,out=work,signal){
  const inputs=["design.json","native-placement.json","C3Climate.eprj3/pcb/PCB1.epcb2"];
  const report={scope:"EN、SDA、SCL 无源等效阶跃，未覆盖整板",inputs:{},cases:[],productionEligible:false};
  mkdirSync(out,{recursive:true});
  try{
    for(const file of inputs)report.inputs[file]=hash(join(work,file));
    const branches=extractBranches(...inputs.slice(0,2).map(file=>read(join(work,file))));
    const service=new SimulationService({directory:join(out,"interface-spice")});
    for(const branch of branches){
      for(const assumedBusPf of branch.net==="EN"?[0]:[50,100,200]){
        signal?.throwIfAborted();
        const r=branch.r,c=branch.c+assumedBusPf*1e-12;
        const result=await service.run({analysis:"rc-lowpass-tran",r,c,vin:3.3,time:2*r*c,measureRise:true});
        const {id,request,measured,handCalculation,comparison,status,netlistSha256,error}=result;
        report.cases.push({...branch,assumedBusPf,id,request,measured,handCalculation,comparison,status,
          engine:result.engine.engineVersion,netlistSha256,error});
        if(!result.verified)throw Error(error?.message||branch.net+" 数值复核未通过");
      }
    }
    report.status="partial";
  }catch(e){
    signal?.throwIfAborted();
    report.status="incomplete";
    report.error=e.message;
  }
  writeFileSync(join(out,"interface-spice.json"),JSON.stringify(report,null,2));
  return report;
}
