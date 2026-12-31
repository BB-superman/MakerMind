import {createHash} from "node:crypto";
import {placementBounds} from "./placement-transform.mjs";

const round=x=>Number(x.toFixed(8));
const mm=x=>round(x*.0254),mil=x=>round(x/.0254);
const center=b=>[(b.x1+b.x2)/2,(b.y1+b.y2)/2];
function rotate([x,y],angle){
  const a=angle*Math.PI/180;
  return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];
}
export const c3Digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function c3AntennaConflicts(board,zone){
  const [left,bottom,right,top]=zone.map(mm);
  return board.parts.filter(p=>!p.antenna).flatMap(part=>{
    const box=placementBounds(part,board.pads.filter(p=>p.ref===part.ref));
    return box.right>left&&box.left<right&&box.bottom>bottom&&box.top<top?
      [{ref:part.ref,code:"antennaBody",box}]:[];
  });
}

export const c3RouteSource=(design,geometry,placement)=>c3Digest([
  design.board,design.parts,geometry,placement.place,placement.antennaKeepoutMil,placement.constraints
]);
export function checkedC3Route(route,design,geometry,placement){
  const source=c3RouteSource(design,geometry,placement);
  if(source!==route.source||c3Digest(route)!==placement.offlineRoute||!route.groundPending||
    !route.tracks?.length||route.tracks.some(t=>t.net==="GND"||!(t.width>=(t.net==="3V3"?20:10)))||
    route.vias.some(v=>!(v.drill>=12&&v.diameter-v.drill>=12)))
    throw Error("离线候选与当前布局、封装或布线约束不符");
  return route;
}

