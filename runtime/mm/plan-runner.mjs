import {passiveResponse} from "./simulation.mjs";
import {carrierSpec,checkCarrierInterfaces} from "./carrier-spec.mjs";
import {join} from "node:path";
import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {develop,digest,confirmedBench} from "./development.mjs";
import {manifestDirectory,normalizeSnapshot} from "./mutation.mjs";
import {verifyPlanLocks} from "./requirement-locks.mjs";

export class PlanRunner {
  constructor({root,current,requirements,audit,simulate,graph,review,notify,inspect}) {
    Object.assign(this,{root,current,requirements,audit,simulate,graph,review,notify,inspect});
    mkdirSync(root,{recursive:true});
    this.cache=new Map();
    this.running=new Set();
  }
  file(id){return join(this.root,digest(id)+".json")}
  save(plan,event){
    const file=this.file(plan.projectId),tmp=file+"."+randomUUID();
    plan.executionHistory.push({time:Date.now(),event,status:plan.status});
    writeFileSync(tmp,JSON.stringify(plan,null,2),{flag:"wx"});
    renameSync(tmp,file);
    this.cache.set(plan.projectId,plan);
    this.notify?.();
  }
  get(id){
    if(!this.cache.has(id)&&existsSync(this.file(id))){
      const p=JSON.parse(readFileSync(this.file(id),"utf8"));
      if(p.projectId!==id)throw Error("计划工程不匹配");
      this.cache.set(id,p);
      if(p.status==="执行中"||p.tasks.some(t=>t.status==="执行中")){
        if(p.status==="执行中")p.status="已暂停";
        for(const t of p.tasks)if(t.status==="执行中")t.status="待复核";
        this.save(p,"重启后等待回读");
      }
    }
    return this.cache.get(id);
  }
  make(record,version){
    const old=this.get(record.projectId);
    if(this.running.has(record.projectId))throw Error("等待当前工具结束后重新规划");
    if(!record.version)throw Error("请先确认产品需求");
    if(old?.requirementsVersion===record.version&&old.projectVersion===version)return old;
    const plan=develop(record,version,old);
    if(old)writeFileSync(join(this.root,old.planId+".json"),JSON.stringify(old));
    this.save(plan,"生成计划");
    return plan;
  }
  check(p){
    const c=this.current();
    if(c.projectId!==p.projectId||c.projectVersion!==p.projectVersion||
      this.requirements.get(p.projectId).version!==p.requirementsVersion)throw Error("工程或需求已切换，请重新规划");
    return c;
  }
  command(id,{planId,action,taskId,value}){
    const p=this.get(id);
    if(!p||planId!==p.planId)throw Error("请刷新开发计划");
    this.check(p);
    if(["pause","cancel"].includes(action)){
      p.status=action==="pause"?"已暂停":"已取消";
      this.save(p,action);
      return p;
    }
    if(this.running.has(id))throw Error("当前工具尚未结束");
    if(action==="start"){
      this.running.add(id);
      p.status="执行中";
      this.save(p,"确认执行");
      this.run(p).catch(err=>{
        p.status="已失败";p.message=err.message;
        this.save(p,"执行异常");
      }).finally(()=>this.running.delete(id));
      return p;
    }
    const index=p.tasks.findIndex(t=>t.taskId===taskId);
    const t=p.tasks[index];
    if(action==="acceptance" && typeof value==="string" && value.length<=1000)p.acceptance=value.trim();
    else if(action==="omit"&&t?.optional){
      p.omitted.push(taskId);
      p.tasks.splice(index,1);
      for(const item of p.tasks)item.dependencies=item.dependencies.filter(d=>d!==taskId);
    }else if(action==="up"&&index>0&&!t.dependencies.includes(p.tasks[index-1].taskId)){
      p.tasks.splice(index,1);p.tasks.splice(index-1,0,t);
    }else throw Error("不可跳过安全检查或破坏任务依赖");
    p.status="等待确认";
    this.save(p,"编辑计划");
    return p;
  }
  async run(p){
    p.message="";
    for(const t of p.tasks){
      if(p.status!=="执行中")return;
      const ctx=this.check(p);
      if(t.dependencies.some(id=>!p.tasks.some(x=>x.taskId===id&&x.status==="已完成")))continue;
      if(t.reason)continue;
      const fileBound=["schematic","verification"].includes(t.taskId) ||
        (t.taskId==="requirements" && this.requirements.check(p.projectId).locks.length>0);
      const online=fileBound&&!ctx.path;
      const fingerprint=async()=>fileBound&&!online?(await manifestDirectory(ctx.path)).fingerprint:"";
      const before=await fingerprint();
      this.check(p);
      if(p.status!=="执行中")return;
      if(!online&&t.status==="已完成"&&t.projectHash===before&&t.artifacts.length&&t.artifacts.every(a=>existsSync(a.path)&&digest(readFileSync(a.path))===a.hash))continue;
      t.status="执行中";t.message="";
      this.save(p,t.taskId);
      try{
        const result=await this.execute(p,t);
        const path=join(this.root,randomUUID()+".json");
        writeFileSync(path,JSON.stringify(result,null,2),{flag:"wx"});
        t.artifacts=[{path,hash:digest(readFileSync(path))}];
        t.verificationEvidence.push({path,version:p.requirementsVersion,summary:result.summary});
        this.check(p);
        if(before!==await fingerprint())throw Error("回读期间文件变化，需要重新验证");
        t.projectHash=online?result.projectHash||"":before;
        t.status=result.status;
        t.message=result.summary;
      }catch(err){t.status="已失败";t.message=err.message}
      this.save(p,t.taskId+" "+t.status);
      await this.audit?.append({type:"development.step",transactionId:p.planId,taskId:t.taskId,state:t.status,details:{projectId:p.projectId,versionId:String(p.requirementsVersion)}});
      if(t.status!=="已完成"&&p.status==="执行中"){
        p.status=t.status;this.save(p,"停止调度");return;
      }
    }
    if(p.status==="执行中"){
      p.status=p.tasks.every(t=>t.status==="已完成")?"已完成":"已阻塞";
      this.save(p,"调度结束");
    }
  }
  async execute(p,t){
    const ctx=this.check(p);
    const verifyIdentity=uuid=>{
      this.check(p);
      if(!ctx.path && (!ctx.uuid || uuid!==ctx.uuid))throw Error("在线工程标识不匹配，请重新打开目标工程");
    };
    const record=this.requirements.get(p.projectId);
    const items=record.items.filter(i=>i.confirmed);
    const request=confirmedBench(items);
    const ok=(summary,data)=>({status:"已完成",summary,data});
    const block=summary=>({status:"已阻塞",summary});
    switch(t.taskId){
      case "requirements":{
        const issues=this.requirements.check(p.projectId);
        if(!items.length||issues.missing.length||issues.conflicts.length)return block("存在待确认或冲突需求，请在需求面板处理");
        if(issues.locks.length){
          const raw=await this.inspect(ctx.path);
          verifyIdentity(raw.uuid);
          const snapshot=normalizeSnapshot(raw);
          this.check(p);
          try{p.lockBaselines=verifyPlanLocks(items,snapshot,p.lockBaselines)}catch(error){return block(error.message)}
          return {...ok("已核对确认项及 "+issues.locks.length+" 个工程锁定对象",{record,snapshot}),projectHash:digest(snapshot)};
        }
        return ok("已核对 "+items.length+" 条确认项",record);
      }
      case "selection":{
        const spec=carrierSpec(items.map(i=>i.text).join("，"));
        if(!spec)return block("缺少匹配的模块接口方案");
        try{
          const summary=checkCarrierInterfaces(spec);
          return ok("候选接口检查 · "+summary+"。实际接线与模块电压待核实",{spec});
        }catch(error){return block(error.message)}
      }
      case "calculate":
        if(!request)return block("缺少与当前需求一致的仿真方案，请重新核对推荐参数");
        return ok(request.frequency?"截止频率 "+request.frequency.toFixed(3)+" Hz":"输出 "+request.vin*passiveResponse(request).gain+" V",request);
      case "simulation":{
        if(!request)return block("缺少仿真参数");
        const data=await this.simulate(request);
        return {status:data.verified?"已完成":data.status==="failed"?"已失败":"已阻塞",summary:"固定测试台 "+data.status+" "+(data.error||""),data};
      }
      case "schematic":{
        const data=await this.graph();
        verifyIdentity(data.project?.uuid);
        const n=Object.keys(data.schematicNetlist?.components||{}).length;
        return n?{...ok("原理图网表回读 "+n+" 个器件",data),projectHash:digest(data.schematicNetlist)}:block("未读到原理图网表，请检查 EDA");
      }
      case "verification":{
        const graph=await this.graph();
        verifyIdentity(graph.project?.uuid);
        if(!ctx.path && digest(graph.schematicNetlist||null)!==p.tasks.find(x=>x.taskId==="schematic").projectHash)
          return block("在线网表已变化，请重新回读后再检查");
        const data=this.review(graph);
        const status=data.summary.status;
        return {projectHash:digest([graph.schematicNetlist,graph.boards]),status:status==="passed"&&data.officialChecks.schematicDrcRuns?"已完成":status==="failed"?"已失败":"已阻塞",summary:status+" "+data.findings.map(f=>f.ruleId).join(" "),data};
      }
      default:throw Error("能力待接入");
    }
  }
}
