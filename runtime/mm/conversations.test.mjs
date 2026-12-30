import { Conversations } from "./conversations.mjs";
import { AuditLog } from "./audit.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "mm-chat-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  let project = { kind: "existing", path: "A.eprj3", uuid: "a" };
  const events = [];
  const audit = new AuditLog({ directory: root });
  const wish = {};
  const cfg = { id: "model" };
  const open = () =>
    new Conversations({
      file: join(root, "chat.json"),
      wish,
      models: () => [cfg],
      audit,
      current: () => project,
      notify: (e) => events.push(e),
      ready: async () => {},
    });
  const switchTo = (p) => {
    project = p;
  };
  return { open, switchTo, wish, audit, cfg, events };
}
const scope = "agent-session:1";
const confirm = {
  scope,
  action: "confirm",
  name: "开发板",
  text: "设计一个分压器",
  modelId: "model",
};
test("home discussion cannot invoke a write, project binding survives restart", async (t) => {
  const { open, wish, switchTo, audit } = await setup(t);
  const chat = open();
  await chat.action({ scope, action: "home" });
  chat.prepare(scope, "什么是电阻？");
  assert.equal(chat.state(scope).stage, "idle");
  chat.prepare(scope, "设计一个分压器");
  assert.equal(chat.state(scope).stage, "proposal");
  await chat.action({ scope, action: "mode", mode: "discussion" });
  await assert.rejects(chat.action(confirm), /不允许/);
  await chat.action({ scope, action: "mode", mode: "auto" });
  wish.createDraft = async () => {
    const draft = { kind: "draft", path: "draft.eprj3", uuid: "d" };
    switchTo(draft);
    return draft;
  };
  wish.generate = async (cfg, text, { onProgress }) => {
    assert.equal(text, confirm.text);
    onProgress({ stage: "building", message: "正在构建" });
    switchTo({ kind: "existing", path: "B.eprj3", uuid: "b" });
    return { path: "new.eprj3", uuid: "n", projectName: "开发板" };
  };
  await chat.action(confirm);
  const after = open();
  assert.equal(after.state(scope).path, "new.eprj3");
  assert.equal(after.state(scope).text, confirm.text);
  assert.throws(() => after.prepare(scope, "修改 R1"), /切回/);
  assert.deepEqual(
    (await audit.list()).map((x) => x.type),
    ["wish.started", "wish.bound", "wish.bound", "wish.generated"],
  );
});
test("turn permissions expire after use and reject a changed project", async (t) => {
  const { open, switchTo, cfg } = await setup(t);
  const chat = open();
  const change = chat.prepare(scope, "修改 R1");
  await chat.action({ scope, action: "mode", mode: "discussion" });
  assert.equal(chat.take(change, cfg).mode, "discussion");
  assert.equal(chat.take(change, cfg).kind, "none");
  const query = chat.prepare(scope, "查看引脚");
  switchTo({ kind: "existing", path: "B.eprj3", uuid: "b" });
  assert.throws(() => chat.take(query, cfg), /切回/);
  await assert.rejects(chat.action(confirm), /不允许/);
});
test("cancellation is scoped and retry reuses the same draft", async (t) => {
  const { open, wish, switchTo } = await setup(t);
  switchTo({ kind: "draft", path: "local.eprj3", uuid: "d" });
  const c = open();
  c.prepare(scope, confirm.text);
  const ready = Promise.withResolvers();
  wish.generate = async (_cfg, _text, { signal }) => {
    ready.resolve();
    return new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason)),
    );
  };
  const pending = c.action(confirm);
  await ready.promise;
  assert.equal(open().state(scope).stage, "interrupted");
  await assert.rejects(c.action({ scope, action: "cancel", taskId: "wrong" }));
  await c.action({ scope, action: "cancel", taskId: c.state(scope).taskId });
  assert.equal((await pending).stage, "cancelled");
  wish.generate = async () => {
    throw Error("模型离线");
  };
  assert.equal((await c.action(confirm)).stage, "failed");
  assert.equal(c.state(scope).path, "local.eprj3");
  assert.equal(c.state(scope).text, confirm.text);
});
test("identical prompts have isolated one-use contexts", async t => {
  const {open,cfg} = await setup(t);
  const chat = open();
  const a = chat.prepare(scope, "查看引脚");
  const b = chat.prepare("agent-session:2", "查看引脚");
  assert.notEqual(a,b);
  assert.equal(chat.take(b,cfg).sessionId,"agent-session:2");
  const turn = chat.take(a,cfg);
  assert.equal(turn.sessionId,scope);
  chat.state(scope).versionId = "new";
  assert.throws(()=>chat.validate(turn), /绑定/);
  assert.equal(chat.take(a,cfg).kind,"none");
});

