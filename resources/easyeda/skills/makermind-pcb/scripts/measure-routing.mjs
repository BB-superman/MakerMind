// Offline geometry only, in mm. Straight round-ended tracks, through vias, origin (0,0).
// SMD rectangles accept overlapping end caps; other pads use point anchors. No fills, impedance,
// electrical delay or native DRC inferred. Layer numbers are 1..rules.layers.
// Extensions (arrays in rules, [] explicitly declares no signal checks):
// channels [{id,width,nets,layer}] available clear cross-section, no edge margins.
// planes {GND:{anchor,layers,minNeck}} defers connectivity to the fill analyzer.
// highSpeed [{net,maxLengthMm,maxVias,allowedLayers,maxReturnViaMm,referenceNet,
// targetOhm,toleranceOhm}] uses bound board.impedance records from the caller:
// [{net,ohm,source,revision,stackup}]. No impedance inferred from geometry.
// differentialPairs [{p,n,maxSkewMm,minGapMm,maxGapMm,minCoverage}] coverage 0..1.
// Pair coverage measures the union of same-layer parallel projections within
// edge-gap limits on each arm; compare the smaller fraction. Length = planar sum.
// Optional minWidthByNet, minEdgeMm, minSegmentMm, maxBends, maxDetourRatio.
// Body pass-through = centreline inside same-side rotated body of unrelated net.
// Dense pad rules densePitchMm + minEscapeMm use pad width,height and angle
// (degrees) at a centred exit. Negative straightMm means inside pad shadow.
// Via purpose test/thermal/stitch/plane or test:true exempts transition review.
// maxParallelMm + parallelGapMm target adjacent runs outside declared pairs.
// A missing metric is null. Hard defects score zero, quality penalties are
// absolute (no dilution by adding tracks), not a production qualification.
import {edgeGap} from "./copper-review.mjs";

