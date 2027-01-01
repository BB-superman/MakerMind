import { packages } from './skill-catalog.mjs'
import {existsSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {createRequire} from "node:module";
import {skillsDirectory} from "./skills.mjs";
import {auditSheetTopology} from "./schematic-topology.mjs";

function generatedSheet(root,sch){
  const dir=join(root,"sch");
  if(!existsSync(dir) || !sch?.wires?.length) return;
  const files=readdirSync(dir,{recursive:true}).filter(f=>f.endsWith(".esch2"));
  if(files.length===1) return join(dir,files[0]);
}

// The client may persist visible NET attributes despite hideLabel. Only touch
// newly authored sheets. Power flags supply the net names. Duplicate wire attributes
// become visible again when the client joins segments, even if hidden.
export function finishSheet(root,sch,parts=[],skillRoot=join(skillsDirectory(),packages.project)) {
  const file=generatedSheet(root,sch);
  if(!file) return;
  return editSheet(file,sch,parts,skillRoot);
}

function editSheet(file,sch,parts,skillRoot){
  const E=createRequire(import.meta.url)(join(skillRoot,"scripts","lib","eprj3.js"));
  const lines=E.readLines(file);
  const entries=lines.map(line=>E.parseRecord(line));
  const updated=mergeRails(entries,sch);
  // Preserve the library device and manufacturer part. Only shorten a
  // visible name equal to the selected MPN, never an authored expression.
  const values=new Map(parts.filter(p=>/^[RCL]\d+$/.test(p.id)&&p.ic&&p.value).map(p=>[p.id,p]));
  const refs=new Map(entries.filter(r=>r?.head.type==="ATTR"&&r.body.key==="Designator")
    .map(r=>[r.body.parentId,r.body.value]));
  for(const r of entries){
    if(r?.head.type!=="ATTR" || r.body.key!=="Name" || !r.body.valueVisible) continue;
    const part=values.get(refs.get(r.body.parentId));
    if(part && r.body.value===part.ic) updated.set(r,{...r.body,value:String(part.value)});
  }
  if(updated.size) E.writeLines(file,entries.flatMap((r,i)=>!updated.has(r)?[lines[i]]:
    updated.get(r)?[E.formatRecord(r.head,updated.get(r))]:[]));
  return updated.size;
}

// Re-run the official gates on the exact sheet that will be handed off.
export async function finishSchematic(service,root,design,designPath,reportPath,signal){
  const skill=service.skillRoot?.()??join(skillsDirectory(),packages.project);
  const file=generatedSheet(root,design.sch);
  if(!file) return;
  const edits=editSheet(file,design.sch,design.parts,skill);
  const report=JSON.parse(readFileSync(reportPath,"utf8"));
  const topology=auditSheetTopology(file,design.parts,skill);
  report.schematicTopology=topology;
  if(!edits || topology.issues.length) {
    writeFileSync(reportPath,JSON.stringify(report,null,2),"utf8");
    if(topology.issues.length) throw Error("原理图导线拓扑需复核 "+JSON.stringify(topology.issues[0]));
    return;
  }
  const lib=createRequire(join(skill,"scripts","build.js"));
  const D=lib("./lib/design"),spec=D.readDesign(designPath);
  const pcb=!!report.pcb?.mode;
  report.validate=lib("./lib/checks").runValidate(root);
  report.erc=lib("./lib/erc").runErc(root,{design:spec,pcb});
  report.lint=lib("./lib/lint").lintProject(root);
  report.audit=lib("./lib/audit").buildPackage(root,spec).mechanical;
  if(pcb) report.netcheck=lib("./lib/netcheck").compare(lib("./lib/netlist").projectNetlist(root),
    D.multiUnitBaseOf(spec.multiUnits),D.noConnectPins(spec));
  if(report.schDrc){
    const {stdout}=await service.runOfficialScript("eda.js",["sch-drc","--dir",root],signal);
    report.schDrc=JSON.parse(stdout).value;
    if(!report.schDrc?.passed) throw Error("整理原理图后原生 DRC 未通过");
  }
  writeFileSync(reportPath,JSON.stringify(report,null,2),"utf8");
  if(report.validate.errors.length || report.erc.errors.length || report.lint.errors ||
    !report.audit.ok || (pcb&&!report.netcheck.match)) throw Error("整理原理图后的工程校验未通过");
}

// LCEDA keeps separate touching WIRE records electrically distinct on import.
// Coalesce only actual shared vertices of the same named net, never crossings.
export function mergeRails(entries,sch) {
  const changes=new Map(),parent=new Map(),vertices=new Map(),names=new Map();
  const root=id=>{while(parent.has(id)) id=parent.get(id);return id};
  const key=(net,x,y)=>JSON.stringify([net,x,y]);
  for(const r of entries) if(r?.head.type==="ATTR" && r.body.key==="NET")
    names.set(r.body.parentId,r.body.value);
  for(const r of entries){
    if(r?.head.type!=="LINE") continue;
    const {lineGroup:id,startX,startY,endX,endY}=r.body;
    if(!names.has(id)) continue;
    for(const [x,y] of [[startX,startY],[endX,endY]]){
      const k=key(names.get(id),x,y);
      const prev=vertices.get(k);
      if(prev && root(prev)!==root(id)) parent.set(root(id),root(prev));
      vertices.set(k,id);
    }
  }
  const flagged=new Set(sch.flags.map(p=>root(vertices.get(key(p.net,...p.at)))).filter(Boolean));
  const ends=new Map();
  for(const w of sch.wires){
    if(!w.label || w.points.length>4) continue;
    const [x,y]=w.points.at(-1),[px,py]=w.points.at(-2);
    if(y!==py) continue;
    const id=vertices.get(key(w.net,x,y));
    if(id) ends.set(root(id),{x,y,align:px<x?"RIGHT_BOTTOM":"LEFT_BOTTOM",rotation:0});
  }
  const labels=new Set(),spans=new Map();
  for(const r of entries){
    if(r?.head.type!=="LINE") continue;
    const {lineGroup,startX,startY,endX,endY}=r.body;
    const id=root(lineGroup),length=Math.abs(endX-startX);
    if(startY===endY && length>(spans.get(id)?.length??0))
      spans.set(id,{length,x:Math.round((startX+endX)/10)*5,y:startY});
  }
  for(const r of entries){
    if(!r) continue;
    const {lineGroup,parentId}=r.body;
    if(r.head.type==="LINE" && parent.has(lineGroup)) changes.set(r,{...r.body,lineGroup:root(lineGroup)});
    if(r.head.type==="WIRE" && parent.has(r.head.id)) changes.set(r,null);
    if(r.head.type!=="ATTR" || !names.has(parentId)) continue;
    const id=root(parentId);
    if(r.body.key==="NET"){
      if(flagged.has(id)||labels.has(id)) changes.set(r,null);
      else {
        labels.add(id);
        const span=spans.get(id);
        const pos=ends.get(id)??(span?{x:span.x,y:span.y,align:"CENTER_BOTTOM",rotation:0}:{});
        changes.set(r,{...r.body,...pos,parentId:id,valueVisible:true});
      }
    } else if(parent.has(parentId)) changes.set(r,null);
  }
  return changes;
}