// C3 poses refer to footprint origins, whereas H4 parts use body centres.
export function c3MmInput(design,geometry,placement,{locked={},constraints=placement.constraints??{}}={}){
  const size={width:mm(design.board.width),height:mm(design.board.height)};
  const parts=[],pads=[],locks=[],limitations=[];
  const groups=new Map((design.blocks??[]).flatMap(b=>b.parts.map(ref=>[ref,b.title])));
  const byRef=new Map(design.parts.map(p=>[p.id,p]));
  const supplier=design.parts.filter(p=>p.powerEntry===true||Object.values(p.pins).includes("VBUS")&&
    Object.values(p.pins).includes("CC1")&&Object.values(p.pins).includes("CC2"));
  const entryRef=constraints.powerEntryRef??(supplier.length===1?supplier[0].id:null);
  const fixed=new Set(["U2","J1",entryRef,"SW1","SW2","SW3",...Object.keys(locked)]);
  for(const f of geometry.footprints){
    const {ref,bbox:b}=f,source=byRef.get(ref);
    const [ox,oy,angle]=placement.place[ref];
    const absolute=point=>{
      const [dx,dy]=rotate(point,angle);
      return {x:mm(ox+dx),y:mm(oy+dy)};
    };
    const pose={ref,...absolute(center(b)),angle,layer:1};
    const role=ref===entryRef?"usb":({U1:"sensor",U2:"mcu",U3:"regulator",J1:"header"}[ref]??
      (ref.startsWith("SW")?"button":undefined));
    parts.push({...pose,width:mm(b.x2-b.x1),height:mm(b.y2-b.y1),powerEntry:ref===entryRef,
      ...Object.fromEntries(["operationArea","matingHeightMm","matingDirection"].filter(k=>source[k]!=null).map(k=>[k,source[k]])),
      role,value:source.value,mpn:source.ic,module:groups.get(ref),antenna:ref==="U2",
      footprint:f.name??source.footprint?.name??source.footprint??source.ic,group:groups.get(ref)});
    if(fixed.has(ref))locks.push(pose);
    for(const [i,p] of f.pads.entries()){
      const pin=String(p.num),id=ref+"."+pin+"#"+i;
      const net=p.net??source.pins[pin];
      const drill=p.hole?.width??p.hole??0;
      if(p.layer===12&&!drill)limitations.push({id,code:"missingDrill"});
      const circle=["ELLIPSE","ROUND","CIRCLE"].includes(p.shape)&&p.width===p.height;
      if(p.shape&&p.shape!=="RECT"&&!circle)limitations.push({id,code:"padEnvelope",shape:p.shape});
      const slot=p.hole?.height&&p.hole.height!==drill;
      if(slot)limitations.push({id,code:"slottedHole"});
      pads.push({id,ref,pin,net:!net||net==="NC"?"NC_"+id:net,...absolute(p.at),
        angle:((angle+(p.angle??0))%360+360)%360,width:mm(p.width),height:mm(p.height),
        shape:circle?"circle":"rect",layer:p.layer===12?1:p.layer??1,
        ...(drill>0?{drill:mm(drill),...(slot?{drillHeight:mm(p.hole.height)}:{}),plated:true,throughHole:true,layers:[1,2]}:{})});
    }
  }
  const returns=pads.filter(p=>p.ref===entryRef&&p.net==="GND"&&
    (constraints.groundAnchor?p.id===constraints.groundAnchor:
     !/^[0-9]+$/.test(p.pin)||byRef.get(entryRef).powerEntry));
  const entry=returns.sort((a,b)=>a.id.localeCompare(b.id))[0];
  if(!entry)throw Error("缺少可确认的供电入口地焊盘");
  const [x,y,u,v]=placement.antennaKeepoutMil.map(mm);
  const board={...size,revision:c3Digest([design.board,design.parts,geometry]),parts,pads,tracks:[],vias:[],pours:[]};
  const rules={layers:2,fixedSize:size,minWidth:mm(10),minClearance:mm(10),minAssembly:mm(25),
    minWidthByNet:{"3V3":mm(20),GND:mm(20)},minEdge:mm(10),minEdgeMm:mm(10),
    minDrill:mm(12),minAnnular:mm(6),viaDiameter:mm(24),viaDrill:mm(12),maxDiagonalMm:3,
    locks,expectedRefs:design.parts.map(p=>p.id),powerEntryRef:entryRef,
    planes:{GND:{anchor:entry.id,layers:[1,2],minNeck:mm(10)}},forbidPlaneTracks:true,
    routeKeepouts:[{ref:"ANT",owner:"U2",x:(x+u)/2,y:(y+v)/2,width:u-x,height:v-y,angle:0}],
    copperKeepouts:[{owner:"U2",layers:[1,2],outer:[[x,y],[u,y],[u,v],[x,v]]}],
    netRules:{BOOT:{kind:"signal"},...constraints.netRules},thermalPairs:constraints.thermalPairs??[],
    access:constraints.access??[],alignmentGroups:constraints.alignmentGroups??[],criticalPairs:constraints.criticalPairs??[],
    highSpeed:constraints.highSpeed??[],differentialPairs:constraints.differentialPairs??[],supplies:constraints.supplies??[]};
  // Board clearance applies to routed copper. Preserve only measured, separated
  // library pad pairs in this frozen input, never tracks or overlapping pads.
  if(geometry.nativeCopper){
    // C3Climate native copperThickness1oz DRC: edge/via and slot/track
    // have separate 0.30 mm minima; never weaken a stricter project rule.
    const climate=design.name==='C3Climate'
    rules.minViaEdgeMm=Math.max(rules.minEdgeMm,constraints.minViaEdgeMm??0,climate ? .30 : 0)
    for(const hole of geometry.nativeCopper.locators??[]){
      const f=geometry.footprints.find(t=>t.ref===hole.ref)
      const [x,y]=center(f.bbox)
      const owner=parts.find(p=>p.ref===hole.ref)
      const offset=[mm(hole.at[0]-x),mm(hole.at[1]-y)]
      const [dx,dy]=rotate(offset,owner.angle)
      rules.routeKeepouts.push({ref:hole.ref+'.'+hole.id,owner:hole.ref,offset,
        x:owner.x+dx,y:owner.y+dy,diameter:mm(hole.diameter),kind:'locator',
        clearance:Math.max(climate ? .30 : 0,constraints.minSlotClearanceMm??0,rules.minClearance),line:hole.line,source:geometry.nativeCopper.sha256})
    }
    rules.libraryPadPairs=geometry.nativeCopper.gaps.flatMap(({ref,pins,gapMil})=>{
      const ids=pins.map(pin=>pads.filter(p=>p.ref===ref&&p.pin===pin));
      if(!(gapMil>0)||!byRef.get(ref)?.lcsc||ids.some(a=>a.length!==1))return [];
      return [{ref,ids:ids.map(a=>a[0].id),gapMil,source:geometry.nativeCopper.sha256}];
    });
  }
  // Same mechanical constraint as c3-placement compact USB anchor.
  const compactTrial=constraints.compactTrial===true&&design.name==="C3Climate";
  const usb=placement.place.J2??[],side=({0:"top",90:"right",180:"bottom",270:"left"})[usb[2]];
  const depth={top:usb[1],right:design.board.width-usb[0],bottom:design.board.height-usb[1],left:usb[0]}[side];
  if(entryRef==="J2" && byRef.get(entryRef).lcsc==="C165948" &&
    (compactTrial||design.board.width===1600 && design.board.height===1350) &&
    Math.abs(depth-180.5)<1e-6)
    rules.bodyOverhangs=[{ref:entryRef,side,angle:usb[2],maxMm:mm(26),
      minPadEdgeMm:mm(12),source:"c3-placement.mjs compact C165948"}];
  if(compactTrial||design.name==="C3Climate" && design.board.width===1600 && design.board.height===1350){
    rules.layoutVersion=3;
    const centers=constraints.mountCentersMm??[[11.85,3.2],[28.79,3.2],[5,31.09],[35.64,31.09]];
    if(centers.length!==4)throw Error("需要四个螺柱孔");
    board.holes=centers.map(([x,y],i)=>({ref:"H"+(i+1),x,y,drill:2.2,plated:false}));
    rules.keepouts=[...(constraints.keepouts??[])];
    for(const {ref,x,y} of board.holes){
      const r=2.5;
      if(!Number.isFinite(x+y)||Math.min(x,y,size.width-x,size.height-y)<r||
        board.holes.some(q=>q.ref!==ref&&Math.hypot(x-q.x,y-q.y)<2*r))throw Error("螺柱净空冲突 "+ref);
      rules.keepouts.push({ref,x,y,width:2*r,height:2*r,angle:0,kind:"standoff"});
      rules.copperKeepouts.push({layers:[1,2],outer:[[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]]});
    }
    rules.mountingHoles=board.holes;
    rules.balanceSpacingMm=6;
    rules.alignmentGroups=[...rules.alignmentGroups];
    for(const [first,axis] of [[1,"x"],[3,"y"],[5,"x"],[7,"x"],[9,"x"],[11,"x"]]){
      const refs=["R"+first,"R"+(first+1)];
      if(refs.every(ref=>byRef.has(ref)&&!rules.alignmentGroups.some(g=>g.refs.includes(ref))))
        rules.alignmentGroups.push({refs,axis,autoAxis:true,tolerance:.1,adjacent:true});
    }
  }
  if(design.name==="C3Climate"){
    const pairs=[["C3","U2","3"],["C1","U1","5"],["C5","U3","1"],["C6","U3","5"],
      ["C2","U2","3"],["C4","U2","8"]];
    rules.criticalPairs=[...rules.criticalPairs];
    for(const [ref,host,pin] of pairs){
      const net=byRef.get(ref)?.pins["1"];
      if(!net||net!==byRef.get(host)?.pins[pin]||rules.criticalPairs.some(p=>[p.a.ref,p.b.ref].includes(ref)))continue;
      rules.criticalPairs.push({a:{ref,pin:"1"},b:{ref:host,pin},net,maxDistance:ref==="C2"?5:4,kind:"filter"});
    }
  }
  return {board,rules,limitations};
}

export function c3MilOutput(board,geometry){
  const byRef=new Map(geometry.footprints.map(f=>[f.ref,f.bbox]));
  const place={};
  for(const {ref,x,y,angle=0,layer} of board.parts){
    if(layer!==1)throw Error("C3 不支持背面封装 "+ref);
    const [dx,dy]=rotate(center(byRef.get(ref)),angle);
    place[ref]=[round(mil(x)-dx),round(mil(y)-dy),angle];
  }
  const tracks=board.tracks.map(({net,layer,width,x1,y1,x2,y2})=>({net,layer,width:mil(width),
    points:[[mil(x1),mil(y1)],[mil(x2),mil(y2)]]}));
  const vias=board.vias.map(({net,x,y,diameter,drill})=>({net,at:[mil(x),mil(y)],diameter:mil(diameter),drill:mil(drill)}));
  return {place,tracks,vias};
}

