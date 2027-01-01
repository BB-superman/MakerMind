import { packages } from './skill-catalog.mjs'
import {createHash} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";
import {skillsDirectory} from "./skills.mjs";

const require=createRequire(import.meta.url);
const mm=x=>Number((x*.0254).toFixed(9));
const mil=x=>Number((x/.0254).toFixed(6));

// Input is the official --geometry output: absolute boardAt, local angle and
// bbox, all dimensions in mil. Do not use the schematic symbol for a body.
export function recipePcbInput(design,geometry,{host,carrier=false,lockedRefs}={}){
  const lib=join(skillsDirectory(),packages.project,"scripts","lib");
  const {modelOf,ruleOptions,world}=require(join(lib,"pcb-model.js"));
  const {DEFAULTS}=require(join(lib,"drc.js"));
  const model=modelOf(design,geometry);
  if(model.copperLayers.length!==2)throw Error("尚未适配官方多层板内层编号");
  const options=ruleOptions(design,true);
  const defaults={...DEFAULTS,...options.rules};
  const width=mm(design.board.width),height=mm(design.board.height);
  const parts=[],pads=[],pending=[];
  const original=new Map(design.parts.map(p=>[p.id,p]));
  const padCounts=new Map();
  for(const fp of geometry.footprints){
    const {ref,bbox:b}=fp;
    const source=original.get(ref);
    if(!source)throw Error("封装不在原始清单中 "+ref);
    const pose=model.placements[ref],angle=pose[2];
    const center=world([(b.x1+b.x2)/2,(b.y1+b.y2)/2],pose);
    parts.push({ref,layer:1,x:mm(center.x),y:mm(center.y),angle,
      width:mm(b.x2-b.x1),height:mm(b.y2-b.y1),throughHole:fp.pads.some(p=>p.hole),
      footprint:source.footprint?.name??source.footprint, value:source.value,
      matingDirection:source.matingDirection??fp.matingDirection,
      matingHeightMm:source.matingHeightMm??fp.matingHeightMm,
      module:design.blocks?.find(group=>group.parts.includes(ref))?.title});
    for(const p of fp.pads){
      const native=model.pads[pads.length],key=ref+"."+p.num;
      const count=(padCounts.get(key)??0)+1;
      padCounts.set(key,count);
      const id=count===1?key:key+"#"+count;
      const [x,y]=p.boardAt??[];
      if(![x,y].every(Number.isFinite) || Math.abs(native.x-x)>.00051 || Math.abs(native.y-y)>.00051)
        throw Error("官方焊盘位置与放置数据不一致 "+id);
      if(!p.net || (/^N\/?C$/i.test(p.net) && source.pins?.[p.num]!==p.net))
        throw Error("缺少有效网络端点 "+id);
      const round=p.shape!=="RECT" && p.width===p.height;
      if(!round && p.shape!=="RECT")throw Error("尚未适配非圆长孔或椭圆焊盘 "+id);
      if(p.layer===12&&!native.hole)throw Error("通孔缺少孔径 "+id);
      pads.push({id,ref,pin:String(p.num),x:mm(x),y:mm(y),net:p.net,layer:native.hole?1:p.layer,
        width:mm(p.width),height:mm(p.height),shape:round?"circle":"rect",angle:angle+(p.angle??0),
        ...(native.hole?{drill:mm(native.hole),plated:p.plated??true,layers:[1,2],
          ...((p.drillHeight??p.drill_h)!=null?{drillHeight:mm(p.drillHeight??p.drill_h)}:{})}:{})});
    }
  }
  if(parts.length!==Object.keys(model.placements).length)throw Error("放置清单与封装不一致");
  const board={width,height,parts,pads,pours:[],
    tracks:model.tracks.map(t=>({net:t.net,layer:t.layer,width:mm(t.width),
      x1:mm(t.x1),y1:mm(t.y1),x2:mm(t.x2),y2:mm(t.y2)})),
    vias:model.vias.map(v=>({net:v.net,x:mm(v.x),y:mm(v.y),diameter:mm(v.width),drill:mm(v.hole)}))};
  board.revision=createHash("sha256").update(JSON.stringify(board)).digest("hex");
  const powers=design.powers??{};
  const powerNets=Object.keys(powers).filter(net=>powers[net]==="up");
  const groundNets=[...new Set(pads.filter(p=>powers[p.net]==="down" ||
    /^(GND|AGND|DGND|PGND|0V|VSS)$/i.test(p.net)).map(p=>p.net))];
  const planes={},referenceLayers={};
  for(const net of groundNets){
    const terminals=pads.filter(p=>p.net===net);
    const entries=terminals.filter(p=>{
      if(host)return p.ref===host;
      const source=original.get(p.ref);
      return /^(?:J|P|CN|USB)\d/i.test(p.ref) &&
        (/(^|[_ -])(IN|INPUT|VIN|POWER|PWR)([_ -]|$)/i.test([source.name,source.value].join(" ")) ||
         pads.some(q=>q.ref===p.ref&&powerNets.includes(q.net)));
    });
    const anchor=entries.length===1?entries[0]:null;
    if(entries.length!==1)pending.push(net+" 入口未验证");
    planes[net]={anchor:anchor?.id??null,layers:[1,2],minNeck:Math.max(.3,mm(defaults.minTrack))};
  }
  if(groundNets.length===1){
    referenceLayers["1"]=[groundNets[0],2];
    referenceLayers["2"]=[groundNets[0],1];
  }
  if(powerNets.length)pending.push("无负载电流与压降限值，供电未验证");
  const widths={...options.netWidths};
  if(carrier)for(const net of [...groundNets,...powerNets])widths[net]=Math.max(widths[net]??0,20);
  // Preserve mechanical ports, switches and explicit locks. Opt in to moving
  // non-mechanical parts only when the caller also consumes updated geometry.
  const fixed=new Set(lockedRefs??parts.map(p=>p.ref));
  for(const p of parts)if(p.ref===host||/^(?:J|P|CN|USB|SW|H|MH)\d/i.test(p.ref)||
      original.get(p.ref)?.locked)fixed.add(p.ref);
  for(const ref of fixed)if(!original.has(ref))throw Error("缺少锁定器件 "+ref);
  const viaDrill=Math.max(12,defaults.minDrill);
  const rules={layers:2,maxWidth:width,maxHeight:height,fixedSize:{width,height},
    viaDrill:mm(viaDrill),viaDiameter:mm(Math.max(defaults.viaMin,26,viaDrill+2*defaults.minRing)),
    forbidPlaneTracks:true,
    minEdge:mm(defaults.edge),minWidth:mm(defaults.minTrack),minClearance:mm(defaults.clearance),
    minAssembly:mm(defaults.clearance),minDrill:mm(defaults.minDrill),minAnnular:mm(defaults.minRing),
    maxDiagonalMm:3,minWidthByNet:Object.fromEntries(Object.entries(widths).map(([n,v])=>[n,mm(v)])),
    planes,groundNets,powerNets,referenceLayers,expectedRefs:parts.map(p=>p.ref),
    locks:parts.filter(p=>fixed.has(p.ref)).map(({ref,x,y,angle,layer})=>({ref,x,y,angle,layer})),
    access:[],criticalPairs:[],thermalPairs:[],alignmentGroups:[],highSpeed:[],differentialPairs:[],supplies:[]};
  return {board,rules,pending};
}

