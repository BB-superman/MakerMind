import {verifyRegions} from "./c3-regions.mjs";
import {nativePadReview} from "./c3-escape-review.mjs";
import {qualityC3} from "./c3-community-score.mjs";
import {createRequire} from "node:module";
import {endpointConflicts,officialScripts,routeScope,climateUsb,measureRoutes,assessRoute,reviewCopper} from "./c3-tools.mjs";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {placementReview} from "./c3-placement.mjs";
import {compareNative} from "./native-netdiff.mjs";
import {checkSavedCopper} from "./c3-saved-copper.mjs";

function intersects([left,bottom,right,top],x,y,u,v,r){
  let lo=0,hi=1;
  for(const [a,b,min,max] of [[x,u,left-r,right+r],[y,v,bottom-r,top+r]]){
    if(a===b){if(a<min||a>max)return false;continue}
    const t=(min-a)/(b-a),q=(max-a)/(b-a);
    lo=Math.max(lo,Math.min(t,q));hi=Math.min(hi,Math.max(t,q));
  }
  return lo<=hi;
}

export function antennaConflicts(text,zone){
  const hits=[];
  for(const line of text.split(/\r?\n/)){
    if(!/^\{"type":"(LINE|VIA)"/.test(line))continue;
    const [a,b]=line.split("||");
    if(!b||b==="|")continue;
    const {type,id}=JSON.parse(a),p=JSON.parse(b.replace(/\|$/,""));
    if(!p.netName)continue;
    if(type==="LINE"&&![1,2].includes(p.layerId))continue;
    const args=type==="VIA"?[p.centerX,p.centerY,p.centerX,p.centerY,p.viaDiameter/2]:
      [p.startX,p.startY,p.endX,p.endY,p.width/2];
    if(intersects(zone,...args))hits.push({id,type,net:p.netName,geometry:args});
  }
  return hits;
}

export function reviewRouting(work,base,geometryRoot=base){
  const project=join(work,"C3Climate.eprj3");
  const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+".json"),"utf8"));
  const check=tool=>{
    const script=join(officialScripts,tool+".js");
    const args=[script,"--dir",project,"--json"];
    if(tool==="netcheck")args.push("--design",join(base,"design.json"));
    const proc=spawnSync(process.execPath,args,{windowsHide:true,encoding:"utf8",maxBuffer:16*1024*1024});
    if(!proc.stdout)throw Error(proc.stderr||tool);
    const data=JSON.parse(proc.stdout);
    writeFileSync(join(work,tool+"-review.json"),JSON.stringify(data,null,2));
    return data;
  };
  const drc=check("drc"),pads=check("padcheck"),net=check("netcheck");
  const snapshot=read(work,"native-placement");
  const native=compareNative(snapshot.sch,snapshot.pcb,snapshot.check);
  const placement=placementReview(read(base,"design"),read(geometryRoot,"geometry"),snapshot);
  const poses=read(base,"placement"),zone=poses.antennaKeepoutMil;
  const text=readFileSync(join(project,"pcb","PCB1.epcb2"),"utf8");
  const hits=antennaConflicts(text,zone);
  const scope=routeScope(read(base,"design"),read(geometryRoot,"geometry"),read(base,"placement"),
    readFileSync(join(base,"C3Climate.eprj3","pcb","PCB1.epcb2")));
  const regionsVerified=existsSync(join(work,"regions-reopened.json"))&&verifyRegions(text,zone,read(work,"regions-reopened"));
  const count=(items,key)=>items.reduce((out,item)=>{out[item[key]]=(out[item[key]]||0)+1;return out},{});
  const recorded=existsSync(join(work,"route-input.json"))?read(work,"route-input").fingerprint:null;
  if(recorded&&recorded!==scope.fingerprint)throw Error("Route input mismatch");
  const board=createRequire(import.meta.url)(join(officialScripts,"lib","drc.js")).pcbGeometry(join(project,"pcb","PCB1.epcb2"));
  const result={scope,inputRecorded:!!recorded,regionsVerified,copper:measureRoutes(text),placement,router:read(work,"router").value.result,netMatch:net.match,
    nativePins:native.matchedPins,pinDifferences:native.pins,missingParts:native.parts,
    nativeDrc:snapshot.check.state,counts:drc.counts,drcErrors:drc.errors,drcWarnings:drc.warnings,
    findings:count(drc.findings,"code"),padErrors:count(pads.errors,"kind"),padWarnings:pads.warnings.length,
    padReview:nativePadReview(read(base,"design"),board.pads,scope.rules.clearanceMil),
    quality:qualityC3(board,poses.place,!!poses.offlineRoute),
    endpointClearance:endpointConflicts(board,snapshot,scope.rules.clearanceMil),
    copperReview:reviewCopper(text,snapshot,pads.errors,scope.rules.trackGapMil),
    trackClearance:pads.errors.filter(x=>x.kind==="TRACK_CLEAR"),
    antennaKeepoutMil:zone,antennaConflicts:hits,productionEligible:false};
  if(poses.offlineRoute){
    const proof=existsSync(join(work,"pcb-loop-ground.json"))?read(work,"pcb-loop-ground"):null;
    result.planeReview=checkSavedCopper({design:read(base,"design"),geometry:read(geometryRoot,"geometry"),
      placement:poses,preview:proof,text,native:board});
    if(result.planeReview.verified&&placement.placementMatches&&net.match&&snapshot.check.state==="passed"&&
      snapshot.check.violations?.length===0&&snapshot.check.totalCount===0&&native.matchedPins===scope.pins&&
      !native.pins.length&&!native.parts.length){
      result.router={...result.router,success:true,failedNets:[],successNetsCount:scope.nets.length,
        reason:"原生重开、网表及实际铜形连通通过"};
    }
  }
  result.usbPair=climateUsb(result.copper);
  result.failures=assessRoute(result);
  writeFileSync(join(work,"route-review.json"),JSON.stringify(result,null,2));
  return result;
}
if(resolve(process.argv[1]||"")===fileURLToPath(import.meta.url))
  console.log(reviewRouting(resolve(process.argv[2]),resolve(process.argv[3]),process.argv[4]));
