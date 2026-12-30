import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {cpSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
import {officialScripts,measureRoutes,climateUsb,reviewCopper} from "../runtime/mm/c3-tools.mjs";
import {antennaConflicts} from "../runtime/mm/review-c3-routing.mjs";
import {usbEscape} from "../resources/easyeda/skills/makermind-hardware/scripts/usb-escape.mjs";

const src=resolve(process.argv[2]),project="C3Climate.eprj3";
const read=f=>readFileSync(f,"utf8");
const file=dir=>join(dir,project,"pcb","PCB1.epcb2");
const hash=s=>createHash("sha256").update(s).digest("hex");
const {pcbGeometry}=createRequire(import.meta.url)(join(officialScripts,"lib","drc.js"));
const rules=JSON.parse(read(join(src,"route-review.json"))).scope.rules;
const native=JSON.parse(read(join(src,"native-placement.json")));
const text=read(file(src)),geo=pcbGeometry(file(src)),limit=rules.clearanceMil;
const result=usbEscape(text,geo,limit);
if(!result.edits.length){
  console.log(result.reason);
  process.exitCode=2;
}else{
  const work=mkdtempSync(resolve("local-data","c3-escape-"));
  cpSync(join(src,project),join(work,project),{recursive:true,filter:f=>!f.endsWith(".tmp")});
  writeFileSync(file(work),result.text);
  function inspect(dir){
    function run(tool){
      const args=[join(officialScripts,tool+".js"),"--dir",join(dir,project),"--json"];
      if(tool==="netcheck")args.push("--design",join(src,"design.json"));
      const p=spawnSync(process.execPath,args,{encoding:"utf8",windowsHide:true,maxBuffer:16*1024*1024});
      if(!p.stdout)throw Error(p.stderr||tool);
      writeFileSync(join(work,(dir===src?"before-":"after-")+tool+".json"),p.stdout);
      return JSON.parse(p.stdout);
    }
    const drc=run("drc"),pad=run("padcheck"),net=run("netcheck");
    const board=read(file(dir)),copper=measureRoutes(board);
    return {sha256:hash(board),mm:copper.mm,tracks:copper.tracks,vias:copper.vias,pair:climateUsb(copper),
      drcErrors:drc.errors,d001:drc.findings.filter(x=>x.code==="D001").length,drcWarnings:drc.warnings,
      padErrors:pad.errors.length,padWarnings:pad.warnings.length,match:net.match,summary:net.summary,
      conflicts:reviewCopper(board,native,pad.errors,rules.trackGapMil).conflicts.length,
      antenna:antennaConflicts(board,rules.antenna).length};
  }
  const before=inspect(src),after=inspect(work);
  const report={rules,edits:result.edits,before,after,nativeCandidateChecked:false,productionEligible:false};
  writeFileSync(join(work,"escape.json"),JSON.stringify(report,null,2));
  console.log(work,report);
  assert.equal(before.sha256,hash(text));
  assert.equal(after.sha256,hash(result.text));
  assert.equal(after.match,true);
  assert.equal(after.summary.unconnected,0);
  assert.equal(after.vias,before.vias-2);
  assert.equal(after.pair.rows[1].viaMismatch,false);
  assert.ok(after.pair.maxStageDeltaMm<before.pair.maxStageDeltaMm);
  for(const k of ["drcErrors","padErrors","conflicts","antenna","mm"])assert.ok(after[k]<=before[k],k);
  assert.equal(usbEscape(result.text,pcbGeometry(file(work)),limit).edits.length,0);
  const id=result.edits[0].removedVias[0];
  const locked=text.split("\n").map(l=>l.includes(id)?l.replace('"locked":false','"locked":true'):l).join("\n");
  assert.notEqual(locked,text);
  assert.equal(usbEscape(locked,geo,limit).text,locked);
  assert.equal(usbEscape(text,{...geo,pours:[{}]},limit).text,text);
}
