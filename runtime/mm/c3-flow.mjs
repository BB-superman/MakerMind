import {padSummary} from "./c3-escape-review.mjs";
import {professionalCall} from "./professional-client.mjs";
import {exportClimate} from "./c3-delivery.mjs";
import {auditBoard,recordAudit,repairImage} from "./c3-audit.mjs";
import {boardView,decideBoard} from "./c3-revisions.mjs";
import {createHash} from "node:crypto";
import {join,dirname} from "node:path";
import {existsSync,readdirSync,readFileSync} from "node:fs";
export function routingFailure(work){
  const evidence=join(work,"router.json");
  if(!existsSync(evidence))return;
  const bytes=readFileSync(evidence);
  const report=JSON.parse(bytes.toString("utf8"));
  const r=report.value?.result;
  if(report.engine!=="makermind-shapely"||r?.success!==false)return;
  const reason=r.failedNets?.length?
    r.totalNetsCount+" 个网络中有 "+r.failedNets.length+" 个未布通（"+r.failedNets.join("、")+"）":
    r.reason||"未生成完整走线";
  const refs=[...new Set((report.escapeReview?.conflicts??[])
    .filter(c=>c.status==="no-round-contact"&&r.failedNets?.includes(c.net)).map(c=>c.ref))];
  const hint=refs.length?" 请复核 "+refs.join("、")+" 封装，当前线宽和间距下圆头走线无法接入部分焊盘。":"";
  const summary=padSummary(report.padReview,r.failedNets);
  return Object.assign(Error("独立布线中断，"+reason+"。"+summary+hint+"布局已保留，可重试。报告 "+evidence),
    {evidence,failedNets:r.failedNets,auditEvent:{
      message:(r.failedNets?.length?"独立布线未通网络 "+r.failedNets.join("、"):"独立布线未完成")+"。"+summary,
      details:{checkpointId:createHash("sha256").update(bytes).digest("hex"),total:r.totalNetsCount,
        errorCode:r.failedNets?.length?"ROUTE_OPEN":"ROUTE_FAILED"}
    }});
}

export function checkpoint(work,stage){
  const files=stage==="shell"?["cad-job.json","shell-status.json","enclosure/result.json",
    "enclosure/lower-shell.step","enclosure/lid.step","enclosure/enclosure.step","enclosure/lid.stl","enclosure/lower-shell.stl"]:
    stage==="route"?["route-review.json","route-input.json","native-placement.json"]:
    ["design.json","geometry.json","build-report.json",...(stage==="schematic"?
      ["verification.json","readback.json"]:["placement.json"])];
  if(stage==="shell")for(const name of ["enclosure/keycaps.step","enclosure/keycaps.stl"]){
    if(existsSync(join(work,name)))files.push(name);
  }
  const project="C3Climate.eprj3";
  for(const file of stage==="placement"?["pcb-loop-winner.json","pcb-loop.json"]:stage==="route"?["pcb-loop-ground.json"]:[])
    if(existsSync(join(work,file)))files.push(file);
  for(const name of readdirSync(join(work,project),{recursive:true}).sort()){
    if(/\.(esch2|epcb2|eprj3|ecfg|evar)$/i.test(name)&&!name.startsWith(".tmp"))
      files.push(join(project,name));
  }
  const hash=createHash("sha256");
  for(const name of files){
    const bytes=readFileSync(join(work,name));
    hash.update(JSON.stringify([name,bytes.length])).update(bytes);
  }
  return {work,hash:hash.digest("hex")};
}

