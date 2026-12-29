import {readCcSwitchDatabase} from "../runtime/mm/cc-switch.mjs";
import {planTools,chat} from "../runtime/mm/model.mjs";
import {join} from "node:path";
import {homedir} from "node:os";
import assert from "node:assert/strict";
import {execute} from "../runtime/mm/tools.mjs";
import {SimulationService} from "../runtime/mm/simulation.mjs";
import {mkdtempSync} from "node:fs";
const simulation=new SimulationService({directory:mkdtempSync(join("local-data","astra-sim-"))});
await simulation.init();

const cfg=readCcSwitchDatabase(join(homedir(),".cc-switch","cc-switch.db")).entries.find(
  x=>x.name==="gpt_pro" && x.model==="gpt-6.3-astra" && x.enabled!==false && x.base.startsWith("https://"));
assert.ok(cfg,"未找到已启用的 Astra HTTPS 配置");
console.log("Direct model, no fallback",cfg.name,cfg.model);
const cases=[
  ["什么是分压电路？",null],
  ["查看当前工程 R1 的型号和封装","eda_find_component"],
  ["把当前工程 R1 改成 10kΩ","eda_propose_change"],
  ["检查当前工程并列出电气问题","eda_run_review"],
  ["读取当前工程的产品需求","requirements_get"],
  ["用 10kΩ 和 100nF 做 RC 低通交流仿真，频率 159.155Hz","eda_run_simulation"]
];
for (const [content,expected] of cases) {
  try{
    const calls=await planTools(cfg,{messages:[{role:"user",content}]},AbortSignal.timeout(90000));
    const names=calls.map(c=>c.function.name);
    console.log(content,JSON.stringify(calls.map(c=>c.function)));
    assert.ok(expected?names.includes(expected):!calls.length);
    if(expected==="eda_run_simulation"){
      const {report}=await execute({},calls.find(c=>c.function.name===expected).function,{simulation});
      console.log("ngspice",report.status,report.request,report.measured);
      assert.equal(report.verified,true);
      assert.equal(report.request.r,10000);
      assert.ok(Math.abs(report.request.c-1e-7)<1e-15);
      assert.equal(report.request.frequency,159.155);
    }
    if(expected==="eda_propose_change"){
      const args=JSON.parse(calls.find(c=>c.function.name===expected).function.arguments);
      assert.equal((args.operations?.[0]||args).ref,"R1");
    }
  }catch(error){console.log("FAIL",expected,error.status||error.name);process.exitCode=1}
}
const messages=[{role:"system",content:"只复述用户明确提出的需求，不补充假设。最后一句用中文回答。"}];
for(const content of ["我想做一个桌面温湿度计。","使用 USB 供电，OLED 显示，不需要联网。","传感器换成 SHT30。请用一句话复述所有要求。"]){
  messages.push({role:"user",content});
  const res=await chat(cfg,{messages},AbortSignal.timeout(90000));
  const reply=(await res.json()).choices[0].message.content;
  messages.push({role:"assistant",content:reply});
  console.log(res.status,reply);
}
for(const pattern of [/USB/i,/OLED/i,/SHT30/i,/无需联网|不.*联网|离线/])assert.match(messages.at(-1).content,pattern);