test("follow-up requirements survive confirmation prompt", async t => {
  const chat = (await setup(t)).open();
  await chat.action({scope, action:"home"});
  const inputs = ["我想做一个桌面温湿度计","使用 USB 供电，OLED 显示，不需要联网","传感器换成 SHT30"];
  for (const text of [...inputs,"确认生成"]) chat.prepare(scope,text);
  assert.equal(chat.state(scope).text,inputs.join("\n"));
});

test("gateway strips request tags from history and rejects ambiguous messages", async t => {
  const {extractRequestId} = await import("./model.mjs");
  const chat = (await setup(t)).open();
  const id = chat.prepare(scope, "查看引脚");
  const tag = String.fromCodePoint(0xe0001, ...Array.from(id,c=>0xe0000+c.charCodeAt(0)),0xe007f);
  const messages = [
    {role:"user", content:"之前"+tag},
    {role:"user", content:[{type:"text",text:"改写后的问题"+tag}]},
  ];
  assert.equal(extractRequestId(messages), id);
  assert.equal(messages[0].content,"之前");
  assert.equal(messages[1].content[0].text,"改写后的问题");
  assert.equal(extractRequestId([{role:"user",content:tag+tag}]),undefined);
});

test("online preview survives restart, invalidates edits and never falls back to draft creation",async t=>{
 const {open,wish}=await setup(t)
 const chat=open()
 await chat.action({scope,action:"home"})
 chat.prepare(scope,confirm.text)
 const request={...confirm,action:"preview-online"}
 let drafts=0
 wish.createDraft=()=>{drafts++}
 const lookup=async()=>[]
 chat.onlineLookup=lookup
 wish.prepareOnlineWish=async(cfg,text,name,opts)=>{
  assert.equal(opts.invoke,lookup)
  return {plan:{recipe:"divider"},preview:{items:[{id:"TP1",reason:"封装未核实"}],unresolved:["TP1"]}}
 }
 const state=await chat.action(request)
 assert.equal(state.kind,"none")
 assert.equal(state.stage,"proposal")
 assert.match(open().state(scope).message,/TP1/)
 await chat.action({scope,action:"save",text:"修改参数"})
 assert.doesNotMatch(state.message,/TP1/)
 chat.onlineLookup=null
 assert.equal((await chat.action(request)).stage,"failed")
 await chat.action({scope,action:"mode",mode:"discussion"})
 await assert.rejects(chat.action(request),/不允许/)
 assert.equal(drafts,0)
})
test("online preview cancellation preserves the original request",async t=>{
 const {open,wish}=await setup(t)
 const chat=open()
 await chat.action({scope,action:"home"})
 chat.prepare(scope,confirm.text)
 chat.onlineLookup=async()=>[]
 const started=Promise.withResolvers()
 wish.prepareOnlineWish=async(cfg,text,name,{signal})=>{
  started.resolve()
  return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}))
 }
 const result=chat.action({...confirm,action:"preview-online"})
 await started.promise
 await chat.action({scope,action:"cancel",taskId:chat.state(scope).taskId})
 assert.equal((await result).stage,"cancelled")
 assert.equal(open().state(scope).text,confirm.text)
 assert.equal(open().state(scope).kind,"none")
})

