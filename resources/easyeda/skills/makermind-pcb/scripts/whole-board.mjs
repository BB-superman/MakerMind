export {shortenPairs} from "./shorten-pairs.mjs";
export {repairBends,endpointConflicts} from "./repair-bends.mjs";
export {reviewCopper} from "./copper-review.mjs";
import {createHash} from "node:crypto";

export function routeScope(design,geometry,placement,source){
  const pins=design.parts.flatMap(p=>Object.values(p.pins));
  const nets=[...new Set(pins.filter(n=>n&&n!=="NC"))].sort();
  const rules={trackGapMil:placement.offlineRoute?10:6,clearanceMil:10,antenna:placement.antennaKeepoutMil};
  const fingerprint=createHash("sha256").update(JSON.stringify([design,geometry,placement,rules])).update(source).digest("hex");
  return {fingerprint,nets,pins:pins.length,parts:design.parts.length,
    pads:geometry.footprints.flatMap(f=>f.pads).length,rules};
}

// Measure actual planar copper, excluding via barrel length and pad interiors as separate objects.
export function measureRoutes(text){
  const nets=new Map();
  for(const line of text.split(/\r?\n/)){
    if(!/^\{"type":"(LINE|VIA)"/.test(line))continue;
    const [header,body]=line.split("||");
    if(!body||body==="|")continue;
    const p=JSON.parse(body.replace(/\|$/,""));
    if(!p.netName)continue;
    const via=JSON.parse(header).type==="VIA";
    if(!via&&![1,2].includes(p.layerId))continue;
    const row=nets.get(p.netName)??{mm:0,vias:0,tracks:0};
    if(via)row.vias++;
    else{
      row.tracks++;
      row.mm+=Math.hypot(p.endX-p.startX,p.endY-p.startY)*0.0254;
      row.minWidthMil=Math.min(row.minWidthMil??Infinity,p.width);
    }
    nets.set(p.netName,row);
  }
  const rows=[...nets.values()];
  const sum=k=>rows.reduce((n,r)=>n+r[k],0);
  return {mm:sum("mm"),tracks:sum("tracks"),vias:sum("vias"),byNet:Object.fromEntries(nets)};
}

export function assessRoute(r){
  const {scope:s,router:t,placement:p,copper:c}=r;
  const failures=[];
  if(!r.quality)failures.push("quality.missing");
  else failures.push(...r.quality.blockers.map(id=>"quality."+id));
  if(!r.inputRecorded)failures.push("unrecordedInput");
  const plane=r.counts.pours===2&&r.planeReview?.verified===true&&
    r.planeReview.measured?.groups?.GND?.length===1&&r.planeReview.measured.groups.GND[0].includes(r.planeReview.anchor)&&
    r.planeReview.measured.issues?.length===0&&[1,2].every(layer=>
      r.planeReview.measured.coverage?.some(p=>p.net==="GND"&&p.layer===layer&&p.area>0));
  if((r.counts.pours!==0||r.planeReview)&&!plane)failures.push("requiresPostPourReview");
  if(!t?.success||t.failedNets?.length!==0||!s.nets.length||t.totalNetsCount!==s.nets.length||
    t.successNetsCount!==s.nets.length)failures.push("routing");
  if(!p.placementMatches||p.components!==s.parts||p.pads!==s.pads||r.counts.pads!==s.pads)failures.push("placement");
  if(!r.netMatch||r.nativePins!==s.pins||r.pinDifferences.length||r.missingParts.length)failures.push("netlist");
  if(r.nativeDrc!=="passed")failures.push("nativeDRC");
  if(!r.regionsVerified||r.antennaConflicts.length)failures.push("antenna");
  if(r.copperReview&&(r.copperReview.tracks!==c.tracks||r.copperReview.conflicts.length))
    failures.push("independentTrackGap");
  if(r.drcErrors!==0)failures.push("clearance");
  failures.push(...Object.keys(r.padErrors));
  if(!Number.isFinite(c.mm)||c.mm<=0||c.tracks!==r.counts.tracks||c.vias!==r.counts.vias||
    s.nets.some(net=>net==="GND"&&plane?!!c.byNet[net]?.tracks:!c.byNet[net]?.tracks)||
    Object.keys(c.byNet).some(net=>!s.nets.includes(net)))failures.push("copperCoverage");
  return failures;
}

export function compareRoutes(entries){
  const key=entries[0]?.report.scope.fingerprint;
  if(!key||entries.some(e=>e.report.scope.fingerprint!==key))throw Error("Different layout or rules");
  const runs=entries.map(({name,report:r})=>({name,failures:assessRoute(r),quality:r.quality,mm:r.copper.mm,
    vias:r.copper.vias,usbPair:r.usbPair??(r.scope.nets.includes("USB_DP")?climateUsb(r.copper):undefined),durationMs:r.router.duration,warnings:r.drcWarnings+r.padWarnings,
    errors:r.drcErrors,padErrors:r.padErrors,antennaHits:r.antennaConflicts.length}));

  const valid=runs.filter(x=>!x.failures.length).sort((a,b)=>a.warnings-b.warnings||
    (a.quality?.reviewCount??0)-(b.quality?.reviewCount??0)||a.mm-b.mm||a.vias-b.vias);
  return {fingerprint:key,runs,prePourCandidate:valid[0]?.name??null,productionEligible:false};
}

// Per-stage planar totals include branches. They do not measure electrical delay.
export function pairBalance(copper,stages){
  const rows=stages.map(([positive,negative])=>{
    const p=copper.byNet[positive],n=copper.byNet[negative];
    const valid=r=>r?.tracks>0&&Number.isFinite(r.mm)&&r.mm>0&&Number.isInteger(r.vias)&&r.vias>=0;
    if(!valid(p)||!valid(n))return {positive,negative,missing:true};
    return {positive,negative,positiveMm:p.mm,negativeMm:n.mm,deltaMm:p.mm-n.mm,
      positiveVias:p.vias,negativeVias:n.vias,viaMismatch:p.vias!==n.vias};
  });
  if(!rows.length||rows.some(r=>r.missing))return {state:"unverified",rows};
  const sum=k=>rows.reduce((a,r)=>a+r[k],0);
  return {state:rows.some(r=>r.viaMismatch)?"warning":"unverified",rows,
    positiveMm:sum("positiveMm"),negativeMm:sum("negativeMm"),positiveVias:sum("positiveVias"),
    negativeVias:sum("negativeVias"),deltaMm:sum("deltaMm"),
    maxStageDeltaMm:Math.max(...rows.map(r=>Math.abs(r.deltaMm)))};
}

export const climateUsb=copper=>pairBalance(copper,[["DP","DN"],["USB_DP","USB_DM"]]);
