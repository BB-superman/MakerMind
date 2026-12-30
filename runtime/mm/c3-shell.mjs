import {join} from "node:path";
import {readFileSync,writeFileSync} from "node:fs";
import {runCadWorker} from "./cross-domain.mjs";

const mm=v=>Number((v*0.0254).toFixed(4));
// Manufacturer upper bounds (mm), keyed to both SKU and MPN. See reports 99 and 102.
const outlinesBySku={
  C51048199:["FRR0603F4701TS",3,1.7,.9,.55],
  C25804:["0603WAF1002T5E",4,1.7,.9,.55],
  C123727:["ERJ3EKF5101V",2,1.75,.95,.55],
  C103419:["RTT03220JTP",5,1.7,.9,.55],
  C51118:["AP2112K-3.3TRG1",14,3.1,3,1.4],
  C2838502:["ESP32-C3-MINI-1-N4",33,13.35,16.75,2.55],
  C318884:["TS-1187A-B-A-B",1,6.75,5.15,1.55],
  C2905435:["KH-2.54PH180-1X4P-L11.5",1,10.46,2.6,8.9],
  // Shell height only. The shield tabs below the PCB need their own model.
  C165948:["TYPE-C-31-M-12",1,null,null,3.36]
};
export function componentSize(p){
  const ref=p.Designator,title=p["3D Model Title"]||"",sku=p["Supplier Part"];
  const known=outlinesBySku[sku];
  if(known&&known[0]===p["Manufacturer Part"]){
    const [mpn,page,widthMm,depthMm,heightMm]=known;
    return {ref,title,widthMm,depthMm,heightMm,source:"datasheet-bound",sku,mpn,page,
      url:"https://www.lcsc.com/datasheet/"+sku+".pdf"};
  }
  const height=title.match(/-H(\d+(?:\.\d+)?)(?:-|$)/);
  const dims=title.match(/_L([\d.]+)-W([\d.]+)-H/);
  return {ref,title,heightMm:height?Number(height[1]):null,
    widthMm:dims?Number(dims[1]):null,depthMm:dims?Number(dims[2]):null,
    source:height?"model-title":"unknown"};
}
// Upper stop at the guide's bottom face. Travel includes tolerance and lost motion.
export function keycapSpec(actuator,hole,freeHeightMm,lidThicknessMm){
  const gapMm=.15,guideMm=4,flangeMm=.8,protrusionMm=1.2;
  const reachMm=freeHeightMm-actuator.maxHeightMm-gapMm;
  const strokeMm=freeHeightMm-reachMm-actuator.minHeightMm+actuator.travelMm[1];
  if(reachMm<=guideMm+flangeMm||hole.diameterMm<=2)throw Error("键帽导向空间不足 "+actuator.ref);
  return {...actuator,xMm:hole.xMm,yMm:hole.yMm,guideMm,flangeMm,reachMm,strokeMm,
    barrelMm:hole.diameterMm-.5,outerMm:hole.diameterMm+1.6,flangeDiameterMm:hole.diameterMm+1.2,
    tipMm:1.2,topMm:lidThicknessMm+protrusionMm};
}
// The receptacle seating datum is the centreline of the two locating holes.
// Shell tabs and the model origin are not the mating face. See report 115.
export function usbAccessSpec(text,props,center,board,surfaceMm){
  if(props?.["Supplier Part"]!=="C165948"||props["Manufacturer Part"]!=="TYPE-C-31-M-12")return;
  const holes=[];
  let active=false;
  for(const line of text.split(/\r?\n/)){
    if(!line.startsWith('{"type":"DOCHEAD"')&&!(active&&line.startsWith('{"type":"FILL"')))continue;
    const body=JSON.parse(line.split("||")[1].replace(/\|$/,""));
    if(line.startsWith('{"type":"DOCHEAD"')){
      active=body.docType==="FOOTPRINT"&&body.uuid===props.Footprint;
    }else if(body.layerId===12){
      for(const [kind,x,y,r] of body.path)if(kind==="CIRCLE"&&Math.abs(mm(2*r)-.6)<.01)holes.push([mm(x),mm(y)]);
    }
  }
  if(holes.length!==2||Math.abs(holes[0][1]-holes[1][1])>.01||Math.abs(Math.abs(holes[0][0]-holes[1][0])-5.78)>.1)
    throw Error("J2 定位孔与 TYPE-C-31-M-12 图纸不符");
  const xMm=center.xMm+(holes[0][0]+holes[1][0])/2;
  const locatorY=center.yMm+holes[0][1];
  const edgeDistanceMm=Number((locatorY+board.depthMm/2).toFixed(4));
  const faceY=locatorY-6.28;
  return {ref:"J2",sku:"C165948",holes,edgeDistanceMm,recommendedMm:5.79,
    edgeErrorMm:Number((edgeDistanceMm-5.79).toFixed(4)),xMm,zMm:surfaceMm+1.6,
    faceYMm:faceY,faceToleranceMm:.1,axisAllowanceMm:.2,
    cable:"Same Sky CBL-40-UC-UC-1",widthMm:12.35,heightMm:6.5,
    // 8.94 x 7.35 body, ±0.10 on both dimensions and the locating datum.
    body:{ref:"J2",xMm,yMm:faceY+7.45/2,widthMm:9.04,depthMm:7.65,heightMm:3.36,angle:0}};
}
export function climateShellJob(text,snapshot,outDir){
  const outlines=text.split(/\r?\n/).filter(line=>line.startsWith('{"type":"POLY"')&&line.includes('"polyType":"BOARD_OUTLINE"'));
  if(outlines.length!==1)throw Error("需要单一板框");
  const [kind,left,top,w,h,rx,ry]=JSON.parse(outlines[0].split("||")[1].replace(/\|$/,"")).path;
  if(kind!=="R"||rx||ry||!(w>0&&h>0))throw Error("当前组合板需要矩形板框");
  const point=([x,y])=>({xMm:mm(x-left-w/2),yMm:mm(y-top+h/2)});
  const centers=Object.fromEntries(snapshot.placement.map(c=>[c.ref,point(c.at)]));
  const board={widthMm:mm(w),depthMm:mm(h),thicknessMm:1.6};
  const usb=snapshot.placement.find(c=>c.ref==="J2");
  if(usb.at[2]!==0||usb.layer!==1||Math.abs(centers.J2.yMm+board.depthMm/2)>6)
    throw Error("USB-C 未面向前壁或离边过远");
  const wallMm=1.8,baseThicknessMm=1.8,standoffHeightMm=2.5;
  const props=Object.values(snapshot.pcb.components).map(c=>c.props);
  const surfaceMm=baseThicknessMm+standoffHeightMm+board.thicknessMm;
  const usbAccess=usbAccessSpec(text,props.find(p=>p.Designator==="J2"),centers.J2,board,surfaceMm);
  const frontPort={xMm:usbAccess?.xMm??centers.J2.xMm,zMm:surfaceMm+1.6,
    widthMm:usbAccess?usbAccess.widthMm+1:12,heightMm:usbAccess?usbAccess.heightMm+1:5.4};
  const cutouts=["SW1","SW2",...(centers.SW3?["SW3"]:[]),"J1"].map(ref=>({
    id:ref,targetRef:ref,...centers[ref],diameterMm:ref==="J1"?10.8:6.4
  }));
  for(const offset of [-2,0,2])cutouts.push({id:"vent"+offset,targetRef:"U1",...centers.U1,
    xMm:centers.U1.xMm+offset,diameterMm:1.3});
  const standoffs=[];
  const pads=snapshot.placement.flatMap(c=>c.pads.map(p=>point(p.at)));
  for(const sx of [-1,1])for(const sy of [-1,1]){
    let chosen;
    for(let inset=3;inset<=12&&!chosen;inset++)for(let offset=3;offset<=12;offset++){
      const xMm=sx*(board.widthMm/2-offset),yMm=sy*(board.depthMm/2-inset);
      if(pads.every(p=>Math.hypot(p.xMm-xMm,p.yMm-yMm)>3)){
        chosen={xMm,yMm,outerDiameterMm:3.6,holeDiameterMm:0};break;
      }
    }
    if(!chosen)throw Error("板角托台与焊盘冲突");
    standoffs.push(chosen);
  }
  const heights=props.map(componentSize);
  const envelopes=[],pinTails=[],actuators=[];
  if(usbAccess)envelopes.push(usbAccess.body);
  for(const [index,{ref,widthMm,depthMm,heightMm,sku}] of heights.entries()){
    const pose=snapshot.placement.find(c=>c.ref===ref);
    if(pose?.layer!==1||!(widthMm>0&&depthMm>0&&heightMm>0))continue;
    const transform=props[index]["3D Model Transform"]?.split(",").map(Number);
    if(transform?.length!==9||!transform.every(Number.isFinite)||transform.slice(4,6).some(Boolean))continue;
    if(sku==="C2905435"){
      // 11.5±0.2 overall minus 3.0±0.2 below the seating plane. The
      // negative native model offset describes this tail, not a sunk body.
      if(Math.abs(mm(transform[8])+3)>.01||pose.pads.length!==4)continue;
      for(const pad of pose.pads)pinTails.push({ref,pin:pad.num,...point(pad.at),
        angle:pose.at[2]??0,sideMm:.74,belowBoardMm:Number((3.2-board.thicknessMm).toFixed(3))});
    }else if(transform[8]!==0)continue;
    if(sku==="C318884")actuators.push({ref,minHeightMm:1.45,maxHeightMm:heightMm,
      maxDiameterMm:2.2,travelMm:[.1,.3]});
    const [x,y,angle=0]=pose.at;
    const a=angle*Math.PI/180,dx=transform[6],dy=transform[7];
    envelopes.push({ref,widthMm,depthMm,heightMm,angle,
      ...point([x+dx*Math.cos(a)-dy*Math.sin(a),y+dx*Math.sin(a)+dy*Math.cos(a)])});
  }
  const clearanceMm=0.6;
  const tallestKnown=Math.max(0,...heights.map(p=>p.heightMm??0));
  const innerHeightMm=Math.max(14,standoffHeightMm+board.thicknessMm+tallestKnown+1);
  const lidThicknessMm=1.6;
  const keycaps=actuators.map(a=>keycapSpec(a,cutouts.find(c=>c.id===a.ref),
    innerHeightMm-standoffHeightMm-board.thicknessMm,lidThicknessMm));
  const parameters={outerWidthMm:board.widthMm+2*(wallMm+clearanceMm),outerDepthMm:board.depthMm+2*(wallMm+clearanceMm),
    board,wallMm,baseThicknessMm,standoffHeightMm,lidThicknessMm,innerHeightMm,
    frontPort,usbAccess,cutouts,standoffs,envelopes,pinTails,actuators,keycaps};
  return {schemaVersion:1,outDir,parameters,heights,centers,
    assumptions:["板厚按 1.6 mm，板角为无孔实心托台，仅按焊盘中心避让，固定方式待定。",
      usbAccess?"USB-C 开口按 Same Sky CBL-40-UC-UC-1 包胶上界各边预留 0.5 mm。中心高出板面 1.6 mm，按 ±0.2 mm 偏移检查。未核验触点啮合。":
        "USB-C 开口按 12 × 5.4 mm，中心高出板面 1.6 mm。插头可达性待核对。",
      "外接屏通过 J1 走线孔连接。高度按型号和料号匹配尺寸图上界，其余读取模型标题，缺失值未推断。",
      "检查顶面包络及已匹配金航标排针的板下针脚。焊料、其他底面引脚和插拔空间未验证。",
      ...(keycaps.length?["键帽从上盖内侧装入，模型位于法兰上止点。斜压、摩擦、回弹和工艺公差未验证。"]:[])]};
}

