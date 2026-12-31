import {bindC3Copper,readC3PadShapes} from "./c3-pad-shapes.mjs";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {generateCandidates} from "./placement-v2.mjs";
import {placeC3} from "./c3-placement.mjs";
import {selectClimateFrame} from "./c3-frame-search.mjs";
import {createRequire} from "node:module";
import {escapeReview,nativePadReview} from "./c3-escape-review.mjs";
import {c3Digest,c3MmInput,c3MilOutput,c3RouteSource,c3AntennaConflicts} from "./c3-mm-adapter.mjs";

export function runC3Candidate(design,geometry,placement,work,options,runPcbLoop){
  const measured=options.nativePcb?bindC3Copper(geometry,readC3PadShapes(options.nativePcb)):geometry;
  const {board,rules,limitations}=c3MmInput(design,measured,placement,options);
  const internalPads=measured.nativeCopper?.gaps??[];
  for(const gap of internalPads.filter(g=>g.gapMil<=0))
    limitations.push({code:"footprintContact",...gap});
  const checkpointDir=join(work,"pcb-loop");
  const loop=runPcbLoop({board,rules,checkpointDir,signal:options.signal,moduleLayout:placement.moduleLayout});
  const {diagnostic,candidates,rejected,dir}=loop;
  const alternatives=loop.winner?[loop.winner,...candidates.filter(c=>c!==loop.winner&&c.rating?.passed)]:[];
  const antenna=alternatives.map(c=>({id:c.id,conflicts:c3AntennaConflicts(c.board,placement.antennaKeepoutMil)}));
  const winner=limitations.length?null:alternatives.find((_,i)=>!antenna[i].conflicts.length);
  const report={internalPads,nativeSha256:measured.nativeCopper?.sha256,checkpointDir:dir??checkpointDir,rules,limitations,rejected,diagnostic:diagnostic?
    {id:diagnostic.id,issues:diagnostic.issues,diagnosis:diagnostic.diagnosis}:null,winner:winner?.id??null,
    candidates:candidates.map(c=>c.id),antenna,productionEligible:false};
  writeFileSync(join(work,"pcb-loop.json"),JSON.stringify(report,null,2));
  if(!winner?.board){
    if((diagnostic??loop.winner)?.board)
      writeFileSync(join(work,"pcb-loop-diagnostic.json"),JSON.stringify((diagnostic??loop.winner).board));
    return {placement:{...placement,offlineDiagnostics:"pcb-loop.json"},report};
  }
  const {place,tracks,vias}=c3MilOutput(winner.board,geometry);
  const spacing=ref=>Math.hypot(place.U1[0]-place[ref][0],place.U1[1]-place[ref][1])*.0254;
  const next={...placement,place,constraints:options.constraints,seedPlace:placement.place,thermalDistancesMm:{
    regulator:spacing("U3"),controller:spacing("U2")},productionEligible:false};
  const route={id:winner.id,tracks,vias,source:c3RouteSource(design,geometry,next),
    groundPending:true,productionEligible:false};
  writeFileSync(join(work,"pcb-loop-winner.json"),JSON.stringify(route));
  return {placement:{...next,offlineRoute:c3Digest(route)},report};
}

export async function buildC3Placement(service,src,options={}){
  const read=name=>JSON.parse(readFileSync(join(src,name+".json"),"utf8"));
  const design=read("design"),geometry=read("geometry");
  if(!read("verification").verified||design.name!=="C3Climate")
    throw Error("Expected verified C3 schematic");
  const pcb=join(src,design.name+".eprj3","pcb","PCB1.epcb2");
  const measured=existsSync(pcb)?bindC3Copper(geometry,readC3PadShapes(pcb)):geometry;
  const seed={place:Object.fromEntries(geometry.footprints.map(f=>[f.ref,[0,0,0]]))};
  const frames=selectClimateFrame(design,measured,seed,options);
  const c=options.constraints??{};
  if(!frames.best&&(frames.trials.length||c.fixedSize||c.usbSide||c.buttonSide||c.maxWidth||c.maxHeight)){
    mkdirSync(service.root,{recursive:true});
    const evidence=join(mkdtempSync(join(service.root,"c3-frame-")),"frame-search.json");
    writeFileSync(evidence,JSON.stringify({constraints:c,trials:frames.trials,productionEligible:false}));
    throw Object.assign(Error("没有满足约束的板框，已保留诊断 "+evidence),{evidence});
  }
  if(frames.best){
    design.board=frames.best.board;
    options={...options,constraints:frames.best.placement.constraints};
  }
  const candidates=options.candidateId?generateCandidates(design,geometry,options):null;
  let result=frames.best?.placement??(candidates?candidates.find(c=>c.id===options.candidateId):placeC3(design,geometry,options));
  if(!result)throw Error("Unknown placement candidate "+options.candidateId);
  if(candidates)design.board=result.board;
  result.escapeReview=escapeReview(geometry);
  mkdirSync(service.root,{recursive:true});
  const work=mkdtempSync(join(service.root,"c3-placed-"));
  const {runPcbLoop}=await import("./pcb-loop.mjs");
  if(frames.trials.length)writeFileSync(join(work,"frame-search.json"),JSON.stringify({selected:frames.best?.row,trials:frames.trials},null,2));
  const attempt=runC3Candidate(design,geometry,result,work,
    {...options,nativePcb:existsSync(pcb)?pcb:undefined},runPcbLoop);
  result=attempt.placement;
  const offline=attempt.report;
  design.pcb={mode:"placed-only",place:result.place};
  const save=(name,data)=>writeFileSync(join(work,name+".json"),JSON.stringify(data,null,2));
  save("design",design);
  save("placement",result);
  if(candidates)save("placement-candidates",candidates);
  save("geometry",geometry);
  if(result.offlineDiagnostics){
    const evidence=join(work,result.offlineDiagnostics);
    throw Object.assign(Error("温湿度计没有通过离线检查的候选，已保留诊断 "+evidence),{evidence});
  }
  const candidatePath=join(work,design.name+".eprj3");
  const report=join(work,"build-report.json");
  await service.runOfficialScript("build.js",["--design",join(work,"design.json"),"--dir",candidatePath,
    "--report",report,"--quiet"],options.signal??AbortSignal.timeout(240000));
  const r=JSON.parse(readFileSync(report,"utf8"));
  if(!r.netcheck?.match||r.pcb?.parts!==design.parts.length||r.pcb.mode!=="placed-only"||r.drc.errors)
    throw Error("PCB placement check failed: "+work);
  const {pcbGeometry}=createRequire(import.meta.url)(join(service.skillRoot(),"scripts","lib","drc.js"));
  const {pads}=pcbGeometry(join(candidatePath,"pcb","PCB1.epcb2"));
  save("selection-clearance",nativePadReview(design,pads));
  return {work,candidatePath,offline,productionEligible:false};
}