export function selectedGeometry(design,geometry,original,candidate,rules){
  const selected=structuredClone({design,geometry});
  const {world}=require(join(skillsDirectory(),packages.project,"scripts","lib","pcb-model.js"));
  if(candidate.revision!==original.revision || candidate.width!==original.width || candidate.height!==original.height ||
    candidate.parts.length!==original.parts.length || candidate.pads.length!==original.pads.length)
    throw Error("离线候选已改变锁定板框、器件或焊盘，禁止直接转写");
  let index=0;
  for(const fp of selected.geometry.footprints){
    const part=candidate.parts.find(p=>p.ref===fp.ref),b=fp.bbox;
    if(!part||part.layer!==1)throw Error("无法回写器件 "+fp.ref);
    const lock=rules.locks.find(p=>p.ref===fp.ref);
    if(lock&&(part.x!==lock.x||part.y!==lock.y||part.angle!==lock.angle))throw Error("候选改变锁定器件 "+fp.ref);
    const offset=world([(b.x1+b.x2)/2,(b.y1+b.y2)/2],[0,0,part.angle]);
    const pose=lock?design.pcb.place[fp.ref]:[mil(part.x)-offset.x,mil(part.y)-offset.y,part.angle];
    selected.design.pcb.place[fp.ref]=[...pose];
    for(const pad of fp.pads){
      const p=candidate.pads[index],base=original.pads[index++];
      const {x,y}=world(pad.at,pose);
      if(p.id!==base.id||p.net!==base.net||p.layer!==base.layer||
        Math.abs(mil(p.x)-x)>.00051||Math.abs(mil(p.y)-y)>.00051)
        throw Error("候选焊盘与官方封装不符 "+base.id);
      pad.boardAt=[x,y];
    }
  }
  return selected;
}

function explicitRoute(candidate){
  return {tracks:candidate.tracks.map(t=>({net:t.net,layer:t.layer,width:mil(t.width),
    points:[[mil(t.x1),mil(t.y1)],[mil(t.x2),mil(t.y2)]]})),
    vias:candidate.vias.map(v=>({net:v.net,diameter:mil(v.diameter),drill:mil(v.drill),at:[mil(v.x),mil(v.y)]}))};
}

