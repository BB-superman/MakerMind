import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {generateCandidates} from "./placement-v2.mjs";
import {placeC3} from "./c3-placement.mjs";
import {createRequire} from "node:module";
import {escapeReview,nativePadReview} from "./c3-escape-review.mjs";

export async function buildC3Placement(service,src,options={}){
  const read=name=>JSON.parse(readFileSync(join(src,name+".json"),"utf8"));
  const design=read("design"),geometry=read("geometry");
  if(!read("verification").verified||design.name!=="C3Climate")
    throw Error("Expected verified C3 schematic");
  if(!options.candidateId&&options.compact&&!Object.keys(options.locked??{}).length)
    Object.assign(design.board,{width:1600,height:1350});
  const candidates=options.candidateId?generateCandidates(design,geometry,options):null;
  const result=candidates?candidates.find(c=>c.id===options.candidateId):placeC3(design,geometry,options);
  if(!result)throw Error("Unknown placement candidate "+options.candidateId);
  if(candidates)design.board=result.board;
  result.escapeReview=escapeReview(geometry);
  mkdirSync(service.root,{recursive:true});
  const work=mkdtempSync(join(service.root,"c3-placed-"));
  design.pcb={mode:"placed-only",place:result.place};
  const save=(name,data)=>writeFileSync(join(work,name+".json"),JSON.stringify(data,null,2));
  save("design",design);
  save("placement",result);
  if(candidates)save("placement-candidates",candidates);
  save("geometry",geometry);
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
  return {work,candidatePath,productionEligible:false};
}
