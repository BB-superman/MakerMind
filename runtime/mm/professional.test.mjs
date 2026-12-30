import {test} from "node:test";
import assert from "node:assert/strict";
import {tmpdir} from "node:os";
import {mkdtempSync} from "node:fs";
import {join} from "node:path";
import {professionalCall} from "./professional-client.mjs";
import {sliceArgs} from "./professional-tools.mjs";
import {sliceSettings} from "./slice-settings.mjs";

test("real stdio discovery only exposes STEP inspection and local slicing",async()=>{
  const tools=await professionalCall(tmpdir(),"list");
  assert.deepEqual(tools.map(t=>t.name),["cad_inspect_step","bambu_slice_local"]);
  assert.equal(tools[0].annotations.readOnlyHint,true);
  await assert.rejects(professionalCall(tmpdir(),"bambu_slice_local"),/未配置/);
});
test("slicing command produces only local output from version STL files",()=>{
  const root=tmpdir(),config={machine:join(root,"printer.json"),processProfile:join(root,"process.json"),filament:join(root,"pla.json")};
  const dest=join(root,"enclosure.3mf");
  const args=sliceArgs(root,config,dest);
  assert.deepEqual(args.filter(x=>x.startsWith("--")),["--orient","--arrange","--load-settings","--load-filaments","--slice","--export-3mf"]);
  assert.deepEqual(args.slice(-3),[dest,join(root,"enclosure","lower-shell.stl"),join(root,"enclosure","lid.stl")]);
  assert.throws(()=>sliceArgs(root,{...config,filament:"bad"},dest));
});
test("cancelled profile picker leaves slicing unconfigured",async()=>{
  const prefs=sliceSettings(mkdtempSync(join(tmpdir(),"mm-slice-")),{showOpenDialog:async()=>({canceled:true})});
  const rows=await prefs.settings("filament");
  assert.equal(rows.find(r=>r.key==="filament").file,"");
  assert.throws(()=>prefs.get(),/扩展中心/);
});