test("part approvals are bound to exact proposal, candidate, task, model and project name",async t=>{
 const {open,wish}=await setup(t)
 const chat=open()
 await chat.action({scope,action:"home"})
 chat.prepare(scope,confirm.text)
 chat.onlineLookup=async()=>[]
 wish.prepareOnlineWish=async()=>({plan:{recipe:"divider"},preview:{items:[
  {id:"R1",candidates:[{code:"C1"},{code:"C2"}]}
 ],unresolved:[]}})
 const s=await chat.action({...confirm,action:"preview-online"})
 const approve={...confirm,action:"approve-parts",taskId:s.taskId}
 const choose={...approve,action:"choose-part",ref:"R1",code:"C2"}
 for(const bad of [{modelId:"bad"},{text:"other"},{taskId:"old"},{name:"other"}])
  await assert.rejects(chat.action({...approve,...bad}),/重新预检/)
 await assert.rejects(chat.action({...choose,code:"C3"}),/候选/)
 await chat.action(choose)
 await chat.action(approve)
 const saved=open().state(scope)
 assert.equal(saved.onlineParts.approved,true)
 assert.equal(saved.onlineParts.items[0].choice,"C2")
 await chat.action({...choose,code:"C1"})
 assert.equal(s.onlineParts.approved,undefined)
 chat.prepare(scope,"改成 20kΩ")
 assert.equal(s.onlineParts,undefined)
 await assert.rejects(chat.action(approve),/重新预检/)
})

test("online creation binds the verified UUID and never replays an uncertain create after restart",async t=>{
 for(const fail of [false,true]){
  const {open,wish}=await setup(t)
  const chat=open()
  await chat.action({scope,action:"home"})
  chat.prepare(scope,confirm.text)
  chat.onlineLookup=async()=>[]
  wish.prepareOnlineWish=async()=>({plan:{recipe:"divider"},preview:{items:[
   {id:"R1",candidates:[{code:"C1"}]}
  ],unresolved:[]}})
  let calls=0
  chat.onlineGenerate=async(list,{checkpoint})=>{
   assert.ok(list.approved)
   calls++
   checkpoint({name:list.name,stage:"creating"})
   if(fail)throw Error("CLI 超时")
   checkpoint({name:list.name,stage:"pcb",uuid:"cloud"})
   return {uuid:"cloud",projectName:list.name,path:"",report:{matched:true},message:"已核对"}
  }
  const s=await chat.action({...confirm,action:"preview-online"})
  const request={...confirm,action:"generate-online",taskId:s.taskId}
  await assert.rejects(chat.action(request),/已确认清单/)
  await chat.action({...request,action:"approve-parts"})
  await chat.action(request)
  const again=open()
  again.onlineGenerate=chat.onlineGenerate
  const saved=again.state(scope)
  assert.equal(saved.stage,fail?"failed":"generated")
  if(fail)assert.match(saved.message,/勿重复创建/)
  else assert.equal(saved.versionId,"cloud")
  await assert.rejects(again.action(request),/禁止重复创建/)
  assert.equal(calls,1)
 }
})

