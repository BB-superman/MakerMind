import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {join,dirname} from "node:path";
import {readFileSync,mkdtempSync,writeFileSync} from "node:fs";
import {carrierSpec} from "./carrier-spec.mjs";
import {buildC3} from "./c3-board.mjs";
import {buildC3Placement} from "./c3-build-pcb.mjs";

export function c3Option(text){
  const spec=carrierSpec(text);
  if(spec?.ports.length!==3||/锁定|不要按键|无按键|取消按键|不要按钮|无按钮|不要USB|电池供电|转接板|板载屏|外接传感器/i.test(text))return;
  return {address:spec.ports[1].address,side:spec.key?.side||"right"};
}

export async function routeClimate(service,base,bin,geometry=base){
  const work=mkdtempSync(join(service.root,"c3-route-"));
  const worker=fileURLToPath(new URL("./route-c3-copy.mjs",import.meta.url));
  try{
    await promisify(execFile)(service.nodeExecutable,[worker,base,bin||"",geometry,work],{
      windowsHide:true,timeout:1250000,cwd:work,
      env:{...process.env,MAKERMIND_SKILLS_DIR:dirname(service.skillRoot())}});
  }catch(e){
    if(e.code!==2)throw Error("布线或回读中断，副本保留于 "+work+" · "+String(e.stderr||e.message).slice(-600));
  }
  const r=JSON.parse(readFileSync(join(work,"route-review.json"),"utf8"));
  return {candidatePath:join(work,"C3Climate.eprj3"),evidence:join(work,"route-review.json"),
    failures:r.failures,productionEligible:false,
    summary:`路由器报告 ${r.router.successNetsCount}/${r.router.totalNetsCount} 网，原生 DRC ${r.nativeDrc}，独立检查 ${r.drcErrors} 项错误，焊盘与走线检查 ${Object.values(r.padErrors).reduce((a,b)=>a+b,0)} 项错误。`+
      (r.failures.length?"待复核 "+r.failures.join("、"):"铺铜前检查通过")+"。尚未铺铜，不可生产。"};
}

export async function buildClimate(service,options,bin,stage){
  await stage("schematic");
  const sch=await buildC3(service,options);
  if(!sch.verified)throw Error("原理图未通过，查看 "+sch.work);
  await stage("placement",sch.work);
  const placed=await buildC3Placement(service,sch.work,options);
  await stage("routing",placed.work);
  const result=await routeClimate(service,placed.work,bin);
  const record={...result,options,schematic:sch.work,placement:placed.work};
  writeFileSync(join(dirname(result.evidence),"climate.json"),JSON.stringify(record,null,2));
  return record;
}

export function climateActions({conversations,audit,service,bin,key,build=buildClimate,show}){
  const active=new Set();
  const preview=s=>{
    const run=s.climateRuns?.findLast(r=>r.planId===s.definition?.planId);
    const option=s.kind==="none"&&s.mode==="auto"?c3Option(s.text):undefined;
    const interrupted=run&&!run.finished&&!active.has(s.scope);
    return {option,run:interrupted?{...run,stage:"已中断，可重新生成",finished:true}:run};
  };
  async function handle(op,{scope,planId}){
    const s=conversations.state(scope);
    if(s.kind!=="none"||!s.definition||s.definition.planId!==planId||key(s)!==s.definition.key)
      throw Error("请先保存最新立项");
    const {option,run}=preview(s);
    if(op==="c3-status")return preview(s);
    if(op==="c3-show"){
      if(!run?.candidatePath)throw Error("尚无工程副本");
      show(run.candidatePath);
      return;
    }
    if(op!=="c3-build"||!option||s.running||s.onlineWrite||active.has(scope))
      throw Error("当前会话不可生成组合板");
    const record={id:crypto.randomUUID(),planId,option,stage:"准备生成",finished:false};
    const log=async(type,details={})=>{
      conversations.save(s);
      await audit.append({type:"climate."+type,transactionId:record.id,details:{planId,scope,...details}});
    };
    active.add(scope);
    (s.climateRuns??=[]).push(record);
    try{
      await log("start",{option});
      const result=await build(service,option,bin(),async(stage,source)=>{
        if(s.definition?.planId!==planId||key(s)!==s.definition.key||s.mode!=="auto"||s.kind!=="none")
          throw Error("立项或模式已变化，停止进入下一阶段");
        record.stage={schematic:"生成原理图并回读",placement:"布局与导入网络",routing:"整板布线与重开复核"}[stage];
        if(source)record.source=source;
        await log(stage,{source});
      });
      Object.assign(record,result,{finished:true,stage:result.failures.length?"待复核":"已完成铺铜前检查"});
      await log("review",{evidence:result.evidence,failures:result.failures});
      return record;
    }catch(error){
      Object.assign(record,{finished:true,stage:"生成中断",summary:error.message});
      await log("failed",{reason:error.message});
      throw error;
    }finally{active.delete(scope)}
  }
  return {preview,handle};
}
