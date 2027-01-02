import {pathToFileURL} from 'node:url'
import {builtinEntry,startSkill} from './skills.mjs'
import {stageRecord,checkQueue,unchanged} from './stage-records.mjs'
import {chat} from './model.mjs'
import {stageRows,impactOf,forwardRequest,routeChange,changeTargets,isQuestion,submissionTag} from './product-stages.mjs'
import {readBoardSimulation} from './pcb-simulation.mjs'
import {publicationReport} from './engineering.mjs'
import {productReport} from './product-tools.mjs'
const stageKey=step=>step.title==='固件开发'?'firmware':step.title==='结构设计'?'mechanical':stageKeys[step.index]
const stageKeys=['requirements','schematic','simulation','pcb','pcb-simulation','firmware','mechanical','review','review']
import {reviseDraft} from "./requirement-workflow.mjs";
import {runSheetSimulation} from './simulation.mjs';
import {simulationBinding} from './product-stages.mjs';
import {signalGoal} from "./functional-wish.mjs";
import { withIntensity, changeStage, mergeResearch, stageCommand, stageInstruction, stageMessage, startProduct } from "./product-stages.mjs";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { normalizeProjectPath } from "./project-library.mjs";

function boardPreview(session, token, summaryOnly, knownTime) {
  const flow = session.product
  if (!session.projectFolder || !flow || flow.token !== token || flow.current.index !== 3) return null
  const { status, revision } = flow.current
  const since = flow.history.findLast(row => ['revise','retry','reopen','approve','skip','acceptDraft'].includes(row.command))?.at ?? 0
  const version = revision + (['review','exception','closed'].includes(status) ? 0 : 1)
  try {
    let dir = session.projectFolder
    for (const part of ['', '设计', 'PCB']) {
      dir = join(dir, part)
      if (lstatSync(dir).isSymbolicLink()) return null
    }
    if (summaryOnly) {
      const file = join(dir,'readback-v'+version+'.json')
      const info = lstatSync(file)
      if (!info.isFile() || info.size > (summaryOnly==='geometry'?64:4)*1024*1024) return null
      if (info.mtimeMs < since) return null
      if (info.mtimeMs === knownTime) return {unchanged:true}
      const data = JSON.parse(readFileSync(file,'utf8'))
      const counts = [data.Component,data.Line,data.Via,data.Pour]
      if (!counts.every(Array.isArray)) return null
      if(summaryOnly==='geometry') return data
      return {counts:counts.map(items=>items.length), time:info.mtimeMs}
    }
    const image = join(dir, '布局-v'+version+'.png')
    const stat = lstatSync(image)
    if (!stat.isFile() || stat.size > 3*1024*1024) return null
    if (stat.mtimeMs < since) return null
    if (stat.mtimeMs === knownTime) return {unchanged:true}
    const bytes = readFileSync(image)
    if (bytes.length < 32 || bytes.toString('hex',0,8) !== '89504e470d0a1a0a' ||
        bytes.readUInt32BE(16)*bytes.readUInt32BE(20) > 12000000) return null
    const note = join(dir, '布局-v'+version+'.txt')
    let caption = ''
    if (existsSync(note)) {
      const meta = lstatSync(note)
      if (meta.isFile() && meta.size <= 2048) caption = readFileSync(note,'utf8').trim().slice(0,180)
    }
    return {src:'data:image/png;base64,'+bytes.toString('base64'), caption, version, time:stat.mtimeMs}
  } catch {
    return null
  }
}

export function intent(text) {
  if (/^(暂停|取消|继续|重试|查看|查询).{0,5}(任务|生成|进度)/.test(text)) return "control";
  if (/^(为什么|怎么|如何|能否|可以吗|解释|讨论|假如|如果)|[?？]$/.test(text)) return "discussion";
  if (/检查|审计|体检|DRC|ERC/i.test(text)) return "review";
  if (/新增|增加|更换|修改|改成|改为|移动|调整|删除/.test(text)) return "change";
  if (signalGoal(text) || /设计|生成|制作|新建|搭建|创建|做一|做个|画一|build |create |design /i.test(text))
    return "create";
  return /工程|器件|电阻|引脚|网络|清单|BOM/i.test(text) ? "query" : "chat";
}

