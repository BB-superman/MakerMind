import {simulateInterfaces} from "./c3-simulation.mjs";
import {padSummary} from "./c3-escape-review.mjs";
import {professionalCall} from "./professional-client.mjs";
import {exportClimate} from "./c3-delivery.mjs";
import {auditBoard,recordAudit,repairImage} from "./c3-audit.mjs";
import {currentBoard,pendingBoard,boardView,boardLocks,saveBoard,decideBoard} from "./c3-revisions.mjs";
import {createHash,randomUUID} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {join,dirname} from "node:path";
import {existsSync,readdirSync,readFileSync,mkdtempSync,writeFileSync} from "node:fs";
import {emitClimateShell} from "./c3-shell.mjs";
import {compileClimate} from "./c3-firmware.mjs";
import {carrierSpec} from "./carrier-spec.mjs";
import {buildC3,c3Board} from "./c3-board.mjs";
import {selectPassives} from "./c3-passives.mjs";
import {buildC3Placement} from "./c3-build-pcb.mjs";

export function c3Option(text,previous){
  if(previous&&!/温湿度计|SHT30/i.test(text)){
    if(!/按键|按钮|温标|锁定|OLED|0x4[45]/i.test(text))return;
    text="温湿度计，"+text;
  }
  const spec=carrierSpec(text);
  if(spec?.ports.length!==3||(!previous&&/锁定/.test(text))||/不要按键|无按键|取消按键|不要按钮|无按钮|不要USB|电池供电|转接板|板载屏|外接传感器/i.test(text))return;
  const before=previous?.option;
  const unitKey=/取消温标键|移除温标键|不要温标键/.test(text)?false:
    /按键|按钮|切换键|温标键/.test(text)?true:before?.unitKey??false;
  return {address:before&&!/0x4[45]/i.test(text)?before.address:spec.ports[1].address,
    side:/左侧/.test(text)?"left":/右侧/.test(text)?"right":before?.side??"right",unitKey,
    displayAddress:before&&!/0x3[cd]/i.test(text)?before.displayAddress:spec.ports[2].address};
}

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

