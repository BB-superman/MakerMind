import {createRequire} from "node:module";
import {join} from "node:path";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {escapeReview,nativePadReview} from "./c3-escape-review.mjs";
import {officialScripts} from "./c3-tools.mjs";
import {routeInput} from "./layout-score.mjs";
import {scoreNativeC3} from "./c3-community-score.mjs";
const require=createRequire(import.meta.url);
const {pcbGeometry}=require(join(officialScripts,"lib","drc.js"));
const pcb=require(join(officialScripts,"lib","eprj3.js"));
const mm=x=>x*0.0254;

export function placedInput(file,zone,board=pcbGeometry(file)){
  const {outline:o,pads,tracks,vias,pours}=board;
  if(tracks.length||vias.length||pours.length)throw Error("独立布线需要无走线、无过孔、无铺铜的布局副本");
  return {source_file:file,bounds_mm:[o.x1,o.y1,o.x2,o.y2].map(mm),keepouts_mm:[zone.map(mm)],
    lines:[],vias:[],pads:pads.map((p,i)=>({
      id:p.ref+"."+p.num+"#"+i,designator:p.ref,pad_num:p.num,net:p.net||"",layer_id:p.layer,
      pad_type:p.hole?"TH":"SMD",pad_shape:"RECT",angle_deg:0,
      width_mm:mm(p.w),height_mm:mm(p.h),x_mm:mm(p.x),y_mm:mm(p.y)
    }))};
}

export function appendRoute(file,result){
  if(!result.complete||!result.tracks?.length||result.report?.shorts?.length!==0||
     Object.keys(result.report.opens).length)throw Error("独立布线未完成，保留布局副本。"+(result.reason||"请查看 routing-result.json"));
  writeCopper(file,result);
}

export function appendPlanePreview(file,result){
  if(!result.report?.groundPending||!result.previewTracks?.length||
    [...result.previewTracks,...result.previewVias].some(t=>t.net==="GND"))throw Error("需要独立的信号预览");
  writeCopper(file,{tracks:result.previewTracks,vias:result.previewVias});
}

function writeCopper(file,result){
  let ticket=pcb.maxTicketOfLines(pcb.readLines(file));
  const rows=[];
  for(const {net,layer,width,points} of result.tracks){
    for(let i=1;i<points.length;i++){
      const [startX,startY]=points[i-1],[endX,endY]=points[i];
      if(startX===endX&&startY===endY)continue;
      rows.push(pcb.pcbTrackLine({netName:net,layerId:layer,width,startX,startY,endX,endY,ticketBase:++ticket}));
    }
  }
  for(const {net,at:[x,y],diameter,drill} of result.vias)
    rows.push(pcb.pcbViaLine({netName:net,x,y,viaDiameter:diameter,holeDiameter:drill,ticketBase:++ticket}));
  pcb.appendLines(file,rows);
}

export async function routeIndependent(work,zone,offline){
  const file=join(work,"C3Climate.eprj3","pcb","PCB1.epcb2");
  const board=pcbGeometry(file);
  const input={...placedInput(file,zone,board),ground_plane:"GND"};
  const design=join(work,"design.json");
  const padReview=nativePadReview(existsSync(design)?JSON.parse(readFileSync(design,"utf8")):{parts:[]},board.pads);
  const result=offline??await routeInput(input,work,undefined,180000);
  const totalNetsCount=new Set(input.pads.map(p=>p.net).filter(Boolean)).size;
  const failedNets=offline?["GND"]:result.report?.opens?Object.keys(result.report.opens):null;
  const success=result.complete===true&&failedNets?.length===0&&result.report.shorts.length===0&&result.tracks.length>0;
  const geometry=join(work,"geometry.json");
  const review=existsSync(geometry)?escapeReview(JSON.parse(readFileSync(geometry,"utf8"))):undefined;
  writeFileSync(join(work,"router.json"),JSON.stringify({engine:offline?"makermind-pcb-loop":"makermind-shapely",
    candidate:offline?.id,padReview,escapeReview:review,value:{result:{
    success,totalNetsCount,successNetsCount:success?totalNetsCount:null,failedNets,
    reason:offline?"GND 待原生铺铜和逐脚复核":result.reason
  }}},null,2));
  if(offline)writeCopper(file,result);
  else appendRoute(file,result);
  const score=await scoreNativeC3(pcbGeometry(file),work,{},true);
  writeFileSync(join(work,"community-score.json"),JSON.stringify(score,null,2));
  if(score.metrics?.long_diagonal_gt_3mm_count>0)
    throw Error("RT-11B 复核未通过，存在超过 3 mm 的长斜线。详见 layout-score.json");
  if(score.quality.blockers.length)
    throw Error("布线质量未通过 "+score.quality.blockers.join("、")+"，详见 community-score.json");
}
