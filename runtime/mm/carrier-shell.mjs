import {join} from "node:path";
import {writeFileSync} from "node:fs";
import {runCadWorker} from "./cross-domain.mjs";

export async function emitCarrierShell(work,design,workerScript,nodeExecutable){
  const mm=mil=>Number((mil*0.0254).toFixed(4));
  const {width,height}=design.board;
  const wall=1.8,clearance=0.6;
  const cutouts=Object.entries(design.pcb.place)
    .filter(([ref])=>/^(J|SW)/.test(ref))
    .map(([ref,[x,y]])=>({id:ref,targetRef:ref,xMm:mm(x-width/2),yMm:mm(y-height/2),
      diameterMm:ref==="SW1"?7:5.4}));
  const standoffs=[-1,1].flatMap(i=>[-1,1].map(j=>({
    xMm:i*(mm(width)/2-3),yMm:j*(mm(height)/2-3),outerDiameterMm:4,holeDiameterMm:0
  })));
  const parameters={
    outerWidthMm:mm(width)+2*(wall+clearance),outerDepthMm:mm(height)+2*(wall+clearance),
    wallMm:wall,baseThicknessMm:1.8,lidThicknessMm:1.6,innerHeightMm:14,
    standoffHeightMm:2,standoffs,cutouts
  };
  const outDir=join(work,"enclosure"),jobPath=join(work,"cad-job.json");
  const job={schemaVersion:1,outDir,parameters,source:"design.json",
    assumptions:["板厚暂按 1.6 mm，元件及引线可用净高 10.4 mm。","无板孔，四处实心托台需粘接。","上盖走线孔用于散线穿出，按钮需匹配高度的键帽。外置模块和盖板固定待定。"]};
  writeFileSync(jobPath,JSON.stringify(job,null,2));
  const {result,stderrTail}=await runCadWorker({workerScript,nodeExecutable,jobPath,outDir});
  return {generated:!!result?.ok,stepReadback:result?.passed===true,assembly:"unverified",
    openings:cutouts,assumptions:job.assumptions,error:result?.ok?undefined:stderrTail};
}
