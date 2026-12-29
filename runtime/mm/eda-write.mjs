import { existsSync } from "node:fs";
import { invoke } from "./eda.mjs";

const READY_SOURCE = `
const project=await eda.dmt_Project.getCurrentProjectInfo?.()
const pages=await eda.dmt_Schematic.getAllSchematicPagesInfo?.()
const pcbs=await eda.dmt_Pcb.getAllPcbsInfo?.()
return {
  ready:Boolean(project?.uuid && ((pages?.length||0)>0 || (pcbs?.length||0)>0)),
  project:project?.friendlyName||project?.name||"",
}
`;

const INSPECT_SOURCE = `
const number=(fn)=> {
  try {
    const value=fn?.()
    return typeof value==="number"&&Number.isFinite(value)?value:null
  } catch { return null }
}
const component=(item)=>({
  primitiveId:String(item.getState_PrimitiveId?.()||""),
  ref:String(item.getState_Designator?.()||""),
  name:String(item.getState_Name?.()??""),
  manufacturerId:String(item.getState_ManufacturerId?.()??""),
  footprint:String(item.getState_Footprint?.()?.name??""),
  x:number(()=>item.getState_X?.()),
  y:number(()=>item.getState_Y?.()),
  rotation:number(()=>item.getState_Rotation?.())??0,
  rotationKnown:number(()=>item.getState_Rotation?.())!==null,
})
const project=await eda.dmt_Project.getCurrentProjectInfo()
if(!project?.uuid)throw Error("MM_NO_PROJECT")
const pages=await eda.dmt_Schematic.getAllSchematicPagesInfo()
const pcbs=await eda.dmt_Pcb.getAllPcbsInfo()
const schematics=[]
for(const page of pages||[]) {
  await eda.dmt_EditorControl.openDocument(page.uuid)
  const ready=await eda.dmt_EditorControl.waitForDocumentReady(page.uuid,30000)
  if(!ready)throw Error("MM_DOC_NOT_READY")
  const items=await eda.sch_PrimitiveComponent.getAll()
  schematics.push({
    uuid:page.uuid,
    name:page.name||"",
    components:(items||[]).map(component).filter((item)=>item.ref),
  })
}
const boards=[]
for(const pcb of pcbs||[]) {
  await eda.dmt_EditorControl.openDocument(pcb.uuid)
  const ready=await eda.dmt_EditorControl.waitForDocumentReady(pcb.uuid,30000)
  if(!ready)throw Error("MM_DOC_NOT_READY")
  const items=await eda.pcb_PrimitiveComponent.getAll()
  const nets=await eda.pcb_Net.getAllNetName()
  const components=[]
  for(const item of items||[]){
    const view=component(item)
    if(!view.ref)continue
    try{
      const pads=await item.getAllPins()
      view.pins=pads.map(p=>[String(p.getState_PadNumber()??""),String(p.getState_Net()??"")]).sort()
    }catch{}
    components.push(view)
  }
  let outline=[]
  try{
    outline=(await eda.pcb_PrimitivePolyline.getAll()).filter(x=>x.getState_Layer()===11)
      .map(x=>JSON.stringify(x.getState_Polygon().getSource())).filter(x=>x&&x!=="[]").sort()
  }catch{}
  boards.push({
    uuid:pcb.uuid,
    name:pcb.name||"",
    components,outline,
    nets:(nets||[]).map(String),
  })
}
return {
  project:project.friendlyName||project.name||"",
  uuid:String(project.uuid),
  schematics,
  pcbs:boards,
}
`;

const TARGET_SOURCE = `
const args=__CLI__.args
const page=String(args.target?.documentUuid||"")
if(!page)throw Error("MM_NO_TARGET")
const opened=await eda.dmt_EditorControl.openDocument(page)
const documentId=opened||page
const ready=await eda.dmt_EditorControl.waitForDocumentReady(documentId,30000)
if(!ready)throw Error("MM_DOC_NOT_READY")
const items=args.target.documentType==="原理图"
  ? await eda.sch_PrimitiveComponent.getAll()
  : await eda.pcb_PrimitiveComponent.getAll()
const matches=(items||[]).filter((item)=>
  String(item.getState_Designator?.()||"").toUpperCase()===String(args.target.ref||"").toUpperCase()
)
if(matches.length!==1)throw Error(matches.length?"MM_TARGET_DUPLICATED":"MM_TARGET_NOT_FOUND")
const item=matches[0]
const number=(fn)=> {
  try {
    const value=fn?.()
    return typeof value==="number"&&Number.isFinite(value)?value:null
  } catch { return null }
}
return {
  primitiveId:String(item.getState_PrimitiveId?.()||""),
  ref:String(item.getState_Designator?.()||""),
  name:String(item.getState_Name?.()??""),
  manufacturerId:String(item.getState_ManufacturerId?.()??""),
  footprint:String(item.getState_Footprint?.()?.name??""),
  x:number(()=>item.getState_X?.()),
  y:number(()=>item.getState_Y?.()),
  rotation:number(()=>item.getState_Rotation?.())??0,
}
`;

