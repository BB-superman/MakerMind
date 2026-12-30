import {WishService} from "../runtime/mm/wish.mjs";
import {readCcSwitchDatabase} from "../runtime/mm/cc-switch.mjs";
import {join} from "node:path";
import {homedir,tmpdir} from "node:os";
import {mkdtempSync,rmSync,readdirSync} from "node:fs";
import assert from "node:assert/strict";

const cfg=readCcSwitchDatabase(join(homedir(),".cc-switch","cc-switch.db")).entries.find(
  x=>x.name==="gpt_pro" && x.model==="gpt-6.3-astra" && x.enabled!==false && x.base.startsWith("https://"));
assert.ok(cfg,"未找到已启用的 Astra HTTPS 配置");
const root=mkdtempSync(join(tmpdir(),"mm-preflight-"));
try {
  const service=new WishService({root});
  for(const [recipe,wish] of [
    ["divider","用两颗 10k 电阻和中点测试点制作无主控二分压电路"],
    ["rc-lowpass","做无主控 RC 低通，电阻 10kΩ，电容 100nF，输入输出各用双针排针"]
  ]) {
    const {plan,prepared:{skeleton}}=await service.prepareOnlineWish(cfg,wish,recipe,{
      onProgress:({stage,message})=>console.log(stage,message)
    });
    console.log(cfg.name,cfg.model,plan.recipe,skeleton.parts.map(({id,value,pins})=>({id,value,pins})));
    assert.equal(plan.recipe,recipe);
    assert.equal(skeleton.parts.length,recipe==="divider"?3:4);
    for(const part of skeleton.parts.filter(p=>/^R/.test(p.id)))assert.match(part.value,/^(10kΩ?|10000Ω?)$/i);
    if(recipe==="rc-lowpass")assert.equal(skeleton.parts.find(p=>p.id==="C1").value,"100nF");
    assert.deepEqual(readdirSync(root,{recursive:true}).filter(p=>p!==".staging"),[]);
  }
} finally {
  rmSync(root,{recursive:true,force:true});
}