const eps=1e-7, finite=Number.isFinite;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const diff=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const key=(net,layer,p)=>JSON.stringify([net,layer,...p.map(x=>Math.round(x/eps))]);
const viaPoint=v=>[v.x,v.y];
export function padContact(p,o){
  if(o.layer&&o.layer!==p.layer)return false;
  const center=viaPoint(p);
  if(edgeGap(o,{a:center,b:center,width:0})<=eps)return true;
  if(p.shape!=="rect"||p.drill||p.hole||p.throughHole||!o.layer||
     !(p.width>0&&p.height>0&&o.width>0))return false;
  const rad=(p.angle??0)*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  return [o.a,o.b].some(([x,y])=>{
    const dx=x-p.x,dy=y-p.y;
    return Math.hypot(Math.max(0,Math.abs(c*dx+s*dy)-p.width/2),
      Math.max(0,Math.abs(c*dy-s*dx)-p.height/2))<o.width/2-eps;
  });
}
function unionLength(intervals){
  let end=-Infinity,total=0;
  for(const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])){
    total+=Math.max(0,hi-Math.max(lo,end));
    end=Math.max(hi,end);
  }
  return total;
}
function coverage(tracks,other,rule){
  let coupled=0,parallel=0,minGap=null;
  for(const a of tracks){
    const spans=[],valid=[];
    for(const b of other){
      if(a.layer!==b.layer||Math.abs(cross(a.unit,b.unit))>eps)continue;
      const xs=[b.a,b.b].map(p=>dot(diff(p,a.a),a.unit));
      const lo=Math.max(0,Math.min(...xs)),hi=Math.min(a.length,Math.max(...xs));
      if(hi-lo<=eps)continue;
      const gap=Math.abs(cross(diff(b.a,a.a),a.unit))-(a.width+b.width)/2;
      spans.push([lo,hi]);
      minGap=Math.min(minGap??Infinity,gap);
      if(gap>=rule.minGapMm-eps&&gap<=rule.maxGapMm+eps)valid.push([lo,hi]);
    }
    coupled+=unionLength(valid);
    parallel+=unionLength(spans);
  }
  return {coupled,parallel,minGap};
}
export function measureRouting(board={},rules={}){
  const issues=[],cost={routing:0,signal:0},unknown=new Set(),hard=new Set();
  const measurements={lengthMm:0,viaCount:0,bends:0,branches:0,longestDiagonalMm:0,
    minClearanceMm:null,nets:[],channels:[],highSpeed:[],differentialPairs:[]};
  function issue(source,code,severity,t,actual,required,reason,repair){
    issues.push({code,source,severity,ref:t?.ref??t?.id??null,net:t?.net??null,
      layer:t?.layer??null,at:t?.a??(finite(t?.x)&&finite(t?.y)?viaPoint(t):null),
      actual:actual??null,required:required??null,reason,repair});
    if(severity==="unknown")unknown.add(source);
    if(severity==="hard")hard.add(source);
    if(severity==="quality")cost[source]+=5;
  }
  const route=(...args)=>issue("routing",...args),signal=(...args)=>issue("signal",...args);
  const missing=(emit,field,t)=>emit("MISSING_"+field,"unknown",t,null,field,
    "测量输入不完整或超出支持范围","补充当前修订的几何或规则");
  const layerOk=l=>Number.isInteger(l)&&l>=1&&l<=rules.layers;
  const bounds=[board.width,board.height].every(v=>finite(v)&&v>0);
  if(!bounds)missing(route,"BOUNDS");
  if(!Number.isInteger(rules.layers)||rules.layers<1)missing(route,"LAYERS");
  for(const k of ["minClearance","minWidth","maxDiagonalMm"])
    if(!finite(rules[k])||rules[k]<=0)missing(route,k);
  for(const k of ["tracks","pads","vias"])if(!Array.isArray(board[k]))missing(route,k);
  if(!board.pads?.length)missing(route,"TERMINALS");
  const nets=new Map(),nodes=new Map(),copper=[],lines=[];
  function net(n){
    if(!nets.has(n))nets.set(n,{net:n,lengthMm:0,tracks:[],vias:[],pads:[],bends:0});
    return nets.get(n);
  }
  for(const p of board.pads??[]){
    if(!p.net)continue;
    if(![p.x,p.y].every(finite)||!layerOk(p.layer)){missing(route,"PAD",p);continue}
    net(p.net).pads.push(p);
  }
  function checkEdge(t){
    if(!bounds)return;
    const d=Math.min(...[t.a,t.b].map(([x,y])=>Math.min(x,y,board.width-x,board.height-y)))-t.width/2;
    if(d<(rules.minEdgeMm??0)-eps)route("COPPER_EDGE","hard",t,d,rules.minEdgeMm??0,"铜超出板边预算","向板内平移");
  }
  for(const [i,t] of (board.tracks??[]).entries()){
    const a=[t.x1,t.y1],b=[t.x2,t.y2],length=dist(a,b);
    if(!t.net||!layerOk(t.layer)||![...a,...b,t.width].every(finite)||t.width<=0){missing(route,"TRACK",t);continue}
    const row={...t,ref:t.ref??"track:"+i,a,b,length};
    if(length<=eps){route("ZERO_LENGTH","hard",row,length,">0","零长度铜段","检查重复端点");continue}
    row.unit=diff(b,a).map(x=>x/length);
    const min=Math.max(rules.minWidth,rules.minWidthByNet?.[t.net]??0);
    if(t.width<min-eps)route("TRACK_WIDTH","hard",row,t.width,min,"局部线宽不足","按支路要求加宽");
    const angle=Math.atan2(row.unit[1],row.unit[0])*180/Math.PI;
    if(Math.abs(angle-45*Math.round(angle/45))>1+eps)
      route("OFF_ANGLE","quality",row,angle,"45°倍数±1°","偏离八向","调整出线角度");
    row.diagonal=Math.abs(Math.round(angle/45)%2)===1;
    for(const [p,sign] of [[a,1],[b,-1]]){
      const k=key(t.net,t.layer,p);
      if(!nodes.has(k))nodes.set(k,[]);
      nodes.get(k).push({row,dir:row.unit.map(x=>x*sign),p});
    }
    checkEdge(row);
    net(t.net).tracks.push(row);net(t.net).lengthMm+=length;
    measurements.lengthMm+=length;lines.push(row);copper.push(row);
  }
  for(const [i,v] of (board.vias??[]).entries()){
    if(!v.net||![v.x,v.y,v.diameter,v.drill].every(finite)||v.drill<=0||v.diameter<=v.drill){
      missing(route,"VIA",v);continue;
    }
    const row={...v,ref:v.ref??"via:"+i,layer:null,a:viaPoint(v),b:viaPoint(v),width:v.diameter};
    net(v.net).vias.push(row);checkEdge(row);copper.push(row);measurements.viaCount++;
  }
  const planeOnly=board.tracks?.length===0&&board.pads?.length>1&&board.pads.every(p=>
    p.net&&rules.planes?.[p.net]?.anchor&&rules.planes[p.net].layers?.length);
  if(!lines.length&&!planeOnly)missing(route,"ROUTED_COPPER");
  // Use graph components for actual copper contact, not an endpoint count.
  const parent=new Map(copper.map(x=>[x,x]));
  function root(x){while(x!==parent.get(x)){parent.set(x,parent.get(parent.get(x)));x=parent.get(x)}return x}
  for(let i=0;i<copper.length;i++){
    const a=copper[i];
    for(let j=0;j<i;j++){
      const b=copper[j];
      if(a.layer&&b.layer&&a.layer!==b.layer)continue;
      const gap=edgeGap(a,b);
      if(a.net!==b.net){
        measurements.minClearanceMm=Math.min(measurements.minClearanceMm??Infinity,gap);
        if(gap<=eps||gap<rules.minClearance-eps)
          route(gap<=eps?"COPPER_SHORT":"CLEARANCE","hard",a,gap,rules.minClearance,
            "异网铜距不足，邻近对象 "+b.ref,"调整间距或换层");
      }else if(gap<=eps){
        parent.set(root(a),root(b));
        if(!a.unit||!b.unit)continue;
        if(Math.abs(cross(a.unit,b.unit))<eps&&Math.abs(cross(diff(a.a,b.a),a.unit))<eps){
          const xs=[b.a,b.b].map(p=>dot(diff(p,a.a),a.unit));
          const overlap=Math.min(a.length,Math.max(...xs))-Math.max(0,Math.min(...xs));
          if(overlap>eps)net(a.net).ambiguous=true;
          if(overlap>eps)route("DUPLICATE_COPPER","hard",a,overlap,0,"同网共线重复累计长度","合并重叠铜并核对分支");
        }
      }
    }
  }
  const diagonals=new Map();
  for(const t of lines){
    if(t.length<(rules.minSegmentMm??0)-eps)
      route("FRAGMENT","info",t,t.length,rules.minSegmentMm,"短段记录","结合焊盘、换层、分支和障碍核实用途");
    if(!t.diagonal)continue;
    const slope=Math.sign(t.unit[0]*t.unit[1]);
    const k=JSON.stringify([t.net,t.layer,slope,Math.round((t.y1-slope*t.x1)/eps)]);
    if(!diagonals.has(k))diagonals.set(k,[]);
    diagonals.get(k).push(t);
  }
  for(const group of diagonals.values()){
    let hi=-Infinity,length=0,first;
    const finish=()=>{
      measurements.longestDiagonalMm=Math.max(measurements.longestDiagonalMm,length);
      if(length>rules.maxDiagonalMm+eps)
        route("LONG_DIAGONAL","hard",first,length,rules.maxDiagonalMm,"连续斜段过长","改用直段和短倒角");
    };
    for(const t of group.sort((a,b)=>Math.min(a.x1,a.x2)-Math.min(b.x1,b.x2))){
      const l=Math.min(t.x1,t.x2),r=Math.max(t.x1,t.x2);
      if(l>hi+eps){finish();length=0;first=t}
      length+=Math.max(0,r-Math.max(l,hi))*t.length/(r-l);
      hi=Math.max(hi,r);
    }
    finish();
  }
  for(const edges of nodes.values()){
    const {row,p}=edges[0],n=net(row.net);
    // A T ending on the interior of an unsplit trunk is also a branch.
    const interior=n.tracks.some(t=>t.layer===row.layer&&dist(t.a,p)>eps&&dist(t.b,p)>eps&&
      Math.abs(cross(diff(p,t.a),t.unit))<eps&&dot(diff(p,t.a),diff(p,t.b))<0);
    if(interior||edges.length>=3){measurements.branches++;n.branched=true;continue}
    if(edges.length===1){
      if(!n.vias.some(v=>dist(p,v.a)<eps)) (n.ends??=[]).push({p,layer:row.layer});
      continue;
    }
    const [u,v]=edges.map(x=>x.dir),angle=Math.atan2(Math.abs(cross(u,v)),dot(u,v))*180/Math.PI;
    if(angle<179){measurements.bends++;n.bends++}
    if(angle<=91)route(angle<89?"ACUTE":"RIGHT_ANGLE","quality",{...row,a:p},angle,">91°","接点内角过小","检查折返或改倒角");
  }
  for(const n of nets.values()){
    const objects=[...n.tracks,...n.vias];
    const groups=new Set(objects.map(root)).size;
    n.unresolved=groups!==1||!n.tracks.length;
    const plane=Object.hasOwn(rules.planes??{},n.net)&&!!rules.planes[n.net];
    if(!plane&&n.tracks.length&&!n.pads.length)missing(route,"NET_TERMINALS",n);
    if(!plane&&groups>1)route("DISJOINT_COPPER","unknown",n,groups,1,"同网铜分离，未计铺铜与焊盘外形","补充实铜连通证据");
    if(!plane&&n.pads.length>=2&&!n.tracks.length)missing(route,"NET_ROUTE",n);
    for(const p of plane?[]:n.pads){
      if(!objects.length)continue;
      if(!objects.some(o=>padContact(p,o))){
        n.unresolved=true;
        route("PAD_ANCHOR","unknown",p,null,p.pin,"端点中心未落铜，缺少盘形依据","核实真实焊盘连接");
      }
    }
    const direct=n.pads.length===2?dist(...n.pads.map(viaPoint)):0;
    const ratio=direct>eps?n.lengthMm/direct:null;
    if(finite(rules.maxDetourRatio)&&ratio>rules.maxDetourRatio+eps)
      route("DETOUR","quality",n,ratio,rules.maxDetourRatio,"两端网绕行过长","调整通道");
    if(n.bends>rules.maxBends)route("BENDS","quality",n,n.bends,rules.maxBends,"网络折点过多","整理出线");
    measurements.nets.push({net:n.net,lengthMm:n.lengthMm,vias:n.vias.length,bends:n.bends,components:groups,detourRatio:ratio});
  }
  for(const c of rules.channels??[]){
    if(!Array.isArray(c.nets)||!c.nets.length||!layerOk(c.layer)||!finite(c.width)||
      !finite(rules.minClearance)||new Set(c.nets).size!==c.nets.length){missing(route,"CHANNEL",c);continue}
    const widths=c.nets.map(id=>Math.max(...(nets.get(id)?.tracks??[]).filter(t=>t.layer===c.layer).map(t=>t.width)));
    if(!widths.every(finite)){missing(route,"CHANNEL_TRACKS",c);continue}
    const required=widths.reduce((a,b)=>a+b,0)+(widths.length-1)*rules.minClearance;
    measurements.channels.push({id:c.id,requiredMm:required,availableMm:c.width,marginMm:c.width-required});
    if(required>c.width+eps)route("CHANNEL_WIDTH","hard",c,c.width,required,"声明的并行通道净宽不足","扩展通道或调整层分配");
  }
  const high=rules.highSpeed,pairs=rules.differentialPairs;
  if(!Array.isArray(high)&&!Array.isArray(pairs))missing(signal,"SIGNAL_SCOPE");
  function arm(id){
    const n=nets.get(id);
    // Reject spare tails and closed loops even if copper contact is continuous.
    const ends=n?.ends??[];
    const terminalMatch=n?.pads.length===2&&ends.length===2&&
      [ends,[ends[1],ends[0]]].some(order=>order.every(({p,layer},i)=>
        layer===n.pads[i].layer&&dist(p,viaPoint(n.pads[i]))<=eps));
    if(!terminalMatch||n.unresolved||n.branched||n.ambiguous){
      missing(signal,"SIGNAL_PATH",{net:id});return;
    }
    return n;
  }
  for(const h of high??[]){
    const n=arm(h.net);
    if(!n)continue;
    if(![h.maxLengthMm,h.maxVias,h.maxReturnViaMm,h.targetOhm].some(finite)&&!h.allowedLayers?.length)
      missing(signal,"HIGH_SPEED_LIMITS",h);
    const impedance=[];
    if("targetOhm" in h||"toleranceOhm" in h){
      const text=v=>typeof v==="string"&&v.trim().length>0;
      const records=Array.isArray(board.impedance)?board.impedance.filter(row=>
        row?.net===h.net&&row.revision===board.revision):[];
      if(!finite(h.targetOhm)||h.targetOhm<=0||!finite(h.toleranceOhm)||h.toleranceOhm<0){
        missing(signal,"IMPEDANCE_RULE",h);
      }else if(!(text(board.revision)||finite(board.revision))||!records.length){
        missing(signal,"IMPEDANCE_EVIDENCE",h);
      }else for(const {ohm,source,revision,stackup} of records){
        const stackKnown=text(stackup)||(stackup&&typeof stackup==="object"&&Object.keys(stackup).length>0);
        if(!stackKnown||!text(source)||!finite(ohm)||ohm<=0){
          missing(signal,"IMPEDANCE_EVIDENCE",h);
          continue;
        }
        impedance.push({ohm,source,revision,stackup});
        if(Math.abs(ohm-h.targetOhm)>h.toleranceOhm+eps)
          signal("IMPEDANCE","hard",h,ohm,{targetOhm:h.targetOhm,toleranceOhm:h.toleranceOhm},
            "同版阻抗证据超出容差","复核实测叠层和目标线宽线距");
      }
    }
    if(n.lengthMm>h.maxLengthMm+eps)signal("SIGNAL_LENGTH","hard",h,n.lengthMm,h.maxLengthMm,"高速网超长","缩短主干");
    if(n.vias.length>h.maxVias)signal("SIGNAL_VIAS","hard",h,n.vias.length,h.maxVias,"高速换层过多","优先同层");
    for(const t of n.tracks)if(h.allowedLayers&&!h.allowedLayers.includes(t.layer))
      signal("SIGNAL_LAYER","hard",t,t.layer,h.allowedLayers,"未许可的信号层","核对叠层");
    const returnDistances=[];
    if(finite(h.maxReturnViaMm)){
      const refs=nets.get(h.referenceNet)?.vias??[];
      for(const v of n.vias){
        if(!refs.length||h.referenceNet===h.net){missing(signal,"RETURN_VIA",v);returnDistances.push(null);continue}
        const distance=Math.min(...refs.map(q=>dist(v.a,q.a)));
        returnDistances.push(distance);
        if(distance>h.maxReturnViaMm+eps)
          signal("RETURN_DISTANCE","hard",v,distance,h.maxReturnViaMm,"指定参考孔过远","核实参考铜后调整孔位");
      }
    }
    measurements.highSpeed.push({net:h.net,lengthMm:n.lengthMm,vias:n.vias.length,returnDistances,impedance});
  }
  for(const r of pairs??[]){
    const p=arm(r.p),n=arm(r.n);
    if(!p||!n)continue;
    const pair={net:r.p+"/"+r.n};
    if(p===n||![r.maxSkewMm,r.minGapMm,r.maxGapMm,r.minCoverage].every(x=>finite(x)&&x>=0)||
       r.minGapMm>r.maxGapMm||r.minCoverage>1){missing(signal,"PAIR_RULE",pair);continue}
    const skew=Math.abs(p.lengthMm-n.lengthMm);
    const sides=[coverage(p.tracks,n.tracks,r),coverage(n.tracks,p.tracks,r)];
    const fraction=Math.min(sides[0].coupled/p.lengthMm,sides[1].coupled/n.lengthMm);
    const gap=sides[0].minGap;
    measurements.differentialPairs.push({...pair,skewMm:skew,coverage:fraction,minGapMm:gap,sides});
    if(skew>r.maxSkewMm+eps)signal("PAIR_SKEW","hard",pair,skew,r.maxSkewMm,"差分长度差超限","复核两端路径");
    if(gap!==null&&gap<r.minGapMm-eps)signal("PAIR_GAP","hard",pair,gap,r.minGapMm,"差分边距过小","拉开并行段");
    if(fraction<r.minCoverage-eps)signal("PAIR_COVERAGE","hard",pair,fraction,r.minCoverage,"同层有效耦合不足","恢复成对走线");
  }
  routingDetails(board,rules,nets,lines,nodes,measurements,route,signal,missing);
  const score=k=>hard.has(k)?0:unknown.has(k)?null:Math.max(0,100-cost[k]);
  return {metrics:{routing:score("routing"),signal:score("signal")},issues,measurements};
}

