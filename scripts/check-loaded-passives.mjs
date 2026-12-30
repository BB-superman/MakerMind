import {SimulationService} from "../runtime/mm/simulation.mjs";
import {recommendBench} from "../runtime/mm/functional-wish.mjs";
import {resolve} from "node:path";
import {writeFileSync} from "node:fs";
const service=new SimulationService({directory:resolve("local-data/loaded-passives")});
const parts=[{id:"R1",value:"10k"},{id:"R2",value:"10k"},{id:"C1",value:"100nF"}];
const divider="设计一个无主控分压器，把 5V 信号降到 2.5V 供采样";
const filter="设计一个 RC 低通滤波器，滤除传感器信号中的高频噪声";
const loaded=recommendBench("rc-lowpass",parts,filter+"，源内阻 2kΩ，负载电阻 12kΩ").request;
const {r,c,rs,rl}=loaded;
const reports=[];
for (const input of [
  recommendBench("divider",parts,divider).request,
  recommendBench("divider",parts,"分压器输入 5V，ADC 输入阻抗 10kΩ").request,
  recommendBench("rc-lowpass",parts,filter).request,
  loaded,
  {analysis:"rc-lowpass-tran",vin:5,r,c,rs,rl,time:"600us"}
]) {
  const {id,engine,request,netlistSha256,measured,handCalculation,comparison,status,error}=await service.run(input);
  reports.push({id,engine:engine.engineVersion,request,netlistSha256,measured,handCalculation,comparison,status,error});
  console.log(id,status,request,measured,error||"");
  if(status!=="passed")process.exitCode=1;
}
writeFileSync("docs/reports/76-loaded-passives.json",JSON.stringify(reports,null,2)+"\n");
