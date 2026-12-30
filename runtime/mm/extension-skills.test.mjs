import test from "node:test";
import assert from "node:assert/strict";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {extensionSkills,fetchSkill} from "./extension-skills.mjs";
import {listSkills,inspectSkill} from "./skills.mjs";

test("GitHub documents remain opt-in across restarts alongside built-in skills",async t=>{
  const root=mkdtempSync(join(tmpdir(),"mm-docs-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const open=()=>extensionSkills(root,{list:listSkills,inspect:inspectSkill});
  const id="gh-01234567890123456789";
  writeFileSync(join(root,id+".json"),JSON.stringify({id,sha:"a".repeat(40),name:"owner/demo",
    files:{"SKILL.md":"demo","docs/a.md":"ref"},enabled:false,missing:0}));
  assert.ok(open().list().some(s=>s.id==="easyeda-eprj3-skill"));
  assert.ok(!open().list().some(s=>s.id===id));
  assert.equal(open().inspect(id,undefined,true).text,"demo");
  assert.throws(()=>open().inspect(id),/尚未启用/);
  open().toggle(id);
  assert.equal(open().inspect(id,"docs/a.md").text,"ref");
  assert.ok(open().list().some(s=>s.id===id));
  open().toggle(id);
  assert.throws(()=>open().inspect(id),/尚未启用/);
  assert.ok(open().inspect("easyeda-eprj3-skill").text);
  await assert.rejects(fetchSkill("https://github.com/a/b/tree/--help"),/无效来源/);
});
