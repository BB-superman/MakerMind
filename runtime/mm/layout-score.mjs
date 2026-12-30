import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {homedir} from "node:os";
import {buildDesignConstraints,evaluateCandidate,diagnoseFailures} from "./design-loop.mjs";

const mm=v=>Number((v*0.0254).toFixed(6));
const xy=([x,y])=>({x_mm:mm(x),y_mm:mm(y)});
export function scoreInput(design,geometry){
  const {place,tracks=[],vias=[]}=design.pcb;
  const lines=[];
  for(const {net,layer,width,points} of tracks){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1];
      lines.push({id:"L"+lines.length,net,layer_id:layer,width_mm:mm(width),
        start_mm:a.map(mm),end_mm:b.map(mm),length_mm:mm(Math.hypot(dx,dy)),angle_deg:(Math.atan2(dy,dx)*180/Math.PI+180)%180});
    }
  }
  return {source_file:design.name,lines,
    bounds_mm:design.board?.layers===2 && design.board.width && design.board.height
      ? [0,0,mm(design.board.width),mm(design.board.height)] : undefined,
    components:geometry.footprints.map(f=>({id:f.ref,designator:f.ref,layer_id:1,...xy(place[f.ref])})),
    pads:geometry.footprints.flatMap(f=>f.pads.map(p=>({
      id:f.ref+"."+p.num,designator:f.ref,pad_num:p.num,net:p.net,layer_id:p.layer,
      pad_type:p.hole?"TH":"SMD",pad_shape:p.shape,angle_deg:p.angle,
      width_mm:mm(p.width),height_mm:mm(p.height),...xy(p.boardAt)}))),
    vias:vias.map((v,i)=>({id:"V"+i,net:v.net,...xy(v.at),hole_mm:mm(v.drill),diameter_mm:mm(v.diameter)}))};
}

export async function checkCopper(board,python,signal){
  try{
    const script=fileURLToPath(new URL("./copper-check.py",import.meta.url));
    const {stdout}=await promisify(execFile)(python,["-I","-X","utf8",script,board],{windowsHide:true,timeout:15000,signal});
    const data=JSON.parse(stdout);
    const open=Object.keys(data.opens).length,short=data.shorts.length;
    return {...data,status:open||short?"failed":"checked",summary:open+" 个断网 / "+short+" 处异网接触（未计铺铜）"};
  }catch(e){
    if(signal?.aborted)throw e;
    return {status:"unavailable",summary:"几何预检不可用",reason:e.message};
  }
}

export async function repairCarrier(design,geometry,dir,python,before,signal){
  const save=(file,data)=>writeFileSync(join(dir,file),JSON.stringify(data,null,2));
  const record={before,attempts:[],applied:false};
  if(before.shorts.length){
    record.summary="异网接触，保留原走线等待人工处理";
    save("repair.json",record);
    return before;
  }
  const board=join(dir,"layout-board.json");
  const checkpoint="before-repair.json";
  writeFileSync(join(dir,checkpoint),JSON.stringify(design),{flag:"wx"});
  record.checkpoint=checkpoint;
  record.summary="已保存检查点，等待复核";
  save("repair.json",record);
  try{
    const script=fileURLToPath(new URL("./copper-check.py",import.meta.url));
    const {stdout}=await promisify(execFile)(python,["-I","-X","utf8",script,board,"--repair"],{windowsHide:true,timeout:15000,signal});
    const {attempts,tracks}=JSON.parse(stdout);
    record.attempts=attempts;
    if(tracks.length){
      const trial={...design,pcb:{...design.pcb,tracks:[...design.pcb.tracks,...tracks]}};
      const input=scoreInput(trial,geometry);
      save("repair-trial.json",input);
      record.after=await checkCopper(join(dir,"repair-trial.json"),python,signal);
      if(record.after.status==="checked"){
        save("layout-board.json",input);
        design.pcb.tracks=trial.pcb.tracks;
        record.applied=true;
      }
    }
    record.summary=record.applied?"已补线并通过几何复核，待官方检查":"未能消除全部问题，保留原走线";
  }catch(e){
    record.summary="修复中断，保留原走线";
    record.error=e.message;
    if(signal?.aborted)throw e;
  }finally{save("repair.json",record)}
  return record.applied?record.after:before;
}

function pythonPath(){
  const installed=join(process.env.LOCALAPPDATA||homedir(),"Programs","Python","Python313","python.exe");
  const python=process.env.MAKERMIND_PYTHON || (existsSync(installed)?installed:"python");
  return python;
}

export async function routeBlank(design,geometry,dir,signal){
  return routeInput(scoreInput(design,geometry),dir,signal);
}

export async function routeInput(input,dir,signal,timeout=20000){
  if(input.lines.length||input.vias.length)throw new Error("Expected blank copper");
  const source=join(dir,"routing-input.json");
  writeFileSync(source,JSON.stringify(input));
  const script=fileURLToPath(new URL("./copper-check.py",import.meta.url));
  let result;
  try{
    const {stdout}=await promisify(execFile)(pythonPath(),["-I","-X","utf8",script,source,"--route"],
      {windowsHide:true,timeout,signal,maxBuffer:8*1024*1024});
    result=JSON.parse(stdout);
  }catch(error){
    if(signal?.aborted)throw error;
    result={complete:false,reason:error.message};
  }
  writeFileSync(join(dir,"routing-result.json"),JSON.stringify(result,null,2));
  return result;
}

