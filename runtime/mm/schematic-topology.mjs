import { packages } from './skill-catalog.mjs'
import {createRequire} from "node:module";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {skillsDirectory} from "./skills.mjs";

const moduleFile=join(skillsDirectory(),packages.geometry,"scripts","easyeda-topology.mjs");
const {physicalWireIslands,wirePointOnSegment,classifyWireSegment,resolvePinNetFromWires}=
  await import(pathToFileURL(moduleFile));

// The upstream contact model is an independent geometry check. It cannot
// certify a V4 import. Keep the official ERC, native DRC and readback gates.
export function auditWireTopology(records,components,parts=[]) {
  const ids=new Set(records.filter(r=>r.type==="WIRE").map(r=>r.id));
  const segments=[], labels=new Map(), markers=[], pins=[], issues=[], duplicates=[];
  const intent=new Map(parts.map(p=>[p.id,p.pins]));
  const result=(groups=null)=>({
    source:"makermind-schematic",status:issues.length?"review":"checked",
    wires:ids.size,segments:segments.length,pins:pins.length,groups,duplicates,issues
  });
  for(const c of components) {
    if(c.power) markers.push({x:c.x,y:c.y,net:c.power});
    else for(const p of c.pins) pins.push({...p,ref:c.ref});
  }
  for(const {type,body:b,id} of records) {
    if(type==="LINE" && ids.has(b.lineGroup)) {
      const seg=[b.startX,b.startY,b.endX,b.endY];
      const axis=classifyWireSegment(seg);
      if(axis==="non-orthogonal" || axis==="degenerate") issues.push({type:axis,id,seg});
      segments.push({seg,wire:b.lineGroup});
    }
    if(type==="COMPONENT" && b.isMirror) issues.push({type:"unsupported-mirror",id});
    if(type!=="ATTR" || !b.value) continue;
    if(b.key==="NET" && ids.has(b.parentId)) {
      if(!labels.has(b.parentId)) labels.set(b.parentId,[]);
      labels.get(b.parentId).push(b.value);
    }
    if(b.key==="_NETLABEL_") markers.push({x:b.x,y:b.y,net:b.value,label:true});
  }
  const populated=new Set(segments.map(s=>s.wire));
  for(const wire of ids) if(!populated.has(wire)) issues.push({type:"empty-wire",wire});
  if(!segments.length) issues.push({type:"missing-segments"});
  if(issues.length) return result();
  // Labels name the wire beneath them. Text at a bare X cannot create a
  // junction. A real terminal or flag there is an electrical anchor.
  const groups=physicalWireIslands(segments,[...pins,...markers.filter(m=>!m.label)]);
  const names=groups.map(group=>{
    const wires=[...new Set(group.map(i=>segments[i].wire))];
    return {wires,nets:wires.flatMap(id=>labels.get(id)??[])};
  });
  for(const marker of markers) {
    const touching=names.filter((_,index)=>groups[index].some(i=>wirePointOnSegment(marker,segments[i].seg)));
    if(touching.length!==1) issues.push({type:"ambiguous-marker",marker,groups:touching.length});
    else touching[0].nets.push(marker.net);
  }
  for(const [index,{wires,nets}] of names.entries()) {
    const unique=[...new Set(nets)];
    if(unique.length!==1) {
      issues.push({type:unique.length?"conflicting-names":"unnamed-group",wires,nets:unique});
      continue;
    }
    if(nets.length>1) duplicates.push({wires,net:unique[0],count:nets.length});
    for(const i of groups[index]) segments[i].net=unique[0];
  }
  if(issues.length) return result(groups.length);
  const observed=new Set(pins.map(p=>p.ref+"."+p.num));
  for(const [ref,expected] of intent) for(const num of Object.keys(expected??{}))
    if(!observed.has(ref+"."+num)) issues.push({type:"missing-pin",pin:ref+"."+num});
  for(const p of pins) {
    const expected=intent.get(p.ref)?.[p.num];
    if(!expected) {
      if(intent.has(p.ref)) issues.push({type:"unknown-pin",pin:p.ref+"."+p.num});
      continue;
    }
    const actual=resolvePinNetFromWires(p,segments);
    const nc=/^(D?NC\d*|N\/C)$/i.test(expected);
    if(nc ? actual.unresolved!=="no-touching-wire" : actual.net!==expected)
      issues.push({type:"pin-net",pin:p.ref+"."+p.num,x:p.x,y:p.y,expected,actual});
  }
  return result(groups.length);
}

export function auditSheetTopology(file,parts,skill=join(skillsDirectory(),packages.project)) {
  const N=createRequire(import.meta.url)(join(skill,"scripts","lib","netlist.js"));
  return auditWireTopology(N.readSheet(file).main.records,N.sheetNetlist(file).components,parts);
}