// Keep evidence outside disposable wish staging. No EDA call, publication or
// approval here. Only the official authoring path may consume explicit tracks.
export async function runRecipePcb({design,geometry,checkpointDir,signal,host,carrier,run,lockedRefs}){
  signal?.throwIfAborted();
  mkdirSync(checkpointDir,{recursive:true});
  const report=join(checkpointDir,"recipe-pcb.json");
  const info={report,productionEligible:false,nativeVerified:false,pending:[]};
  let route,selected,reviewInput;
  try{
    const {board,rules,pending}=recipePcbInput(design,geometry,{host,carrier,lockedRefs});
    info.placement=rules.locks.length===board.parts.length?"fixed":"constrained";
    info.pending=pending;
    info.requiresPlanes=!!Object.keys(rules.planes).length;
    const loop=run??(await import("./pcb-loop.mjs")).runPcbLoop;
    const {winner,diagnostic,candidates,dir,rejected,reference}=loop({board,rules,checkpointDir,signal});
    signal?.throwIfAborted();
    if(dir)info.summary=join(dir,"summary.json");
    if(rejected?.length)info.rejected=rejected.map(({id,reason})=>({id,reason}));
    info.count=candidates?.length??0;
    const chosen=winner??diagnostic;
    if(chosen){
      const {id,rating,issues,history}=chosen;
      info.id=id;
      info.evidence=join(checkpointDir,"recipe-candidate.json");
      writeFileSync(info.evidence,JSON.stringify({board:chosen.board,rules,id,rating,issues,history,reference,algorithms:chosen.algorithms}));
    }
    if(winner?.board&&winner.rating?.passed)
      selected=selectedGeometry(design,geometry,board,winner.board,rules);
    if(!selected){
      info.status="diagnostic";
      info.message="PCB 离线规划未选出合格候选，已保留诊断"+(info.requiresPlanes?"，双面地铜待原生重建":"");
    }else if(winner.board.pours?.length || Object.keys(rules.planes).length){
      const copper=explicitRoute(winner.board);
      if(copper.tracks.some(t=>Object.hasOwn(rules.planes,t.net)))throw Error("地铜候选含独立地线");
      info.handoff=join(checkpointDir,"native-rebuild.json");
      writeFileSync(info.handoff,JSON.stringify({status:"requires-native-rebuild",productionEligible:false,
        revision:board.revision,...selected,copperMil:copper,planesMm:rules.planes,evidence:info.evidence}));
      info.status="native-rebuild";
      info.message="地铜候选已单独保留，原生铺铜及回读待完成";
    }else{
      route=explicitRoute(winner.board);
      reviewInput={reference,checkpointDir,previous:winner.board};
      info.status="explicit";
      info.message="显式走线候选待官方构建和回读";
    }
  }catch(error){
    signal?.throwIfAborted();
    if(error.name==="AbortError")throw error;
    info.status="unavailable";
    info.message="PCB 离线规划不可用："+error.message;
  }
  writeFileSync(report,JSON.stringify(info,null,2));
  return {info,route,selected,reviewInput};
}

// Evaluate the exact route sent to the writer, including every changed retry.
// Keep the frozen placement inventory and never rebase it on a model proposal.
export async function reviewRecipeRoute(loop,design,geometry,{cfg,requirements,signal,cacheDir,recipe}){
  const {reference,checkpointDir,previous}=loop.reviewInput;
  const {board}=recipePcbInput(design,geometry);
  board.revision=reference.revision;
  const {reviewCycle}=await import("./review-cycle.mjs");
  const result=await reviewCycle({board,reference,checkpointDir,cfg,requirements,signal,cacheDir,
    stage:"prePour",previous,schematic:design.sch&&Object.keys(design.sch).length?design.sch:undefined,
    references:[{recipe,parts:design.parts.map(({id,symbol,value})=>({id,symbol,value}))},
      "H4.3 布线与通道","MM-R-77c307c214c7ec30 焊盘铜形连通"]});
  const {status,dir,digest,history}=result;
  const last=history.at(-1).review;
  loop.info.review={status,dir,digest,rounds:history.length,limitations:last.limitations};
  writeFileSync(loop.info.report,JSON.stringify(loop.info,null,2));
  if(status!=="reviewed"){
    const error=Error("独立工程复评未通过，"+(last.limitations[0]??status)+"。诊断记录 "+dir);
    error.code="MM_REVIEW_PENDING";
    error.pcbLoop=loop.info;
    throw error;
  }
  if(history.length>1)Object.assign(design.pcb,explicitRoute(result.board));
  loop.reviewInput.previous=result.board;
  return loop.info.review;
}

// The legacy official writer accepts only explicit traces. Passing the
// signal subset of a filled board would silently discard its ground system.
export function requireExplicitRoute({info,route}){
  if(info.status==="explicit"&&route&&!info.requiresPlanes)return route;
  const error=Error(info.message+"。诊断记录 "+info.report);
  error.code=info.status==="native-rebuild"?"MM_PCB_NATIVE_REBUILD":"MM_PCB_DIAGNOSTIC";
  error.pcbLoop=info;
  throw error;
}