async function resolveRoute(session,text,models,selection,selectedStage){
  const flow=session.product
  if(!flow || flow.current.status==='paused' || (stageCommand(text) && stageCommand(text)!=='revise') ||
    /^(我选[：:]|提交成果|提交新版|阶段成果|开始.*。请依据)/.test(text))return
  const steps=stageRows(flow)
  const decision=(targets,intent='modify')=>({token:flow.token,scope:session.scope,text,intent,targets,
    impact:impactOf(targets,flow,text)})
  if(isQuestion(text))return decision([],'question')
  const choices=ids=>ids.map(i=>({index:i,title:steps[i].title}))
  const token=flow.token
  if(selection){
    if(selection.token!==token || !selection.targets?.length || selection.targets.some(i=>!Number.isInteger(i)||!steps[i]))throw Error('阶段已变化，请重新选择')
    return decision([...new Set(selection.targets)].sort((a,b)=>a-b))
  }
  const targets=changeTargets(flow,text)
  if(text==='继续' || /^(?:直接)?(?:开始|进入|切换到|跳过)/.test(text))return
  const needsContext=/优化|说明|介绍|讲讲|分析|解释|作用|区别|不满意|太近|过大|太远|移|改|调整|换|重新|重做|太大|太小|对齐|缩小|放大|新增|删除|添加|增加/.test(text)
  if(!targets.length && !needsContext && !['review','direction'].includes(flow.current.status))return
  if(/^(?:请)?(?:改|修改|调整|优化)(?:一下)?(?:这里|这个)?$|这里|这块|这个位置/.test(text) &&
     !targets.length && Number.isInteger(selectedStage) && steps[selectedStage])return decision([selectedStage])
  const candidates=steps.map(s=>s.index)
  const ambiguous=!targets.length && /这里|这块|这个位置/.test(text) && !Number.isInteger(selectedStage)
  if(ambiguous && steps[3] && steps[6])return {token,choices:choices([3,steps.find(s=>s.title==='结构设计').index]),multiple:true}
  const cfg=session.modelId && models?.().find(m=>m.id===session.modelId && m.enabled!==false)
  if(cfg){
    try{
      const response=await chat(cfg,{messages:[
        {role:'system',content:'你是工程修改路由器。仅输出JSON {"intent":"question或modify","targets":[阶段序号],"certain":true}。咨询用question，修改用modify。增加实体按键、改变电池容量从需求分析开始。只选择明确要求修改的阶段，不含依赖。指代不清时certain为false。'},
        {role:'user',content:JSON.stringify({text,idea:flow.idea.slice(0,300),current:flow.current.title,selectedStage,
          choices:steps.map(({index,title,status,result})=>({index,title,status,summary:result?.slice(0,100)}))})}
      ]},AbortSignal.timeout(5500))
      const answer=JSON.parse((await response.json()).choices[0].message.content)
      if(answer.intent==='question' && answer.certain===true)return decision([],'question')
      if(answer.intent==='modify' && answer.certain===true && Array.isArray(answer.targets) && answer.targets.length &&
        answer.targets.every(i=>candidates.includes(i)))return decision([...new Set(answer.targets)].sort((a,b)=>a-b))
    }catch{/* A local choice remains available when inference is unavailable. */}
  }
  if(targets.length===1)return decision(targets)
  if(!targets.length && !needsContext)return decision([],'question')
  if(!targets.length && /说明|介绍|讲讲|分析|解释|作用|区别/.test(text))return decision([],'question')
  return {token,choices:choices(targets.length?targets:candidates),multiple:targets.length>1}
}

function instructionFor(session,flow,text,route,host){
  if(route?.intent==='question' || isQuestion(text))return '仅回答当前问题，保留工程和阶段，不提交成果。'
  if(route?.targets?.length && route.targets.every(i=>i>flow.current.index)){
    return '修改意见已排入后续阶段，仅告知用户，保留当前成果。'
  }
  return stageInstruction(flow,session.projectFolder,session.uuid,host)
}

function evidenceDigest(step) {
  return createHash('sha256').update(JSON.stringify([step.title,step.revision,step.result,
    step.brief,step.researchNotes,step.evidence])).digest('hex')
}

function reportPath(folder,title,revision) {
  if(!folder)throw Error('请先打开项目文件夹')
  const dir=join(folder,'文档')
  if(lstatSync(folder).isSymbolicLink() || lstatSync(dir).isSymbolicLink())throw Error('项目文档目录异常')
  return join(dir,title+'-v'+revision+'.md')
}