export async function emitClimateShell(work,snapshot,workerScript,nodeExecutable){
  const outDir=join(work,"enclosure"),jobPath=join(work,"cad-job.json");
  const text=readFileSync(join(work,"C3Climate.eprj3","pcb","PCB1.epcb2"),"utf8");
  const job=climateShellJob(text,snapshot,outDir);
  writeFileSync(jobPath,JSON.stringify(job,null,2));
  const {result,exitCode,stderrTail}=await runCadWorker({workerScript,nodeExecutable,jobPath,outDir});
  if(exitCode||!result?.ok)throw Error("外壳生成失败 "+(result?.error||stderrTail.join(" ")).slice(-450));
  const {innerHeightMm,standoffHeightMm,board}=job.parameters;
  const freeHeightMm=innerHeightMm-standoffHeightMm-board.thicknessMm;
  const shell={freeHeightMm,knownClearances:job.heights.filter(p=>p.heightMm!==null)
    .map(p=>({ref:p.ref,clearanceMm:Number((freeHeightMm-p.heightMm).toFixed(3))})),generated:true,stepReadback:result.passed,assembly:"unverified",dimensions:result.dimensions,
    openings:result.openings,frontPort:result.readback.frontPort,boardEnvelope:result.readback.boardEnvelope,
    componentEnvelopes:result.readback.componentEnvelopes,pinTails:result.readback.pinTails,
    usbAccess:result.readback.usbAccess,
    keycaps:result.readback.keycaps,
    keyAccess:job.parameters.actuators.map(a=>({...a,
      recessMm:[a.maxHeightMm,a.minHeightMm].map(h=>Number((freeHeightMm+job.parameters.lidThicknessMm-h).toFixed(3))),
      capVerified:result.readback.keycaps?.items.some(c=>c.ref===a.ref&&c.passed)??false})),
    uncheckedEnvelopes:job.heights.filter(p=>!job.parameters.envelopes.some(e=>p.ref===e.ref)).map(p=>p.ref),
    missingHeights:job.heights.filter(p=>p.heightMm===null).map(p=>p.ref),assumptions:job.assumptions};
  writeFileSync(join(work,"shell-status.json"),JSON.stringify(shell,null,2));
  return shell;
}