// The unfilled geometry checker cannot establish post-pour connectivity or DRC.
export function evaluatePrePour(design,input,copper,quality,locked={}){
  const plane=input.ground_plane==="GND"?"GND":null;
  const {fingerprint}=buildDesignConstraints({
    board:design.board,layers:design.board?.layers,locked,plane,
    pads:input.pads.map(p=>[p.id,p.net,p.layer_id,p.width_mm,p.height_mm]).sort()
  });
  const checks={locks:Object.entries(locked).every(([id,pose])=>
    Array.isArray(pose)&&JSON.stringify(design.pcb.place[id])===JSON.stringify(pose))};
  const issues=[];
  if(quality?.blockers.length){
    checks.geometry=false;
    issues.push(...quality.blockers.map(code=>({code})));
  }
  let deferred=[];
  if(copper?.opens&&Array.isArray(copper.shorts)&&copper.pads>0){
    const opens=Object.keys(copper.opens);
    deferred=opens.filter(net=>net===plane);
    const disconnected=opens.filter(net=>net!==plane);
    checks.signalsConnected=!disconnected.length;
    checks.noShorts=!copper.shorts.length;
    issues.push(...disconnected.map(net=>({code:"signalsConnected",net,groups:copper.opens[net]})),
      ...copper.shorts.map(([a,net,b,otherNet])=>({code:"noShorts",net,otherNet,objects:[a,b]})));
  }
  const rating=evaluateCandidate({id:design.name,stage:"prePour",fingerprint,checks});
  const feedback=issues.filter(i=>i.objects||i.groups).slice(0,8).map(i=>i.objects
    ?"异网短路 "+i.net+" / "+i.otherNet+" ("+i.objects.join(", ")+")"
    :"断网 "+i.net+" "+JSON.stringify(i.groups).slice(0,180)).join("；");
  return {...rating,checks,deferred,feedback,issues:diagnoseFailures({issues})};
}

export async function scoreLayout(design,geometry,dir,signal,nativeQuality,{carrier=false,locked={}}={}){
  const root=process.env.MAKERMIND_LAYOUT_SKILL || join(process.env.LOCALAPPDATA||homedir(),"MakerMind","tools","lceda-layout-skill-624599a7");
  const script=join(root,"tools","route_score.py");
  const python=pythonPath();
  const board=join(dir,"layout-board.json"),out=join(dir,"layout-score.json");
  let copper,evaluation,quality=nativeQuality;
  try{
    const input=scoreInput(design,geometry);
    if(design.pcb.ground_plane==="GND")input.ground_plane="GND";
    writeFileSync(board,JSON.stringify(input));
    if(!nativeQuality){
      copper=await checkCopper(board,python,signal);
      if(carrier&&copper.status==="failed")copper=await repairCarrier(design,geometry,dir,python,copper,signal);
      writeFileSync(join(dir,"copper-check.json"),JSON.stringify(copper,null,2));
    }
    if(!quality){
      const {boardQuality}=await import("./c3-tools.mjs");
      const tracks=(design.pcb.tracks??[]).flatMap(({net,layer,width,points})=>points.slice(1).map(([x2,y2],i)=>({
        net,layer,width,x1:points[i][0],y1:points[i][1],x2,y2
      })));
      const vias=(design.pcb.vias??[]).map(({net,at:[x,y]})=>({net,x,y}));
      const pads=geometry.footprints.flatMap(f=>f.pads.map(p=>({...p,ref:f.ref,x:p.boardAt[0],y:p.boardAt[1],w:p.width,h:p.height})));
      quality=boardQuality({tracks,vias,pads});
      writeFileSync(join(dir,"board-quality.json"),JSON.stringify(quality,null,2));
    }
    if(!nativeQuality){
      evaluation=evaluatePrePour(design,input,copper,quality,locked);
      writeFileSync(join(dir,"evaluation-v2.json"),JSON.stringify(evaluation,null,2));
    }
    if(!design.pcb.tracks?.length)return {copper,quality,evaluation,status:"unrouted"};
    if(!existsSync(script))return {copper,quality,evaluation,status:"unavailable",reason:"未安装 lceda-layout-skill"};
    await promisify(execFile)(python,["-I","-X","utf8",script,"--board",board,"--rules",join(root,"rules","lceda-rules.yaml"),"--output",out],
      {windowsHide:true,timeout:30000,signal});
    const audit=JSON.parse(readFileSync(out,"utf8"));
    return {copper,quality,evaluation,status:"scored",tool:"lceda-layout-skill",metrics:audit.metrics,cost:audit.cost_score.total,coverage:audit.coverage,report:out};
  }catch(e){
    if(signal?.aborted)throw e;
    return {copper,quality,evaluation,status:"unavailable",reason:e.message};
  }
}