export function climateActions({lookup,sliceConfig,openPage,conversations,audit,service,key,show}){
  const active=new Set();
  const preview=s=>{
    const run=s.climateRuns?.findLast(r=>r.planId===s.definition?.planId);
    const history=boardView(s),editable=s.mode==="auto";
    if(!run)return history ? {history,editable} : undefined;
    const candidatePath=run.candidatePath??run.checkpoints?.route?.result?.candidatePath;
    return {history,editable,run:{...run,candidatePath,finished:true,
      stage:run.finished?run.stage:"历史任务已中断"}};
  };
  function current(scope,planId){
    const s=conversations.state(scope);
    if(s.kind!=="none"||!s.definition||s.definition.planId!==planId||key(s)!==s.definition.key)
      throw Error("请先保存最新立项");
    return s;
  }
  async function handle(op,{scope,planId,id,action}){
    const s=current(scope,planId);
    const run=preview(s)?.run;
    if(op==="c3-status")return preview(s);
    const busy=active.has(scope);
    if(op==="c3-version"){
      const version=s.climateHistory?.versions.find(v=>v.id===id);
      if(!version)throw Error("组合板版本不存在");
      if(action==="inspect-step"||action==="slice"){
        const slicing=action==="slice";
        if(busy||slicing&&(s.mode!=="auto"||s.running||s.onlineWrite))throw Error("请在空闲自动模式下切片");
        const root=dirname(version.candidatePath);
        const tool=slicing?"bambu_slice_local":"cad_inspect_step";
        const log=(state,hash)=>audit.append({type:"professional."+tool,transactionId:id,state,
          details:{projectId:version.planId,versionId:id,checkpointId:hash}});
        active.add(scope);
        try{
          const saved=s.climateRuns.find(r=>r.id===id)?.checkpoints?.shell;
          if(!saved||checkpoint(root,"shell").hash!==saved.hash)throw Error("当前结构文件与版本检查点不一致");
          await log("started",saved.hash);
          const result=await professionalCall(root,tool,service.nodeExecutable,slicing?sliceConfig():{});
          version[tool]=result;
          conversations.save(s);
          await log(result.passed===false?"mismatch":"completed",result.sha256);
          if(slicing)show(result.output);
          return {message:slicing?"本地切片完成 · "+result.plates+" 盘，未发送打印任务":
            "装配 STEP · "+result.sizeMm.join(" × ")+" mm · "+result.faces+" 个面 · "+(result.passed?"外形尺寸匹配":"尺寸不符")};
        }catch(error){await log("failed");throw error}
        finally{active.delete(scope)}
      }
      const exporting=action==="export"||action==="export-priced";
      if(exporting||action==="page"||action==="archive"){
        if(exporting){
          if(s.mode!=="auto"||busy||s.running||s.onlineWrite)throw Error("请在空闲自动模式下导出开发包");
          const record=s.climateRuns.find(r=>r.id===id);
          if(!record)throw Error("缺少版本构建记录");
          active.add(scope);
          try{
            const delivery=await exportClimate(version,record,undefined,action==="export-priced",lookup);
            version.delivery=delivery;
            conversations.save(s);
            await audit.append({type:"climate.export",transactionId:id,state:"development",
              details:{projectId:version.planId,versionId:id,checkpointId:delivery.sha256,total:delivery.files}});
          }finally{active.delete(scope)}
        }
        if(!version.delivery)throw Error("请先导出开发包");
        if(action==="page"){
          const error=await openPage(version.delivery.page);
          if(error)throw Error(error);
        }else show(version.delivery.archive);
        return preview(s);
      }
      if(action==="audit"||action==="repair"){
        const record=s.climateRuns.find(r=>r.id===id);
        if(!record)throw Error("缺少生成记录");
        if(action==="audit")return auditBoard(version,record);
        if(s.mode!=="auto"||busy||s.running||s.onlineWrite)throw Error("仅空闲自动模式可修复");
        const repair=repairImage(version,record);
        version.audit=recordAudit(version,record);
        conversations.save(s);
        await audit.append({type:"climate.repair",transactionId:id,state:repair.applied?"recovered":"unresolved",
          message:repair.reason||repair.attempts?.at(-1)?.error,details:{projectId:version.planId,versionId:id,
            checkpointId:version.audit.hash,attempt:repair.attempts?.length,total:version.audit.checks.length,completed:version.audit.counts.passed}});
        return {climate:preview(s),repair};
      }
      if(action==="show")show(version.candidatePath);
      else{
        if(busy||s.running||s.onlineWrite)throw Error("请等待当前任务结束");
        if(action==="accept"||action==="restore"){
          const run=s.climateRuns.find(r=>r.id===id);
          for(const name of ["route","shell"]){
            const saved=run.checkpoints[name];
            if(checkpoint(saved.work,name).hash!==saved.hash)throw Error("工程或外壳文件发生变化，需重新复核");
          }
          const firmware=readFileSync(join(dirname(version.candidatePath),"firmware","firmware.bin"));
          if(createHash("sha256").update(firmware).digest("hex")!==run.firmware.artifact.sha256)
            throw Error("固件发生变化，需重新复核");
        }
        decideBoard(s,id,action);
        conversations.save(s);
        await audit.append({type:"climate."+action,transactionId:id,details:{projectId:version.planId,versionId:id,checkpointId:version.audit?.hash}});
      }
      return preview(s);
    }
    if(op==="c3-show"){
      if(!run?.candidatePath)throw Error("尚无工程副本");
      show(run.candidatePath);
      return;
    }
    throw Error("未知历史版本操作");
  }
  return {preview,handle};
}