const STANDARDIZE_VALUES_SOURCE = `
const args=__CLI__.args
let project=await eda.dmt_Project.getCurrentProjectInfo()
for(let i=0;!project?.uuid&&i<40;i++){
  await new Promise(resolve=>setTimeout(resolve,500))
  project=await eda.dmt_Project.getCurrentProjectInfo()
}
if(!project?.uuid)throw Error("MM_NO_PROJECT")
const base={
  projectId:project.uuid,
  schematicName:String(args.schematicName||"Schematic1"),
  pageName:String(args.pageName||"P1"),
  branchUuid:"",
}
const values=[]
for(const item of args.updates||[]){
  const ref=String(item?.ref||"")
  const value=String(item?.value||"")
  if(!ref||!value)throw Error("MM_VALUE_PARAM")
  const found=await eda.sch_SourcePrimitiveComponent.get({...base,designator:ref})
  if(!found?.ok||!found.value?.primitiveId)throw Error("MM_VALUE_TARGET:"+ref+":"+JSON.stringify(found?.error||null))
  const primitiveId=String(found.value.primitiveId)
  const updated=await eda.sch_SourcePrimitiveComponent.update({
    ...base,
    primitiveId,
    properties:{Name:value},
  })
  if(!updated?.ok)throw Error("MM_VALUE_UPDATE:"+ref+":"+JSON.stringify(updated?.error||null))
  const after=await eda.sch_SourcePrimitiveComponent.get({...base,primitiveId})
  const actual=String(after?.value?.properties?.Name??"")
  if(!after?.ok||actual!==value)throw Error("MM_VALUE_READBACK:"+ref+":"+actual)
  values.push({ref,value:actual,primitiveId})
}
await eda.sch_Document.save().catch(()=>false)
return {values}
`;

const APPLY_SOURCE = `
const args=__CLI__.args
const operation=args.operation||{}
const target=args.target||{}
const documentUuid=String(target.documentUuid||"")
if(!documentUuid)throw Error("MM_NO_TARGET")
const opened=await eda.dmt_EditorControl.openDocument(documentUuid)
const documentId=opened||documentUuid
const ready=await eda.dmt_EditorControl.waitForDocumentReady(documentId,30000)
if(!ready)throw Error("MM_DOC_NOT_READY")
const schematic=operation.kind==="schematic.setComponentName"
const items=schematic
  ? await eda.sch_PrimitiveComponent.getAll()
  : await eda.pcb_PrimitiveComponent.getAll()
const matches=(items||[]).filter((item)=>
  String(item.getState_Designator?.()||"").toUpperCase()===String(operation.ref||"").toUpperCase()
)
if(matches.length!==1)throw Error(matches.length?"MM_TARGET_DUPLICATED":"MM_TARGET_NOT_FOUND")
const item=matches[0]
const id=String(item.getState_PrimitiveId?.()||"")
if(target.primitiveId && id!==String(target.primitiveId))throw Error("MM_TARGET_CHANGED")
let result
if(schematic) {
  const current=String(item.getState_Name?.()??"")
  if(current!==operation.expected)throw Error("MM_TARGET_CHANGED")
  result=await eda.sch_PrimitiveComponent.modify(id,{name:operation.value})
  if(result===false)throw Error("MM_MODIFY_FAILED")
  const saved=await eda.sch_Document.save()
  if(!saved)throw Error("MM_SAVE_FAILED")
} else {
  const beforeX=Number(item.getState_X?.())
  const beforeY=Number(item.getState_Y?.())
  if(!Number.isFinite(beforeX)||!Number.isFinite(beforeY))throw Error("MM_TARGET_CHANGED")
  result=await eda.pcb_PrimitiveComponent.modify(id,{
    x:beforeX+Number(operation.dx),
    y:beforeY+Number(operation.dy),
  })
  if(result===false)throw Error("MM_MODIFY_FAILED")
  const saved=await eda.pcb_Document.save(documentUuid)
  if(!saved)throw Error("MM_SAVE_FAILED")
}
return {modified:true,primitiveId:id,kind:operation.kind}
`;