// Clip the centreline in the rotated local frame. Tangency with the edge of a
// body is not a traversal. A positive-length overlap is a review, not a short.
function bodySpan(t,p){
  const angle=(p.angle??0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const q=diff(t.a,viaPoint(p));
  let lo=0,hi=t.length;
  for(const [axis,r] of [[[c,s],p.width/2],[[-s,c],p.height/2]]){
    const x=dot(q,axis),d=dot(t.unit,axis);
    if(Math.abs(d)<eps){
      if(Math.abs(x)>=r-eps)return 0;
      continue;
    }
    const a=(-r-x)/d,b=(r-x)/d;
    lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
  }
  return Math.max(0,hi-lo);
}
function routingDetails(board,rules,nets,lines,nodes,out,route,signal,missing){
  const pads=board.pads??[];
  out.bodyCrossings=[];out.viaTransitions=[];out.escapes=[];out.parallelRuns=[];
  for(const p of board.parts??[]){
    if(p.mounted===false||p.dnp)continue;
    if(!p.ref||![p.x,p.y,p.width,p.height,p.angle??0].every(finite)||p.width<=0||p.height<=0||p.layer==null){
      missing(route,"BODY",p);continue;
    }
    const connected=new Set(pads.filter(x=>x.ref===p.ref).map(x=>x.net));
    for(const t of lines){
      if(t.layer!==p.layer||connected.has(t.net))continue;
      const length=bodySpan(t,p);
      if(length<=eps)continue;
      out.bodyCrossings.push({ref:p.ref,net:t.net,layer:t.layer,track:t.ref,lengthMm:length});
      route("BODY_CROSSING","quality",{...t,ref:p.ref},length,0,"无关走线穿过同面器件投影","确认底部走线限制及绕行空间");
    }
  }
  for(const n of nets.values())for(const v of n.vias){
    const layers=new Set(n.tracks.filter(t=>edgeGap(t,v)<=eps).map(t=>t.layer));
    const protectedVia=!!rules.planes?.[n.net]||v.test===true||v.testPoint===true||
      ["test","plane","thermal","stitch"].includes(v.purpose);
    out.viaTransitions.push({ref:v.ref,net:n.net,layers:[...layers],protected:protectedVia});
    if(!protectedVia&&layers.size<2)
      route("NO_LAYER_CHANGE","quality",v,layers.size,2,"同网线仅接一层或未接入过孔","先核实平面、测试与热用途再审查冗余孔");
  }
  if(rules.densePitchMm!==undefined||rules.minEscapeMm!==undefined){
    if(!finite(rules.densePitchMm)||rules.densePitchMm<=0||!finite(rules.minEscapeMm)||rules.minEscapeMm<0)
      missing(route,"ESCAPE_RULE");
    else for(const p of pads){
      if(!p.net||!p.ref||p.hole)continue;
      const peers=pads.filter(q=>q!==p&&q.ref===p.ref&&q.layer===p.layer);
      const pitch=Math.min(...peers.map(q=>dist(viaPoint(p),viaPoint(q))));
      if(pitch>rules.densePitchMm+eps)continue;
      if(![p.width,p.height,p.angle??0].every(finite)||p.width<=0||p.height<=0){
        missing(route,"ESCAPE_PAD",p);continue;
      }
      const origin=viaPoint(p),start=nodes.get(key(p.net,p.layer,origin));
      if(!start?.length){
        if(!rules.planes?.[p.net])missing(route,"ESCAPE_ORIGIN",p);
        continue;
      }
      for(const {row,dir} of start){
        let length=row.length,prev=row;
        // Join collinear splits up to the first turn, branch or end.
        for(;;){
          const end=origin.map((x,i)=>x+length*dir[i]);
          const edges=nodes.get(key(p.net,p.layer,end));
          if(edges?.length!==2)break;
          const next=edges.find(x=>x.row!==prev);
          if(!next||dot(next.dir,dir)<1-eps)break;
          prev=next.row;length+=prev.length;
        }
        const a=(p.angle??0)*Math.PI/180;
        const shadow=Math.min(p.width/2/Math.abs(dot(dir,[Math.cos(a),Math.sin(a)])),
          p.height/2/Math.abs(dot(dir,[-Math.sin(a),Math.cos(a)])));
        const clear=length-shadow;
        out.escapes.push({ref:p.ref,pin:p.pin,net:p.net,pitchMm:pitch,shadowMm:shadow,straightMm:clear});
        if(clear<rules.minEscapeMm-eps)
          route(clear<-eps?"PAD_SHADOW":"DENSE_ESCAPE","quality",p,clear,rules.minEscapeMm,
            "密脚出口在焊盘投影内或盘外直段不足","将首折移出焊盘并检查相邻脚出口");
      }
    }
  }
  if(rules.maxParallelMm===undefined&&rules.parallelGapMm===undefined)return;
  if(![rules.maxParallelMm,rules.parallelGapMm].every(x=>finite(x)&&x>=0)){
    missing(signal,"PARALLEL_RULE");return;
  }
  // Group by both infinite lines, so splitting either neighbour cannot hide
  // a long continuous parallel span, or combine separate corridors.
  const groups=new Map();
  for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++){
    let a=lines[i],b=lines[j];
    if(a.net===b.net||a.layer!==b.layer||Math.abs(cross(a.unit,b.unit))>eps)continue;
    if(a.net>b.net)[a,b]=[b,a];
    if(rules.differentialPairs?.some(r=>(r.p===a.net&&r.n===b.net)||(r.p===b.net&&r.n===a.net)))continue;
    const u=a.unit[0]<-eps||Math.abs(a.unit[0])<=eps&&a.unit[1]<0?a.unit.map(x=>-x):a.unit;
    const gap=Math.abs(cross(u,diff(a.a,b.a)))-(a.width+b.width)/2;
    if(gap>rules.parallelGapMm+eps)continue;
    const span=t=>[dot(u,t.a),dot(u,t.b)].sort((x,y)=>x-y);
    const [x,y]=span(a),[s,t]=span(b),lo=Math.max(x,s),hi=Math.min(y,t);
    if(hi-lo<=eps)continue;
    const id=JSON.stringify([a.net,b.net,a.layer,...[...u,cross(u,a.a),cross(u,b.a)].map(x=>Math.round(x/eps))]);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push({lo,hi,gap,a,b});
  }
  for(const spans of groups.values()){
    let run;
    function finish(){
      if(!run)return;
      const {a,b,gap,hi,lo}=run,length=hi-lo;
      out.parallelRuns.push({nets:[a.net,b.net],layer:a.layer,lengthMm:length,minGapMm:gap});
      if(length>rules.maxParallelMm+eps)signal("ADJACENT_PARALLEL","quality",a,length,rules.maxParallelMm,
        "与 "+b.net+" 的近距平行段过长","增加边距或错开并行区域");
    }
    for(const s of spans.sort((a,b)=>a.lo-b.lo)){
      if(!run||s.lo>run.hi+eps){finish();run={...s}}
      else {run.hi=Math.max(run.hi,s.hi);run.gap=Math.min(run.gap,s.gap)}
    }
    finish();
  }
}