export async function routeClimate(service,base,bin,geometry=base){
  let work=mkdtempSync(join(service.root,"c3-route-"));
  const worker=fileURLToPath(new URL("./route-c3-copy.mjs",import.meta.url));
  try{
    await promisify(execFile)(service.nodeExecutable,[worker,base,bin||"",geometry,work],{
      windowsHide:true,timeout:1250000,cwd:work,
      env:{...process.env,MAKERMIND_SKILLS_DIR:dirname(service.skillRoot())}});
  }catch(e){
    const failure=routingFailure(work);
    if(failure)throw failure;
    if(e.code!==2)throw Error("布线或回读中断，副本保留于 "+work+" · "+String(e.stderr||e.message).slice(-600));
  }
  const groundFile=join(work,"ground-candidates.json");
  const ground=existsSync(groundFile)?JSON.parse(readFileSync(groundFile,"utf8")):null;
  if(ground?.adopted)work=ground.runs[0].work;
  const groundNote=ground?.adopted?"地线断连已在独立副本修复，基线记录 "+groundFile+"。":
    ground?.error?"地线修复中断 "+ground.error+"。":"";
  const r=JSON.parse(readFileSync(join(work,"route-review.json"),"utf8"));
  if(r.planeReview){
    const ground=r.planeReview.verified?"入口地脚与双面地铜连通已核对":"双面地铜连通未通过";
    return {candidatePath:join(work,"C3Climate.eprj3"),evidence:join(work,"route-review.json"),
      failures:r.failures,productionEligible:false,
      summary:ground+"，原生 DRC "+r.nativeDrc+"，独立检查 "+r.drcErrors+" 项错误。"+
        (r.failures.length?"待复核 "+r.failures.join("、")+"。":"")+"未获制造资格。"};
  }
  const spacingFile=join(work,"spacing-candidates.json");
  const spacing=existsSync(spacingFile)?JSON.parse(readFileSync(spacingFile,"utf8")):null;
  const trial=spacing?.runs.at(-1)?.report;
  const via=spacing?.viaRuns?.at(-1)?.report;
  const viaNote=via?" 过孔调整 "+via.edits.length+" 处，D001 "+via.before.d001+" → "+via.after.d001+
    (spacing.viaSelectedForPour?"，用于铺铜复核。":"，未选用。"):"";
  const spacingNote=spacing?.error?" 间距复核中断 "+spacing.error:trial?
    " 间距候选 D001 "+trial.before.d001+" → "+trial.after.d001+
    (spacing.selectedForPour?"，用于独立铺铜复测。":"，未选用。"):"";
  const pourFile=join(work,"pour-candidate.json");
  const pour=existsSync(pourFile)?JSON.parse(readFileSync(pourFile,"utf8")):null;
  const pourNote=pour?.error?" 铺铜副本检查中断 "+pour.error:pour?.report?
    " 双层地铜副本"+(pour.report.fillsVerified?"已重开核对填充":"未确认填充")+"，原生 DRC "+
    pour.report.native+"，独立错误 "+pour.report.drc+" 项，回流待核查。详见 "+pourFile:"";
  const candidateFile=join(work,"bend-candidates.json");
  const repairs=existsSync(candidateFile)?JSON.parse(readFileSync(candidateFile,"utf8")):null;
  const last=repairs?.runs.at(-1);
  const note=repairs?.error?" 改线复核中断 "+repairs.error:last?
    " 独立改线候选 "+repairs.runs.length+" 次，剩余线距冲突 "+last.report.remaining+
    " 对，原生 DRC "+last.report.after.native+"。未替换基线，详见 "+candidateFile:"";
  return {candidatePath:join(work,"C3Climate.eprj3"),evidence:join(work,"route-review.json"),
    failures:r.failures,productionEligible:false,
    summary:groundNote+`路由器报告 ${r.router.successNetsCount}/${r.router.totalNetsCount} 网，原生 DRC ${r.nativeDrc}，独立检查 ${r.drcErrors} 项错误，焊盘与走线检查 ${Object.values(r.padErrors).reduce((a,b)=>a+b,0)} 项错误。`+
      (r.failures.length?"待复核 "+r.failures.join("、"):"铺铜前检查通过")+"。基线未铺铜，不可生产。"+note+spacingNote+viaNote+pourNote};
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

export async function buildClimate(service,options,bin,stage,{saved={},signal,cadWorker,tools={}}={}){
  const {schematic=buildC3,placement=buildC3Placement,routing=routeClimate,firmware=compileClimate,enclosure=emitClimateShell}=tools;
  const reuse=name=>{
    const item=saved[name];
    if(!item)return;
    if(checkpoint(item.work,name).hash!==item.hash)throw Error("已保存阶段文件已变更，请重新生成独立副本");
    return item.work;
  };
  const step=async(name,previous)=>{
    await stage(name,previous);
    signal?.throwIfAborted();
  };
  let sch=reuse("schematic");
  if(!sch){
    await step("schematic");
    const result=await schematic(service,options);
    if(!result.verified)throw Error("原理图未通过，查看 "+result.work);
    sch=result.work;
    saved.schematic=checkpoint(sch,"schematic");
  }
  let placed=reuse("placement");
  if(!placed){
    await step("placement",sch);
    placed=(await placement(service,sch,options)).work;
    saved.placement=checkpoint(placed,"placement");
  }
  if(saved.route)reuse("route");
  else await step("routing",placed);
  const result=saved.route?.result??await routing(service,placed,bin);
  saved.route={...checkpoint(dirname(result.evidence),"route"),result};
  const work=dirname(result.evidence);
  const snapshot=JSON.parse(readFileSync(join(work,"native-placement.json"),"utf8"));
  if(snapshot.sch?.components&&snapshot.pcb?.components){
    const file=join(work,"interface-spice.json");
    const fingerprint=()=>createHash("sha256").update(readFileSync(file)).digest("hex");
    if(saved.simulation){
      if(fingerprint()!==saved.simulation.hash)throw Error("仿真报告已变更，请重新生成独立副本");
    }else{
      const simulation=await simulateInterfaces(work,work,signal);
      if(simulation.status==="partial")saved.simulation={hash:fingerprint()};
    }
  }
  if(!saved.firmware)await step("firmware",work);
  if(saved.firmware?.artifact){
    const hash=createHash("sha256").update(readFileSync(join(work,"firmware","firmware.bin"))).digest("hex");
    if(hash!==saved.firmware.artifact.sha256)throw Error("已编译固件已变更，请重新生成独立副本");
  }
  const fw=saved.firmware??await firmware(work,snapshot,options.displayAddress);
  if(fw.compile==="passed")saved.firmware=fw;
  if(saved.shell)reuse("shell");
  else await step("shell",work);
  const shell=saved.shell?.result??await enclosure(work,snapshot,cadWorker,service?.nodeExecutable);
  if(shell.stepReadback)saved.shell={...checkpoint(work,"shell"),result:shell};
  const summary=result.summary+(shell.stepReadback?" 外壳 STEP 回读通过，元件装配待核实。":" 外壳回读未通过。")+(fw.compile==="passed"?" 固件已编译，未烧录或实测。":" 固件未编译通过，详见 firmware/compile.log。");
  const record={...result,summary,options,schematic:sch,placement:placed,firmware:fw,shell,failures:[...result.failures,...(shell.stepReadback?[]:["shell"])]};
  writeFileSync(join(dirname(result.evidence),"climate.json"),JSON.stringify(record,null,2));
  signal?.throwIfAborted();
  if(fw.compile!=="passed")throw Error("固件编译未完成，PCB 已保留，可继续任务。"+work+" · "+fw.reason);
  return record;
}

export function climateActions({lookup,sliceConfig,openPage,saveRevision=saveBoard,cadWorker,tasks,conversations,audit,service,bin,key,build=buildClimate,show}){
  const active=new Set();
  const preview=s=>{
    const run=s.climateRuns?.findLast(r=>r.planId===s.definition?.planId);
    const history=boardView(s),editable=s.mode==="auto";
    const option=s.kind==="none"&&editable?c3Option(s.text,currentBoard(s)):undefined;
    if(!run)return {option,history,editable};
    const task=tasks.tasks.get(run.id);
    if(!task)return {option,history,editable,run:run.finished?run:{...run,stage:"已中断，可重新生成",finished:true}};
    const t=tasks.publicTask(task);
    return {option,history,editable,run:{...run,candidatePath:run.candidatePath??run.checkpoints?.route?.result?.candidatePath,canCancel:t.canCancel,canResume:t.canResume,finished:!t.canCancel,
      stage:t.canCancel?t.progress.message:t.canResume?({cancelled:"已取消",interrupted:"已中断",failed:"生成失败"}[t.state]):run.stage,
      summary:t.error?.message??run.summary}};
  };
  function current(scope,planId){
    const s=conversations.state(scope);
    if(s.kind!=="none"||!s.definition||s.definition.planId!==planId||key(s)!==s.definition.key)
      throw Error("请先保存最新立项");
    return s;
  }
  tasks.checkClimate=({scope,planId,id})=>{
    const s=current(scope,planId);
    const record=s.climateRuns?.at(-1);
    if(!record||record.id!==id||record.planId!==planId)throw Error("原立项已有更新的任务");
    if(record.candidatePath&&s.climateHistory?.versions.some(v=>v.id===id))return s;
    if(s.mode!=="auto")throw Error("请在原会话切换到自动模式");
    if(s.running||s.onlineWrite)throw Error("原会话正在执行其他操作");
    if(currentBoard(s)?.id!==record.base||pendingBoard(s))throw Error("原版本已变化或有待处理候选");
    return s;
  };
  tasks.climateRunner=async({scope,planId,id},{signal,onProgress})=>{
    const s=current(scope,planId);
    const record=s.climateRuns?.findLast(r=>r.planId===planId);
    function check(){
      if(current(scope,planId)!==s||record?.id!==id||s.mode!=="auto"||s.running||s.onlineWrite||
        s.climateRuns.at(-1)!==record||currentBoard(s)?.id!==record.base||pendingBoard(s))throw Error("立项或模式已变化，停止进入下一阶段");
    }
    const log=async(type,details={},message)=>{
      conversations.save(s);
      await audit.append({type:"climate."+type,transactionId:id,taskId:id,message,details:{projectId:planId,versionId:id,...details}});
    };
    const output=()=>({id,candidatePath:record.candidatePath,reviewMessage:record.summary||record.stage});
    if(record?.id===id&&record.candidatePath&&s.climateHistory?.versions.some(v=>v.id===id))return output();
    check();
    record.finished=false;
    delete record.summary;
    try{
      await log("start",{option:record.option});
      if(record.selectOnline){
        record.stage="嘉立创全在线库匹配阻容料号";
        await onProgress({stage:"selection",completed:0,total:5,percent:0,message:record.stage});
        const {design}=c3Board(name=>JSON.parse(readFileSync(join(service.skillRoot(),"recipe",name+".json"),"utf8")),record.option);
        // Already assigned parts have lcsc. Keep unassigned locks in legacy projects generic.
        const unlocked=design.parts.filter(p=>!record.locks.includes(p.id));
        const {suggestions,missing,error}=await selectPassives({parts:unlocked},lookup,signal);
        signal.throwIfAborted();
        check();
        record.option.passives.push(...suggestions);
        record.selectOnline=missing.length>0;
        await log("selection",{bindings:record.option.passives.map(({ref,code})=>({ref,code})),missing});
        if(missing.length)throw Error(error||"未匹配到符合规格的阻容料号，待重试 "+missing.join("、"));
      }
      signal.throwIfAborted();
      check();
      const result=await build(service,record.option,bin(),async(stage,source)=>{
        conversations.save(s);
        signal.throwIfAborted();
        check();
        record.stage={schematic:"生成原理图并回读",placement:"布局与导入网络",routing:"整板布线、重开复核及接口仿真",firmware:"按网表生成并编译固件",shell:"按 PCB 回读坐标生成外壳并检查 STEP"}[stage];
        if(source)record.source=source;
        const completed=["schematic","placement","routing","firmware","shell"].indexOf(stage);
        await onProgress({stage,completed,total:5,percent:completed*20,message:record.stage});
        await log(stage,{source});
      },{signal,cadWorker,saved:record.checkpoints??={}});
      check();
      const revision=saveRevision(s,record,result);
      Object.assign(record,result,{finished:true,stage:result.failures.length?"待复核":"已完成铺铜前检查"});
      await log("review",{versionId:id,checkpointId:revision?.audit?.hash,total:revision?.audit?.checks.length,completed:revision?.audit?.counts.passed,errorCode:revision?.audit?.counts.failed?"REVIEW_FAILED":undefined,evidence:result.evidence,failures:result.failures,compile:result.firmware?.compile,artifact:result.firmware?.artifact,stepReadback:result.shell?.stepReadback,assembly:result.shell?.assembly});
      return output();
    }catch(error){
      Object.assign(record,{finished:true,stage:"生成中断",summary:error.message});
      await log(signal.aborted?"cancelled":"failed",error.auditEvent?.details,error.auditEvent?.message);
      throw error;
    }
  };
  async function handle(op,{scope,planId,id,action}){
    const s=current(scope,planId);
    const {option,run}=preview(s);
    if(op==="c3-status")return preview(s);
    const busy=s.climateRuns?.some(r=>tasks.active.has(r.id))||active.has(scope);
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
    if(op!=="c3-build"||!option||s.running||s.onlineWrite||busy||pendingBoard(s)||run?.canCancel)
      throw Error("当前会话不可生成组合板");
    const prev=currentBoard(s);
    const locks=boardLocks(s.text,prev);
    if(prev?.option?.catalogControls||(!prev&&lookup)){
      option.catalogControls=true;
      if(prev)option.retainedModels=Object.fromEntries(locks.map(ref=>[ref,prev.snapshot.parts?.[ref]?.ic]));
    }
    if(!option.unitKey&&locks.some(ref=>ref==="SW3"||ref==="R13"))
      throw Error("温标键或上拉电阻已锁定，无法移除");
    if(lookup||prev?.option?.passives)
      option.passives=(prev?.option?.passives??[]).filter(p=>option.unitKey||p.ref!=="R13");
    if(prev){
      option.locked=Object.fromEntries(locks.map(ref=>{
        const pose=prev.snapshot.poses[ref];
        if(!pose)throw Error("未找到锁定位号 "+ref);
        return [ref,pose];
      }));
    }
    const record={id:randomUUID(),planId,option,base:prev?.id,locks,selectOnline:!!lookup,stage:"准备生成",finished:false};
    active.add(scope);
    try{
      (s.climateRuns??=[]).push(record);
      conversations.save(s);
      await tasks.startClimate({id:record.id,scope,planId,projectName:s.definition.name});
      return preview(s).run;
    }finally{active.delete(scope)}
  }
  return {preview,handle};
}