function normalizeError(error) {
  const text = String(error?.message || error || "");
  const known = [
    ["MM_NO_PROJECT", "工作副本中没有可读取的工程"],
    ["MM_DOC_NOT_READY", "工作副本中的文档未能就绪"],
    ["MM_TARGET_NOT_FOUND", "工作副本中找不到目标器件"],
    ["MM_TARGET_DUPLICATED", "目标器件位号不唯一"],
    ["MM_TARGET_CHANGED", "目标器件在计划后发生变化，请重新生成计划"],
    ["MM_MODIFY_FAILED", "嘉立创 EDA 拒绝了器件修改"],
    ["MM_SAVE_FAILED", "嘉立创 EDA 未能保存工作副本"],
  ];
  for (const [code, message] of known) {
    if (text.includes(code)) {
      const error = Error(message);
      error.code = code;
      throw error;
    }
  }
  throw error;
}

function sessionIdFrom(value) {
  return typeof value?.sessionId === "string" || typeof value?.sessionId === "number"
    ? String(value.sessionId)
    : "";
}

export class EasyEdaMutationAdapter {
  constructor(getExecutable, run = invoke, reader = null) {
    this.reader = reader;
    this.getExecutable = getExecutable;
    this.run = run;
    this.version = "";
  }

  async executable() {
    const executable = this.getExecutable();
    if (!executable || !existsSync(executable)) {
      throw Error("未检测到嘉立创 EDA 专业版，无法验证工程副本");
    }
    if (!this.version) {
      this.version = String((await this.run(executable, ["--help"])) || "");
    }
    return executable;
  }

  async openReady(executable, path, onSession) {
    const opened = await this.run(
      executable,
      ["open", "--headless", "true", "--path", path],
      90000,
    );
    const sessionId = sessionIdFrom(opened);
    if (!sessionId) throw Error("嘉立创 EDA 未返回专用工作副本会话");
    await onSession?.(sessionId);
    const deadline = Date.now() + 90000;
    let lastError;
    while (Date.now() < deadline) {
      try {
        const probe = await this.run(
          executable,
          [
            "invoke",
            "--session",
            sessionId,
            "--timeout",
            "20000",
            "--code",
            READY_SOURCE,
          ],
          30000,
        );
        if (probe?.ready) return sessionId;
      } catch (error) {
        lastError = error;
      }
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    throw lastError || Error("工作副本加载超时");
  }

  async closeSession(sessionId) {
    if (!sessionId) return;
    const executable = await this.executable();
    try {
      await this.run(
        executable,
        ["session", "close", "--session", String(sessionId), "--destroy"],
        30000,
      );
    } catch {}
  }

  standardizeSchematicValues(path, { schematicName, pageName, updates }) {
    return this.inSession(
      path,
      STANDARDIZE_VALUES_SOURCE,
      { schematicName, pageName, updates },
      null,
      60000,
    );
  }

  async inSession(path, source, args, onSession, timeout = 60000) {
    const executable = await this.executable();
    let sessionId = "";
    try {
      sessionId = await this.openReady(executable, path, async (id) => {
        sessionId = id;
        await onSession?.(id);
      });
      return await this.run(
        executable,
        [
          "invoke",
          "--session",
          sessionId,
          "--timeout",
          String(timeout),
          "--args",
          JSON.stringify(args),
          "--code",
          source,
        ],
        timeout + 30000,
      );
    } catch (error) {
      normalizeError(error);
    } finally {
      if (sessionId) {
        await this.closeSession(sessionId);
        await onSession?.("");
      }
    }
  }

  inspectProject(path, onSession) {
    if (!path && (!this.reader?.selected || this.reader.status().path || onSession))
      throw Error("请先连接全在线工程，无法回读锁定对象");
    // The active project already owns an EDA session. A second open can stall
    // waiting on the same project lock. Never close the borrowed session.
    if (!onSession && this.reader?.selected && this.reader.status().path === path) {
      const selected = this.reader.selected;
      return this.reader.exclusive(async () => {
        if (selected !== this.reader.selected || this.reader.status().path !== path)
          throw Error("工程已切换，请重新检查");
        const result = await this.run(await this.executable(), [
          "invoke", "--session", selected, "--timeout", "90000", "--code", INSPECT_SOURCE,
        ], 120000);
        if (selected !== this.reader.selected || this.reader.status().path !== path)
          throw Error("工程已切换，请重新检查");
        return result;
      });
    }
    return this.inSession(path, INSPECT_SOURCE, {}, onSession, 90000);
  }

  async readTarget(path, target, onSession) {
    return this.inSession(path, TARGET_SOURCE, { target }, onSession, 60000);
  }

  async applyOperation(path, operation, target, onSession) {
    return this.inSession(
      path,
      APPLY_SOURCE,
      { operation, target },
      onSession,
      90000,
    );
  }
}