function readReport(file,direction){
  if(!existsSync(file))throw Error('尚未收到'+(direction?'方向调研记录':'需求分析报告')+'，请补齐后再提交')
  const info=lstatSync(file)
  if(!info.isFile() || info.size>128000)throw Error('报告不是有效文档或超过 128 KB')
  const report=readFileSync(file,'utf8')
  const sections=new Map()
  for(const part of report.split(/^## +/m).slice(1)){
    const [name,...body]=part.split(/\r?\n/)
    sections.set(name.trim(),body.join('\n').trim())
  }
  const required=['市场对比','开源复用']
  if(!direction)required.push('需求与验收','未决项')
  for(const name of required){
    const body=sections.get(name)
    if(!body)throw Error('请补齐报告中的“'+name+'”')
    if(['市场对比','开源复用'].includes(name) && !/https?:\/\/|缺口|未找到|无法核实|未取得/.test(body))
      throw Error('请补充“'+name+'”的来源或说明检索缺口')
  }
  return report
}

export class Conversations {
  constructor({ file, current, wish, models, audit, notify, ready, onlineLookup, verifyParts, onlineGenerate, onlineRecover, simulate, schematicHost, verifySchematic, reviewBoard, onGenerated }) {
    Object.assign(this, { file, current, wish, models, audit, notify, ready, onlineLookup, verifyParts, onlineGenerate, onlineRecover, simulate, schematicHost, verifySchematic, reviewBoard, onGenerated });
    this.sessions = new Map();
    if (existsSync(file)) {
      try {
        this.sessions = new Map(JSON.parse(readFileSync(file, "utf8")));
      } catch {
        renameSync(file, file + ".unreadable-" + randomUUID());
      }
    }
    this.requests = new Map();
    this.active = null;
    for (const s of this.sessions.values())
      if (s.running) {
        Object.assign(s, {
          running: false,
          stage: "interrupted",
          message: s.onlineWrite ? "在线生成中断，请核对云端工程，勿重复创建" : s.previewOnly ? "在线预检已中断，可重新预检" : "生成已中断，请核对草稿后重试",
        });
      }
  }
  save(s, sessions = this.sessions) {
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify([...sessions]));
    renameSync(tmp, this.file);
    this.sessions = sessions;
    this.notify({
      scope: s.scope,
      taskId: s.taskId,
      path: s.path,
      stage: s.stage,
      message: s.message,
    });
  }
  state(scope, home = false) {
    if (typeof scope !== "string" || !/^agent-session:.{1,300}$/.test(scope))
      throw Error("无效会话");
    if (!this.sessions.has(scope)) {
      const p = home ? { kind: "none", path: "", uuid: "" } : this.current();
      this.sessions.set(scope, {
        scope,
        ...p,
        mode: "auto",
        stage: "idle",
        text: "",
        running: false,
      });
      this.save(this.sessions.get(scope));
    }
    const session = this.sessions.get(scope);
    if (session.product && (session.product.schema !== 2 || !session.product.current.stageId && session.projectFolder)) {
      this.saveProduct(session,mergeResearch(session.product));
    }
    return this.sessions.get(scope);
  }
  check(s) {
    const p = this.current();
    if(s.kind==="existing" && s.versionId && p.versionId && s.versionId!==p.versionId)
      throw Error("工程版本变化，请重新打开工程");
    if (
      s.kind !== "none" &&
      (s.kind !== p.kind ||
        (s.path
          ? normalizeProjectPath(p.path) !== normalizeProjectPath(s.path)
          : !s.uuid || s.uuid !== p.uuid))
    )
      throw Error("请先切回本对话绑定的工程");
  }
  saveProduct(s, product) {
    const record=step=>stageRecord(s.projectFolder,step,step===product.current?product.token:undefined)
    if(['submit','propose','restoreReport','draft'].includes(product.history.at(-1)?.command) &&
       product.history.at(-1).token===s.product?.token){
      product={...product,current:{...product.current,runToken:s.product.token,files:undefined}}
    }
    product={...product,accepted:product.accepted.map(record),current:record(product.current),
      pendingSteps:product.pendingSteps?.map(record)}
    product=checkQueue(product,s.projectFolder)
    if(product.current.status==='closed' && s.product?.current.status!=='closed' && product.current.title==='整机交付'){
      const evidence=product.current.evidence
      const latest=publicationReport(s.projectFolder,evidence?.deliveryToken)
      if(latest.dir!==evidence.dir)throw Error('产品资料已更新，请重新审查')
    }
    if(product.current.status==='review' || product.current.status==='direction'){
      const current=product.current
      const inputs=product.accepted.map(step=>step.digest || evidenceDigest(step))
      const inputFiles=product.accepted.map(step=>({stageId:step.stageId,revision:step.revision,files:step.files}))
      product={...product,current:{...current,inputs,inputFiles,digest:evidenceDigest(current)}}
    }
    for(const step of product.accepted){
      if(step.reused && step.digest && step.digest!==evidenceDigest(step))throw Error(step.title+'成果发生变化，请重新核对')
    }
    const transition=product.history.at(-1)
    if(transition?.token===s.product?.token && transition.command==='approve' && transition.before.status==='review' &&
       s.product?.current.status==='review' && !unchanged(s.projectFolder,s.product.current)){
      throw Error('待确认的成果文件已变化，请重新提交审查')
    }
    if(s.projectFolder && s.product && transition?.token===s.product.token &&
      (transition.command==='reopen' || transition.command==='revise' && s.product.current.result)){
      this.beforeRevision?.(s)
    }
    if(transition?.command==='reopen' && transition.token===s.product?.token){
      transition.feedback=product.current.feedback
      transition.target=product.current.stageId
    }
    const next = {...s, product, text:product.idea, stage:"product", message:stageMessage(product)};
    this.save(next,new Map(this.sessions).set(s.scope,next));
    if (s.projectFolder) this.onProductSaved?.(next);
    return next;
  }
  productTurn(s, value, preview = false, intensity, route) {
    if(route && (route.token!==s.product?.token || route.scope && (route.scope!==s.scope || route.text!==value)))throw Error('阶段已更新，请重新发送')
    if(s.product && (route?.intent==='question' || isQuestion(value)))return s
    if(s.product)s={...s,product:checkQueue(s.product,s.projectFolder)}
    const apply = product => {
      if(product.current.index!==s.product?.current.index && product.current.status!=='closed')
        product=withIntensity(product,intensity)
      return preview ? {...s,product} : this.saveProduct(s,product)
    }
    if (s.product) {
      if(s.product.current.index===0 && ['pending','revision'].includes(s.product.current.status) && /^我选[：:]\s*\S/.test(value)){
        if(!preview)this.check(s)
        return apply(changeStage(s.product,{token:s.product.token,command:'answer',content:value.slice(3)}))
      }
      const submission = value.match(/^(?:提交成果|阶段成果|提交新版)[：:]\s*([\s\S]+)/);
      if (submission && s.product.current.index===8) throw Error('请先提交本轮整机渲染、说明书与海报')
      if (submission && s.product.current.index===0) throw Error('请通过需求分析报告提交审查')
      if (submission && s.product.current.index===2) throw Error('原理图仿真需要复算后送审')
      if (submission && s.product.current.index===3) throw Error('PCB 需回读并复核走线后送审')
      if (submission && s.product.current.index===4) throw Error('PCB 仿真需要核对输入与结果后送审')
      if (submission && s.product.current.index===1) throw Error('原理图需要从嘉立创回读后送审')
      const routed=forwardRequest(s.product,value) ?? routeChange(s.product,value,route?.targets)
      if(routed){
        if(!preview)this.check(s)
        return apply(routed)
      }
      const reviewing = ['direction','review','exception'].includes(s.product.current.status);
      const command = submission ? 'submit' : stageCommand(value) ?? ((reviewing && value || route?.targets?.includes(s.product.current.index)) && s.product.current.status!=='closed' ? 'revise' : undefined);
      if (!command) return s;
      if (!preview) this.check(s);
      return apply(changeStage(s.product,{
        token:s.product.token, command, content:submission?.[1] ?? (command==='revise' ? value : '')
      }));
    }
    if ((s.kind!=='none' && !s.projectFolder) || s.stage!=='idle' || s.mode!=='auto' || s.running) return s;
    if (!value || /[?？]|^(?:请问|介绍|解释|分析|看看|查询|查看|不要|暂不)|(?:吗|呢|是什么|怎么样)[。！!]*$/.test(value)) return s;
    const type = intent(value);
    if (type==='discussion' || type==='review' || type==='control') return s;
    const request = /^(?:我想做|我想要|我需要|产品想法[：:])|(?:设计|制作|开发|搭建|创建|做)(?:一个|一款|一台|个)|(?:温湿度计|测量仪|控制器|传感器|设备|终端|模块|开发板)[。！!]*$/;
    if (type!=='create' && !request.test(value)) return s;
    if (!preview) this.check(s);
    return apply(startProduct(value));
  }
  prepare(scope, text, productEntry = false, intensity,route) {
    const s = this.state(scope);
    this.check(s);
    const value = text.trim();
    const type = intent(value);
    const next = productEntry || s.product ? this.productTurn(s,value,false,intensity,route) : s;
    if (next.product) {
      const requestId = randomUUID();
      if (this.requests.size >= 1024) this.requests.delete(this.requests.keys().next().value);
      this.requests.set(requestId,{requestId,scope,sessionId:scope,kind:s.kind,path:s.path,uuid:s.uuid,
        versionId:s.versionId,taskId:s.taskId,mode:"discussion",type:"discussion",queryText:value,
        productContext:{title:next.product.current.title,instruction:instructionFor(s,next.product,value,route,this.schematicHost?.())},
        planReply:next !== s && next.product.current.index===s.product?.current.index && !(next.product.current.index===0 &&
          ['pending','revision'].includes(next.product.current.status)) ? next.message : undefined});
      startSkill(stageKey(next.product.current),'已分发阶段指令');
      return requestId;
    }
    if (
      !s.running &&
      ["none", "draft"].includes(s.kind) &&
      !/^(确认|开始|立即)生成/.test(value) &&
      (type === "create" || (s.stage === "proposal" && !["control","discussion","review"].includes(type) &&
        /使用|换成|改为|改成|调整为|不要|需要|增加|供电|显示|尺寸|预算|传感器|接口|锁定|[0-9]\s*(V|mm|寸|Ω)/i.test(value))) &&
      s.mode === "auto"
    ) {
      const next=s.stage==="proposal" ? reviseDraft(s.text,value) : value;
      if(next && next!==s.text)delete s.onlineParts;
      s.text=next ?? s.text;
      s.stage = "proposal";
      s.message =
        next===null ? "存在锁定项或多个匹配项，已保留原需求，请在需求卡中核对" :
        s.text.length > 4000 ? "需求过长，请精简至 4000 字以内后确认" : "请核对需求，确认后才会生成";
      this.save(s);
    }
    if (type === "control") {
      s.control = /^(取消|暂停)/.test(value)
        ? "cancel"
        : /^(继续|重试)/.test(value)
          ? "resume"
          : "status";
      this.save(s);
    }
    const requestId = randomUUID();
    if (this.requests.size >= 1024) this.requests.delete(this.requests.keys().next().value);
    const {mode, kind, path, uuid, versionId, taskId, modelId} = s;
    this.requests.set(requestId, {
      requestId, scope, sessionId: scope, mode, type, kind, path, uuid, queryText:value,
      projectId: uuid || path, versionId, taskId, modelId,
    });
    return requestId;
  }
  validate(r) {
    const s = this.state(r.scope);
    this.check(s);
    if (s.path !== r.path || s.kind !== r.kind || s.uuid !== r.uuid ||
        s.versionId !== r.versionId || s.taskId !== r.taskId)
      throw Error("会话绑定已改变，请重新发送");
    if (s.mode === "discussion") r.mode = "discussion";
    return s;
  }
  take(id, cfg) {
    const r = this.requests.get(id);
    this.requests.delete(id);
    if (!r) return { mode: "discussion", kind: "none" };
    const s = this.validate(r);
    r.modelId = cfg.id;
    if (!s.running && s.modelId !== cfg.id) {
      if (s.onlineParts) { delete s.onlineParts; s.message = "模型已更新，请重新预检"; }
      s.modelId = cfg.id;
      this.save(s);
    }
    return { ...r, kind: s.kind, mode: s.mode === "discussion" ? "discussion" : r.mode };
  }
  recordChange(turn, plan) {
    const s = this.state(turn.scope);
    s.change = { id: plan.id, changeCount: plan.changeCount, state: plan.state };
    this.save(s);
  }
  async action({ scope, action, text, mode, modelId, name, taskId, ref, code, token, command, content, index, intensity, destination,route,selectedStage }) {
    const s = this.state(scope, action === "home");
    if (action === "home" || action === "get") return s;
    if (action === 'board-preview') return boardPreview(s, token, command === 'summary', index)
    if(action==='pcb-simulation-preview'){
      const flow=s.product
      if(!flow || !s.projectFolder)return null
      const steps=[flow.current,...flow.accepted,...flow.history.map(row=>row.before)]
      if(!steps.some(step=>step.index===4 && step.evidence?.token===token) &&
        !(flow.current.index===4 && flow.token===token))return null
      return readBoardSimulation(s.projectFolder,token,true)
    }
    if(action==='review-stage'){
      this.check(s)
      const flow=s.product
      if(!flow || token!==flow.token || flow.current.status!=='review' || !s.projectFolder)
        throw Error('请打开当前待审查成果')
      const dir=join(s.projectFolder,'文档')
      if(lstatSync(dir).isSymbolicLink() || lstatSync(s.projectFolder).isSymbolicLink()) throw Error('工程目录异常')
      const {reviewStage}=await import(pathToFileURL(join(builtinEntry('review'),'scripts','review.mjs')).href)
      const finish=startSkill('review',flow.current.title+' v'+flow.current.revision)
      try {
        const live=flow.current.index>=1 ? await this.verifySchematic(s.uuid) : null
        const pcb=flow.current.index>=3 ? await this.reviewBoard() : null
        this.check(s)
        if(this.sessions.get(scope)?.product?.token!==token) throw Error('成果版本已更新，请重新审查')
        const review=reviewStage({flow,uuid:s.uuid,folder:s.projectFolder,live,pcb})
        const safeTitle=flow.current.title.replace(/[^一-鿿a-zA-Z0-9 ]/g,'')
        const name='工程审查-'+safeTitle+'-v'+flow.current.revision+'-'+review.checkedAt+'.md'
        const file=join(dir,name)
        writeFileSync(file,review.detail,{flag:'wx'})
        if(readFileSync(file,'utf8')!==review.detail) throw Error('审查报告回读失败')
        finish(review.verdict,'已回读审查报告','verified')
        return this.saveProduct(s,{...flow,current:{...flow.current,review:{...review,name}}})
      } catch(error) {
        finish('执行中断','待重新核对')
        throw error
      }
    }
    if (action === 'stage-entry') {
      const value=String(text || '').trim()
      const resolved=await resolveRoute(s,value,this.models,route,selectedStage)
      if(resolved?.choices)return resolved
      if(this.sessions.get(scope)?.product?.token!==s.product?.token)throw Error('阶段已变化，请重新发送')
      const next=this.productTurn(s,value,true,undefined,resolved).product?.current
      return {route:resolved,entry:next && next.index!==s.product?.current.index && next.status!=='closed' ? next.title : null}
    }
    if (action === 'preview-product') {
      const next = this.productTurn(s,String(text || '').trim(),true,intensity,route);
      return {...s,instruction:instructionFor(s,next.product,String(text),route,this.schematicHost?.())};
    }
    if (action === 'recognize-product') return this.productTurn(s, String(text || '').trim(),false,intensity,route);
    if(action==='submit-stage'){
      if(!s.product || token!==s.product.token || typeof content!=='string' ||
         !content.trimEnd().endsWith(submissionTag(s.product)))throw Error('这条成果属于其他阶段或版本')
      const {current}=s.product
      const summary=content.trimEnd().slice(0,-submissionTag(s.product).length).trim()
      if(!summary)throw Error('缺少阶段成果摘要')
      const title=current.index===1?'原理图':current.index===3?'PCB':current.title
      const prefix=current.index===0?(current.research?'我的建议':'方案草案'):title+'成果｜'
      content=summary.startsWith(prefix)?summary:prefix+' '+summary
      action='review-brief'
    }
    if (action === 'review-brief' && s.product?.token===token) {
      const {current} = s.product;
      const schematic = current.index===1 && /^\s*[*# ]*原理图成果[｜|]/.test(content)
      const simulation = current.index===2 && /^\s*[*# ]*原理图仿真成果[｜|]/.test(content)
      const pcb=current.index===3 && /^\s*[*# ]*PCB\s*成果[｜|]/i.test(content)
      const boardSim=current.index===4 && /^\s*[*# ]*PCB\s*仿真成果[｜|]/i.test(content)
      const delivery=['固件开发','结构设计','综合验证','整机交付'].includes(current.title) && content.trimStart().startsWith(current.title+'成果｜')
      if ((delivery || schematic || simulation || pcb || boardSim) && ['pending','revision'].includes(current.status)) {
        this.check(s);
        const finish=startSkill(stageKey(current),current.title+'成果复核')
        try {
          const evidence = current.index===8 ? publicationReport(s.projectFolder,token)
            : delivery ? await productReport(s.projectFolder,current.title) : boardSim ? readBoardSimulation(s.projectFolder,token) : simulation
            ? await runSheetSimulation(simulationBinding(s.product,s.projectFolder,s.uuid,this.schematicHost()),null,true)
            : pcb ? await this.reviewBoard() : await this.verifySchematic(s.uuid);
          if(boardSim && !evidence)throw Error('请先完成当前 PCB 仿真并保存结果')
          if(pcb && (!evidence.stats.pcbComponents || !evidence.stats.pcbNets || evidence.summary.errors))
            throw Error('请核对 PCB 器件、网络与规则检查结果后重新提交')
          let routing
          if(pcb && s.projectFolder){
            const snapshot=boardPreview(s,token,'geometry')
            if(!snapshot)throw Error('请重新保存并回读本轮 PCB，再提交成果')
            if(!Array.isArray(snapshot.Pad) || !snapshot.Pad.length || !snapshot.Line.some(line=>line.net))
              throw Error('请一并回读焊盘、铜线和过孔，供布线复核')
            const {reviewRoutingGeometry}=await import('./engineering.mjs')
            const {notes,details}=await reviewRoutingGeometry(snapshot)
            routing={notes,details}
          }
          if (this.sessions.get(scope)?.product?.token!==token) throw Error('阶段版本已变化，请重新核对')
          this.check(s);
          const next = changeStage(s.product,{token,command:'submit',content});
          next.current.runToken=token
          next.current.evidence = pcb ? {summary:evidence.summary,stats:evidence.stats,routing} : evidence;
          if(simulation) {
            const dir=join(s.projectFolder,'文档')
            if(lstatSync(dir).isSymbolicLink() || lstatSync(s.projectFolder).isSymbolicLink()) throw Error('文档目录异常')
            let file=join(dir,'原理图仿真-v'+next.current.revision+'.md')
            const report=next.current.result+'\n\n'+evidence.detail
            while(existsSync(file)){
              if(lstatSync(file).isFile() && readFileSync(file,'utf8')===report)break
              next.current.revision++
              file=join(dir,'原理图仿真-v'+next.current.revision+'.md')
            }
            if(!existsSync(file))writeFileSync(file,report,{flag:'wx'})
          }
          const saved=this.saveProduct(s,next)
          const validation=delivery ? '已读取报告正文' : boardSim ? '仿真输入与成果校验通过'
            : pcb ? 'PCB 回读通过' : simulation ? '波形复算通过' : '原理图回读通过'
          finish('已读取 v'+next.current.revision,validation,delivery?'partial':'verified')
          return saved
        } catch(error) {
          finish('执行中断','待重新核对')
          throw error
        }
      }
      if(current.index!==0 || !['pending','revision'].includes(current.status)) return s;
      this.check(s)
      if(!current.research && /^\s*[*# ]*方案草案/.test(content)){
        const next=changeStage(s.product,{token,command:'propose',content})
        if(s.projectFolder) next.current.researchNotes=readReport(reportPath(s.projectFolder,'方向调研',next.current.revision),true)
        return this.saveProduct(s,next)
      }
      if(!current.research || !/^\s*[*# ]*我的建议/.test(content))throw Error('请先完成方向草案并确认方向')
      const next = changeStage(s.product,{token,command:'submit',content})
      const finish=startSkill('requirements','需求报告复核')
      try {
        next.current.brief=readReport(reportPath(s.projectFolder,'需求分析',next.current.revision),false)
        delete next.current.restoredFrom
        const saved=this.saveProduct(s,next)
        finish('已读取 v'+next.current.revision,'报告结构通过','partial')
        return saved
      } catch(error) {
        finish('执行中断','待重新核对')
        throw error
      }
    }
    if (s.product) {
      this.check(s);
      if (action !== "product") throw Error("请在当前阶段审查成果");
      if(s.product.current.index===0 && command==='restoreReport'){
        const next=changeStage(s.product,{token,command,index})
        const file=reportPath(s.projectFolder,'需求分析',next.current.revision)
        if(!existsSync(file))writeFileSync(file,next.current.brief,{flag:'wx'})
        else if(lstatSync(file).isSymbolicLink() || readFileSync(file,'utf8')!==next.current.brief)
          throw Error('同名版本已存在，请先核对文档')
        return this.saveProduct(s,next)
      }
      if(s.product.current.index===8 && command==='submit')throw Error('请先核验整机产品资料')
      if(s.product.current.index===0 && ['submit','propose'].includes(command))throw Error('请通过需求分析报告提交审查')
      if (s.product.current.index===1 && command==='submit') throw Error('原理图需现场回读后送审')
      if (s.product.current.index===3 && command==='submit') throw Error('PCB 需回读并复核走线后送审')
      if (s.product.current.index===2 && command==='submit') throw Error('原理图仿真需复算后送审')
      const next=changeStage(checkQueue(s.product,s.projectFolder),{token,command,content,index,destination})
      return this.saveProduct(s,next.current.index!==s.product.current.index
        ? withIntensity(next,intensity) : next);
    }
    if (
      action === "save" &&
      !s.running &&
      ["proposal", "failed", "cancelled", "interrupted"].includes(s.stage) &&
      typeof text === "string" &&
      text.length <= 4000
    ) {
      if (s.previewOnly && s.text !== text) s.message = "需求已更新，请重新预检";
      if (s.text !== text) delete s.onlineParts;
      s.text = text;
      this.save(s);
      return s;
    }
    if (action === "cancel") {
      if (
        !s.running ||
        this.active?.taskId !== taskId ||
        taskId !== s.taskId ||
        s.stage === "switching"
      )
        throw Error("任务已结束或正在发布");
      this.active.controller.abort();
      return s;
    }
    if (s.running) throw Error("当前会话正在生成");
    if (action === "choose-part" || action === "approve-parts") {
      const list = s.onlineParts;
      if (!list || list.stale || s.kind !== "none" || s.mode !== "auto" || s.stage !== "proposal" ||
          taskId !== s.taskId || list.taskId !== taskId || modelId !== list.modelId ||
          s.text !== text || list.text !== text || list.name !== name?.trim())
        throw Error("需求或预检已变化，请重新预检");
      if (action === "choose-part") {
        const item = list.items.find(row => row.id === ref);
        if (item?.candidates?.filter(c => c.code === code).length !== 1)
          throw Error("所选料号不在该位号的候选中");
        s.onlineParts = {...list, items:list.items.map(row=>row===item ? {...row,choice:code} : row)};
        delete s.onlineParts.approved;
        delete s.onlineParts.pinEvidence;
        s.message = "已更新器件选择，请核对后确认清单";
      } else {
        if (!list.items.length || list.items.some(row => row.reason ||
          row.candidates?.filter(c => c.code === row.choice).length !== 1))
          throw Error("仍有未核实的器件，请先补全清单");
        const pinEvidence=await this.verifyParts?.(list);
        if (s.onlineParts !== list || s.mode !== "auto" || s.stage !== "proposal")
          throw Error("预检已更新，请重新确认");
        await this.audit.append({type:"wish.parts.approved",taskId,transactionId:scope,
          details:{pinEvidence,parts:list.items.map(row=>[row.id,row.choice])}});
        if (s.onlineParts !== list || s.mode !== "auto" || s.stage !== "proposal")
          throw Error("预检已更新，请重新确认");
        list.pinEvidence=pinEvidence;
        list.approved = true;
        s.message = pinEvidence ? "已核对 "+pinEvidence.length+" 个器件的库引脚和焊盘，尚未创建工程" : "器件清单已确认，尚未创建工程";
      }
      this.save(s);
      return s;
    }
    if (action === "mode" && ["auto", "discussion"].includes(mode)) {
      s.mode = mode;
      this.save(s);
      return s;
    }
    if (action === "edit" && s.mode === "auto" && ["none", "draft"].includes(s.kind)) {
      s.stage = "proposal";
      s.message = "确认后才会生成工程";
      this.save(s);
      return s;
    }
    if (action === "dismiss") {
      delete s.onlineParts;
      s.stage = "idle";
      s.message = "";
      this.save(s);
      return s;
    }
    const recovering = action === "recover-online";
    if (recovering && (!this.onlineRecover || !s.onlineWrite?.uuid || !s.onlineWrite.list?.approved ||
        s.kind !== "none" || s.mode !== "auto" || taskId !== s.taskId ||
        s.onlineWrite.list.text !== s.text || text !== s.text))
      throw Error("无法恢复，请核对原需求与生成记录");
    const online = recovering || action === "generate-online";
    const list = s.onlineParts;
    if (online && !recovering && (!this.onlineGenerate || !list?.approved || list.stale || s.onlineWrite || s.kind !== "none" ||
        s.stage !== "proposal" || taskId !== list.taskId || taskId !== s.taskId ||
        modelId !== list.modelId || s.text !== text || text !== list.text || !list.name ||
        name?.trim() !== list.name || list.name.length > 100))
      throw Error("请核对云端工程与已确认清单，禁止重复创建");
    if (
      !(online || action === "confirm" || (action === "preview-online" && s.kind === "none")) ||
      s.mode !== "auto" ||
      !["none", "draft"].includes(s.kind) ||
      !["proposal", "failed", "cancelled", "interrupted"].includes(s.stage)
    )
      throw Error("当前状态不允许生成");
    this.check(s);
    if (this.active) throw Error("另一个生成任务正在运行");
    if (typeof text !== "string" || !text.trim() || text.length > 4000)
      throw Error("请填写 1 到 4000 字的需求");
    const cfg = this.models().find((m) => m.id === modelId && m.enabled !== false);
    const previewOnly = action === "preview-online";
    const previous = previewOnly && list && list.modelId === modelId &&
      list.name === (name?.trim() || "在线预检") && list.text === text.trim() ? list : null;
    if (previous) s.onlineParts = {...previous, approved:false, stale:true};
    else if (!online) delete s.onlineParts;
    Object.assign(s, {
      previewOnly,
      text: text.trim(),
      modelId: recovering ? s.onlineWrite.list.modelId : modelId,
      taskId: randomUUID(),
      stage: "starting",
      running: true,
      message: "正在准备工程",
    });
    const controller = new AbortController();
    this.active = { taskId: s.taskId, controller };
    const initial = this.current();
    const log = (type) =>
      this.audit.append({
        type: "wish." + type,
        taskId: s.taskId,
        transactionId: scope,
        details: { projectId: s.uuid || s.onlineWrite?.uuid, versionId: s.versionId },
        state: s.stage,
        projectName: s.project,
      });
    try {
      this.save(s);
      await log(recovering ? "recovery.started" : previewOnly ? "preview.started" : "started");
      if (!recovering && !cfg) throw Error("请在模型设置中启用模型并重新选择");
      await this.ready();
      this.check(s);
      controller.signal.throwIfAborted();
      if (s.kind === "none" && !online) {
        const unchanged = () => {
          controller.signal.throwIfAborted();
          const current = this.current();
          if (initial.path !== current.path || initial.uuid !== current.uuid)
            throw Error("工程已切换，请重新确认生成");
        };
        unchanged();
        if (previewOnly) {
          if (!this.onlineLookup) throw Error("未连接在线器件库");
          const { plan, prepared, preview } = await this.wish.prepareOnlineWish(cfg, s.text, name?.trim() || "在线预检", {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(420000)]),
            invoke: this.onlineLookup,
            onProgress: ({ stage, message }) => {
              s.stage = stage;
              s.message = message;
              this.save(s);
            },
          });
          controller.signal.throwIfAborted();
          let simulation;
          if (plan.proposal?.request && this.simulate) {
            s.message = "正用 ngspice 核对推荐方案";
            this.save(s);
            simulation = await previewSimulation(this.simulate, plan.proposal.request);
            controller.signal.throwIfAborted();
          }
          s.onlineParts = {
            simulation,
            name: name?.trim() || "在线预检", taskId:s.taskId, modelId, text:s.text, plan,
            parts:prepared?.skeleton?.parts, schematic:prepared?.skeleton?.sch,
            items: preview.items.map(row => {
              const prior = previous?.items.find(item => item.id === row.id);
              const old = prior?.candidates?.find(c => c.code === prior.choice);
              if (!old) return {...row, choice:row.candidates?.[0]?.code};
              const match = row.candidates?.find(c => ["code","uuid","symbol","footprint","packageName"]
                .every(key => c[key] === old[key]));
              return {...row, choice:match?.code, priorCode:match ? undefined : old.code};
            }),
          };
          const rows = preview.items.map(item => item.id + " " + (item.reason ||
            item.candidates.length + " 个候选（含 " + item.candidates[0].code + "）"));
          s.stage = "proposal";
          s.message = "在线预检 " + plan.recipe + " · " + rows.join("，") +
            (preview.unresolved.length ? "。缺项待核实。" : "。待核对引脚。") + "未创建工程。";
          await log(preview.unresolved.length ? "preview.unresolved" : "preview.resolved");
          return s;
        }
        const draft = await this.wish.createDraft(name, unchanged);
        Object.assign(s, {
          path: draft.path,
          kind: "draft",
          project: draft.name,
          uuid: draft.uuid,
          versionId: draft.draftId,
        });
        this.save(s);
        await log("bound");
      }
      controller.signal.throwIfAborted();
      this.check(s);
      const result = recovering ? await this.onlineRecover(s.onlineWrite,controller.signal) :
        online ? await this.onlineGenerate(list, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(600000)]),
        progress: (stage,message) => { Object.assign(s,{stage,message}); this.save(s); },
        checkpoint: write => { s.onlineWrite = {...write,list:structuredClone(list)}; this.save(s); },
      }) : await this.wish.generate(cfg, s.text, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(420000)]),
        onProgress: ({ stage, message }) => {
          if (stage === "generated" || stage === "failed") return;
          s.stage = stage;
          s.message = message;
          this.save(s);
        },
      });
      if (recovering && (result.uuid !== s.onlineWrite.uuid || !result.report?.matched))
        throw Error("工程回读结果未通过，保留中断记录");
      Object.assign(s, {
        kind: "existing",
        project: result.projectName,
        path: result.path,
        uuid: result.uuid,
        versionId: online ? result.uuid : s.taskId,
        ...(online ? {assembly:result.report} : {}),
        stage: "generated",
        message: result.message,
      });
      this.save(s);
      try {
        this.onGenerated?.(s, online ? (recovering ? s.onlineWrite.list : list) : undefined);
      } catch (error) {
        s.message += " 需求记录保存失败，已保留原对话：" + error.message;
      }
      await log("bound");
      await log(recovering ? "recovery.verified" : "generated");
    } catch (error) {
      if (s.stage === "generated") throw error;
      s.stage = controller.signal.aborted ? "cancelled" : "failed";
      s.message = controller.signal.aborted ? (previewOnly ? "在线预检已取消，未创建工程" : "已取消，继续时将从草稿重新构建") : error.message;
      if (online) s.message = (controller.signal.aborted ? "在线生成已取消" : error.message) +
        (s.onlineWrite ? "。请核对云端工程「" + s.onlineWrite.name + "」，勿重复创建" : "。请重新预检");
      await log(previewOnly ? "preview." + s.stage : s.stage);
    } finally {
      this.active = null;
      s.running = false;
      this.save(s);
    }
    return s;
  }
}

export async function previewSimulation(simulate, request) {
  try {
    const {id, verified, measured, error, status} = await simulate(request);
    const summary = !measured ? error?.message || status :
      request.analysis === "divider-dc" ? "输出 "+measured.vout+" V" :
      request.frequency.toFixed(2)+" Hz，增益 "+measured.magnitude.toFixed(4)+"，相位 "+measured.phaseDegrees.toFixed(2)+"°";
    return {id, verified, summary};
  } catch (error) {
    return {verified:false, summary:error.message};
  }
}