test("rechecking after model loss keeps choices read-only and refuses changed device identities",async t=>{
 const {open,wish}=await setup(t)
 const chat=open()
 await chat.action({scope,action:"home"})
 chat.prepare(scope,confirm.text)
 chat.onlineLookup=async()=>[]
 const request={...confirm,action:"preview-online"}
 let identity="u"
 const preview=async()=>({plan:{recipe:"divider"},preview:{items:[
   {id:"R1",candidates:[{code:"C1"},{code:"C2",uuid:identity}]}
 ],unresolved:[]}})
 wish.prepareOnlineWish=preview
 const s=await chat.action(request)
 await chat.action({...confirm,taskId:s.taskId,action:"choose-part",ref:"R1",code:"C2"})
 await chat.action({...confirm,taskId:s.taskId,action:"approve-parts"})
 wish.prepareOnlineWish=async()=>{throw Error("offline")}
 await chat.action(request)
 const restored=open()
 restored.onlineLookup=chat.onlineLookup
 const retained=restored.state(scope)
 assert.equal(retained.onlineParts.stale,true)
 assert.equal(retained.onlineParts.approved,false)
 assert.equal(retained.onlineParts.items[0].choice,"C2")
 await assert.rejects(restored.action({...confirm,taskId:retained.taskId,action:"approve-parts"}))
 wish.prepareOnlineWish=preview
 await restored.action(request)
 assert.equal(retained.onlineParts.items[0].choice,"C2")
 assert.ok(!retained.onlineParts.approved)
 identity="other"
 await restored.action(request)
 assert.equal(retained.onlineParts.items[0].choice,undefined)
 assert.equal(retained.onlineParts.items[0].priorCode,"C2")
 await assert.rejects(restored.action({...confirm,taskId:retained.taskId,action:"approve-parts"}))
})

test("an interrupted online write can recover without model access or replaying create",async t=>{
 const {open,wish}=await setup(t)
 const chat=open()
 await chat.action({scope,action:"home"})
 chat.prepare(scope,confirm.text)
 chat.onlineLookup=async()=>[]
 wish.prepareOnlineWish=async()=>({plan:{recipe:"divider"},preview:{items:[
  {id:"R1",candidates:[{code:"C1"}]}
 ],unresolved:[]}})
 let writes=0
 chat.onlineGenerate=async(list,{checkpoint})=>{
  writes++
  checkpoint({name:list.name,stage:"pcb",uuid:"new",sessionId:"writer"})
  throw Error("EDA 连接中断")
 }
 const s=await chat.action({...confirm,action:"preview-online"})
 const args={...confirm,taskId:s.taskId}
 await chat.action({...args,action:"approve-parts"})
 await chat.action({...args,action:"generate-online"})
 assert.equal(s.stage,"failed")
 const reader=open()
 reader.models=()=>[]
 let reads=0
 reader.onlineRecover=async(write,signal)=>{
  assert.equal(signal.aborted,false)
  assert.equal(write.list.items[0].choice,"C1")
  reads++
  return {uuid:reads===1?"wrong":"new",report:{matched:true},projectName:"恢复",path:""}
 }
 const retry={...confirm,action:"recover-online",taskId:s.taskId}
 await assert.rejects(reader.action({...retry,text:"改动需求"}),/核对原需求/)
 const failed=await reader.action(retry)
 assert.equal(failed.stage,"failed")
 assert.equal(failed.kind,"none")
 const restored=await reader.action({...retry,taskId:failed.taskId})
 assert.equal(restored.stage,"generated")
 assert.equal(open().state(scope).versionId,"new")
 assert.equal(writes,1)
 assert.equal(reads,2)
})

test("draft revisions replace unique targets, drop obsolete choices and preserve the product",async t=>{
  const chat=(await setup(t)).open();
  const s=await chat.action({scope,action:"home"});
  chat.prepare(scope,"设计桌面温湿度计，使用 SHT30，0.96寸 OLED，USB 供电");
  s.onlineParts={approved:true,simulation:{verified:true}};
  chat.prepare(scope,"传感器换成 SHT40");
  assert.equal(s.onlineParts,undefined);
  chat.prepare(scope,"把显示屏改成 1.3 寸，其他要求不变");
  assert.equal(s.text,"设计桌面温湿度计，使用 SHT40，1.3 寸 OLED，USB 供电");
  chat.prepare(scope,"锁定传感器型号");
  chat.prepare(scope,"传感器换成 SHT31");
  assert.doesNotMatch(s.text,/SHT31/);
  assert.match(s.message,/锁定/);
  await chat.action({scope,action:"dismiss"});
  chat.prepare(scope,"把 5V 降到 2.5V 给 ADC 采样");
  chat.prepare(scope,"输出电压改为 2V");
  assert.equal(s.text,"把 5V 降到 2V 给 ADC 采样");
});
