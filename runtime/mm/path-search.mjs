import { packages } from './skill-catalog.mjs'
/* Adapted from v0id-byte/lceda-pcb-automation lib/router.py:96-165
   8edf100a2abbc4928f33e6a9d5257c7d7bd1c307
MIT License

Copyright (c) 2026 Soren Qin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// H4 geometry in mm. Reuse the audit's round-ended copper distance kernel.
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {skillsDirectory} from "./skills.mjs";
const {edgeGap}=await import(pathToFileURL(join(skillsDirectory(),packages.geometry,"scripts","copper-review.mjs")));

const eps=1e-7, dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const xy=p=>[p.x,p.y];
const round=x=>Math.round(x*1e9)/1e9;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

export function rectangle(p){
  const rad=(p.angle??0)*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
  const w=(p.width??0)/2,h=(p.height??p.width??0)/2;
  const corners=[[w,h],[-w,h],[-w,-h],[w,-h]].map(([x,y])=>[p.x+c*x-s*y,p.y+s*x+c*y]);
  const sides=corners.map((a,i)=>({a,b:corners[(i+1)%4],width:0}));
  return line=>{
    const x=line.a[0]-p.x,y=line.a[1]-p.y;
    if(Math.abs(c*x+s*y)<=w&&Math.abs(c*y-s*x)<=h)return -line.width/2;
    return Math.min(...sides.map(side=>edgeGap(line,side)));
  };
}

function zonePose(board,z){
  const owner=z.offset&&board.parts?.find(p=>p.ref===z.owner)
  if(!owner)return z
  const a=(owner.angle??0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),[x,y]=z.offset
  return {...z,x:owner.x+c*x-s*y,y:owner.y+s*x+c*y}
}
// Static broad phase: index copper once per search, not once per expanded cell.
export function geometry(board,rules,net,start,end){
  const buckets=new Map(),cell=2,gap=rules.minClearance;
  function visit(x,y,u,v,r,fn){
    for(let i=Math.floor((Math.min(x,u)-r)/cell);i<=Math.floor((Math.max(x,u)+r)/cell);i++)
      for(let j=Math.floor((Math.min(y,v)-r)/cell);j<=Math.floor((Math.max(y,v)+r)/cell);j++)
        if(fn(i+","+j))return true;
    return false;
  }
  function add(p,kind){
    const a=kind==="track"?[p.x1,p.y1]:xy(p),b=kind==="track"?[p.x2,p.y2]:a;
    const width=p.diameter??p.width??0;
    const rect=kind==="pad"&&!p.diameter&&p.shape!=="circle"||kind==="body"||kind==="zone"&&!p.diameter;
    const extra=kind==="zone"?Math.max(0,(p.clearance??gap)-gap):0
    const row={a,b,width,layer:p.throughHole||p.hole||p.drill?null:p.layer,kind,net:p.net,same:p.net===net,
      measure:rect?rectangle(p):null,extra};
    visit(...a,...b,extra+(rect?Math.hypot(width,p.height??width)/2:width/2),k=>{
      if(!buckets.has(k))buckets.set(k,[]);
      buckets.get(k).push(row);
    });
  }
  for(const p of chipZones(board,rules,net))add(p,"body");
  const pads=new Set([...(board.pads??[]),start,end]);
  const connected=new Set([...pads].filter(p=>p.net===net||p===start||p===end).map(p=>p.ref));
  for(const p of pads)add(p===start||p===end?{...p,net}:p,"pad");
  for(const p of board.parts??[])if(!connected.has(p.ref)&&!p.dnp&&p.mounted!==false)add(p,"body");
  for(const p of [...(rules.keepouts??[]),...(board.keepouts??[])])add(zonePose(board,p),"zone");
  for(const p of board.tracks??[])add(p,"track");
  for(const p of board.vias??[])add(p,"via");
  let stamp=0;
  return (from,to,width,via=false)=>{
    const r=width/2,margin=r+Math.max(rules.minEdgeMm??rules.minEdge??0,via?rules.minViaEdgeMm??0:0);
    if(Math.min(to.x,to.y,board.width-to.x,board.height-to.y)<margin-eps)return false;
    const line={a:xy(from),b:xy(to),width};
    stamp++;
    return !visit(...line.a,...line.b,r+gap,k=>{
      for(const o of buckets.get(k)??[]){
        if(o.stamp===stamp||!via&&o.layer&&o.layer!==from.layer)continue;
        o.stamp=stamp;
        if(o.same&&(!via||o.kind==="track")){
          // Permit T junctions, but never lay duplicate collinear copper.
          if(!via&&o.kind==="track"){
            const [x,y]=line.a,dx=to.x-x,dy=to.y-y;
            if([o.a,o.b].every(([u,v])=>Math.abs(dx*(v-y)-dy*(u-x))<eps)){
              const i=Math.abs(dx)>Math.abs(dy)?0:1;
              const lo=Math.max(Math.min(line.a[i],line.b[i]),Math.min(o.a[i],o.b[i]));
              const hi=Math.min(Math.max(line.a[i],line.b[i]),Math.max(o.a[i],o.b[i]));
              if(hi-lo>eps)return true;
            }
          }
          continue;
        }
        const d=o.measure?o.measure(line):edgeGap(line,o);
        if(d<(o.kind==="body"?0:gap+o.extra)-eps){
          if(!o.same&&(o.kind==="track"||o.kind==="via"))
            rules.onCopperBlock?.(o.net,to.x,to.y,from.layer);
          return true;
        }
      }
    });
  };
}

// A degree-one copper endpoint becomes a bend when extended, not a T.
function extension(board,net,p){
  const rays=[];
  for(const t of board.tracks??[]){
    if(t.net!==net||t.layer!==p.layer)continue;
    if(Math.hypot(p.x-t.x1,p.y-t.y1)<eps)rays.push([t.x2-p.x,t.y2-p.y]);
    if(Math.hypot(p.x-t.x2,p.y-t.y2)<eps)rays.push([t.x1-p.x,t.y1-p.y]);
  }
  return ([u,v])=>rays.length===1&&u*rays[0][0]+v*rays[0][1]>=-eps?4:0;
}

function escape(p,dir,rules){
  if(p.hole||!p.width)return 0;
  const a=(dir*45-(p.angle??0))*Math.PI/180;
  return Math.min(p.width/Math.abs(Math.cos(a)),(p.height??p.width)/Math.abs(Math.sin(a)))/2+
    (rules.minEscapeMm??0);
}

// A round-ended trace touching a rectangular pin has its centre within
// radius of that rectangle. Split this box on the pin's long axis. If each
// half is entirely inside a foreign neighbour's clearance halo, the pin
// cannot be reached even with a finer grid or by approaching at an angle.
function blockedTerminal(p,pads,width,clearance){
  const row={ref:p.ref,pin:p.pin,net:p.net,x:p.x,y:p.y,width,clearance,code:"NO_LEGAL_PAD_EXIT"};
  const r=width/2,vertical=p.height>=p.width,theta=(p.angle??0)*Math.PI/180;
  const c=Math.cos(theta),s=Math.sin(theta),half=Math.min(p.width,p.height)/2+r;
  const reach=Math.max(p.width,p.height)/2+r;
  const bounds=[];
  for(const sign of [-1,1]){
    let best;
    for(const q of pads){
      if(q.ref!==p.ref||q.net===p.net||q.layer!==p.layer||q.shape!=="rect"||
        q.diameter||!(q.width>0&&q.height>0)||((q.angle??0)-(p.angle??0))%180!==0)continue;
      const dx=q.x-p.x,dy=q.y-p.y,a=c*dx+s*dy,b=c*dy-s*dx;
      const t=sign*(vertical?a:b),l=vertical?b:a;
      if(!(t>0))continue;
      const lateral=Math.max(0,t,half-t)-(vertical?q.width:q.height)/2;
      const longitudinal=Math.abs(l)+reach-(vertical?q.height:q.width)/2;
      const gap=Math.hypot(Math.max(0,lateral),Math.max(0,longitudinal))-r;
      if(!best||gap<best.gap)best={gap,pin:q.pin};
    }
    if(!best||!(best.gap<clearance-eps))return row;
    bounds.push(best);
  }
  return {...row,blockingPins:bounds.map(b=>b.pin),maxPossibleGapMm:Math.max(...bounds.map(b=>b.gap))};
}
function output(node,net,width,diameter,drill,expanded){
  const tracks=[],vias=[];
  for(let p=node;p.prev;){
    if(p.dir<0){
      vias.push({net,x:p.x,y:p.y,diameter,drill});
      p=p.prev;
    }else{
      const q=p;
      do{p=p.prev}while(p.dir===q.dir);
      tracks.push({net,width,layer:q.layer,x1:p.x,y1:p.y,x2:q.x,y2:q.y});
    }
  }
  return {tracks:tracks.reverse(),vias:vias.reverse(),expanded};
}

function push(heap,p){
  let i=heap.length;
  while(i&&heap[(i-1)>>1].f>p.f){heap[i]=heap[(i-1)>>1];i=(i-1)>>1}
  heap[i]=p;
}
function pop(heap){
  const first=heap[0],last=heap.pop();
  if(heap.length){
    let i=0,j;
    while((j=2*i+1)<heap.length){
      if(j+1<heap.length&&heap[j+1].f<heap[j].f)j++;
      if(last.f<=heap[j].f)break;
      heap[i]=heap[j];i=j;
    }
    heap[i]=last;
  }
  return first;
}

export function findPath(board,rules,{net,start,end,width,signal,history,reject,connected=[]}){
  signal?.throwIfAborted();
  let expanded=0;
  const fail=reason=>({tracks:[],vias:[],reason,expanded});
  const {gridMm:step=.25,maxExpanded=30000,viaDiameter:diameter=.6,viaDrill:drill=.3,
    viaCost=4,maxDiagonalMm=Infinity,layers}=rules;
  const minimum=Math.max(rules.minWidth,rules.minWidthByNet?.[net]??0);
  width??=minimum;
  if(!Number.isFinite(width)||!(width>=minimum&&width>0))return fail("INVALID_WIDTH");
  if(!net||!Number.isInteger(layers)||layers<1||!(step>0&&rules.minClearance>0)||
    ![board.width,board.height,step].every(Number.isFinite)||
    ![start,end].every(p=>p&&(!p.net||p.net===net)&&Number.isInteger(p.layer)&&
      p.layer>=1&&p.layer<=layers&&xy(p).every(Number.isFinite)))return fail("INVALID_INPUT");
  const high=rules.highSpeed?.find(h=>h.net===net);
  const allowed=high?.allowedLayers??Array.from({length:layers},(_,i)=>i+1);
  // easyeda-agent pcbrouting.Request.MaxDetour (568b5437). A bounded
  // corridor lets a blocked demand trigger route-order backtracking.
  const detour=high?.maxDetourMm??rules.maxDetourMm;
  const bounded=Number.isFinite(detour);
  const left=Math.min(start.x,end.x),right=Math.max(start.x,end.x);
  const bottom=Math.min(start.y,end.y),top=Math.max(start.y,end.y);
  const viaLimit=Math.min(high?.maxVias??Infinity,rules.maxVias??Infinity);
  if(!allowed.includes(start.layer)||!allowed.includes(end.layer))return fail("NO_PATH");
  const clear=geometry(board,rules,net,start,end);
  // A round cap may land on the end of an elongated SMD pad even if
  // its centre line cannot reach the pad centre between adjacent pins.
  function contacts(p,target){
    const center=clear(p,p,width);
    if(p.shape!=="rect"||p.drill||p.hole||p.throughHole||!(p.width>0&&p.height>0))return center?[p]:[];
    if(center&&Math.max(p.width,p.height)<2*Math.min(p.width,p.height))return [p];
    const theta=(p.angle??0)*Math.PI/180;
    const options=center?[p]:[];
    for(const [angle,span,side] of [[theta,p.width,p.height],[theta+Math.PI/2,p.height,p.width]]){
      for(const sign of [-1,1]){
        const u=sign*Math.cos(angle),v=sign*Math.sin(angle);
        function land(shift){
          // Stay on the edge span, with at least a quarter-radius of overlap.
          for(const offset of [0,.25,.5,.625,.75]){
            const d=span/2+offset*width/2;
            const q={x:round(p.x+d*u-shift*v),y:round(p.y+d*v+shift*u),layer:p.layer,landing:true,u,v};
            if(!clear(q,q,width))continue;
            // A locating hole can obstruct a straight launch even while the
            // pad centre is accessible. Keep a legal outward 45 degree exit.
            if(!clear(q,{...q,x:q.x+step*u,y:q.y+step*v},width)){
              if(!rules.keepouts?.some(z=>z.kind==='locator'&&z.owner===p.ref)||
                ![-1,1].some(k=>clear(q,{...q,x:q.x+step*(u-k*v),y:q.y+step*(v+k*u)},width)))continue;
            }
            options.push(q);
            return true;
          }
          return false;
        }
        // An asymmetric neighbour can seal the midpoint yet leave a usable
        // strip at either end. Retain only the closest legal exit per flank.
        if(!land(0)&&!center)for(const flank of [-1,1])
          for(const f of [.25,.5,.75,1])if(land(flank*f*side/2))break;
      }
    }
    return options.sort((a,b)=>distance(a,target)-distance(b,target));
  }
  // Each additional root is a pad already joined by a completed leg of this
  // same tree. Never seed from arbitrary copper or unconnected same-net pads.
  const roots=[start,...connected.filter(p=>p!==start&&p.net===net&&
    board.pads?.includes(p)&&allowed.includes(p.layer)&&xy(p).every(Number.isFinite))];
  const sources=roots.flatMap(p=>contacts(p,end)),targets=contacts(end,start);
  if(!sources.length||!targets.length){
    const result=fail("NO_PATH");
    const sealed=[...(!sources.length?roots:[]),...(!targets.length?[end]:[])]
      .filter(p=>p.shape==="rect"&&!p.drill&&!p.hole&&!p.throughHole&&!p.diameter&&p.width>0&&p.height>0);
    if(sealed.length)result.blockedTerminals=sealed.map(p=>blockedTerminal(p,board.pads??[],width,rules.minClearance));
    return result;
  }
  const heap=[],best=new Map();
  // A legal pad contact is not necessarily a way out. Distinguish an
  // exhausted local pocket from a distant channel blockage or a time limit.
  const local=roots.length===1&&start.shape==="rect"&&!start.hole&&!start.throughHole&&!start.drill;
  const pocketRadius=Math.hypot(start.width,start.height)/2+2*(width+rules.minClearance);
  let trapped=local&&distance(start,end)>pocketRadius,maxReachMm=0;
  const minRun=rules.minSegmentMm??0;
  const arrivals=new Map(targets.map(t=>[t,extension(board,net,t)]));
  const targetAt=p=>p.layer===end.layer&&targets.find(t=>distance(p,t)<eps);
  const endRun=dirs.map((_,i)=>escape(end,i,rules));
  // Negotiated routing pays a congestion surcharge. When its frontier stalls
  // on many nearly equivalent exits, favour progress without buying nodes or
  // discounting physical constraints. Keep placement probes on ordinary A*.
  let searchWeight=1;
  const fallback=rules.searchWeight??(history?1.5:1);
  const switchAt=Number.isFinite(fallback)&&fallback>1?Math.min(512,Math.floor(maxExpanded/4)):Infinity;
  function offer(p){
    if(bounded&&Math.hypot(Math.max(0,left-p.x,p.x-right),Math.max(0,bottom-p.y,p.y-top))>detour+eps)return;
    let h=Infinity;
    for(const t of targets){
      const dx=Math.abs(p.x-t.x),dy=Math.abs(p.y-t.y);
      h=Math.min(h,Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy));
    }
    const run=p.dir>=0&&p.dir%2&&Number.isFinite(maxDiagonalMm)?p.run:
      Math.min(p.run,Math.max(p.required,endRun[p.dir]??0));
    const k=[p.x,p.y,p.layer,p.dir,round(run),p.first?p.required:0,p.first?1:0,Number.isFinite(viaLimit)?p.count:0].join();
    if(best.get(k)<=p.g+eps)return;
    best.set(k,p.g);
    p.h=h;
    p.f=p.g+h*searchWeight+(p.layer===end.layer?0:viaCost);p.key=k;
    push(heap,p);
  }
  for(const source of sources){
    offer({x:source.x,y:source.y,layer:source.layer,dir:-1,run:0,required:0,first:true,count:0,g:0,
      source,leave:extension(board,net,source)});
  }
  while(heap.length){
    signal?.throwIfAborted();
    if(expanded===switchAt&&searchWeight===1){
      searchWeight=fallback;
      for(const q of heap.splice(0)){
        q.f+=q.h*(searchWeight-1);
        push(heap,q);
      }
    }
    const p=pop(heap);
    if(best.get(p.key)<p.g-eps)continue;
    if(expanded>=maxExpanded)return fail("SEARCH_LIMIT");
    expanded++;
    if(trapped){
      maxReachMm=Math.max(maxReachMm,distance(start,p));
      if(p.count||maxReachMm>pocketRadius)trapped=false;
    }
    const arrived=targetAt(p);
    if(arrived){
      if(!p.prev&&(arrived.landing||p.source.landing))continue;
      const entry=arrived.landing?rules.minEscapeMm??0:endRun[p.dir]??0;
      if(p.run+eps>=Math.max(p.required,entry))return output(p,net,width,diameter,drill,expanded);
      continue;
    }
    const ready=p.run+eps>=p.required;
    for(let dir=0;dir<8;dir++){
      const bend=p.dir>=0&&dir!==p.dir;
      if(bend&&(!ready||![1,7].includes(Math.abs(dir-p.dir))))continue;
      const [u,v]=dirs[dir];
      if(!p.prev&&p.source.landing&&p.source.u*u+p.source.v*v<=eps)continue;
      // Add a shortened step at a terminal axis to reach off-grid pads exactly.
      const steps=[];
      for(const t of targets){
        const ax=u*(t.x-p.x),ay=v*(t.y-p.y);
        const delta=Math.min(step,ax>eps?ax:Infinity,ay>eps?ay:Infinity);
        if(delta<step-eps&&!steps.includes(delta))steps.push(delta);
      }
      steps.push(step);
      for(const d of steps){
        const len=d*(dir%2?Math.SQRT2:1),run=(bend?0:p.run)+len;
        if(dir%2&&run>maxDiagonalMm+eps)continue;
        const next={x:round(p.x+d*u),y:round(p.y+d*v),layer:p.layer};
        if(!clear(p,next,width)){reject?.(next.x,next.y,p.layer);continue;}
        const first=p.first&&!bend;
        const required=Math.max(minRun,first?(p.source.landing?rules.minEscapeMm??0:escape(p.source,dir,rules)):0);
        const target=targetAt(next);
        if(target?.landing&&target.u*u+target.v*v>=-eps)continue;
        const penalty=Math.max(0,history?.(next.x,next.y,p.layer,net)??0);
        offer({...next,dir,run,required,first,source:first?p.source:null,prev:p,count:p.count,
          g:p.g+len*(1+penalty)+(bend?(rules.bendCost??.35):0)+
            (!p.prev?p.leave([u,v]):0)+(target?arrivals.get(target)([-u,-v]):0)});
      }
    }
    if(!ready||p.dir<0||p.count>=viaLimit||allowed.length<2||!(diameter>drill&&drill>0))continue;
    if(!clear(p,p,diameter,true))continue;
    let crowded=false;
    for(let q=p;q.prev;q=q.prev)if(q.dir<0&&distance(q,p)<diameter+rules.minClearance-eps){
      crowded=true;break;
    }
    if(crowded)continue;
    for(const layer of allowed)if(layer!==p.layer&&layer>=1&&layer<=layers){
      offer({x:p.x,y:p.y,layer,dir:-1,run:0,required:0,first:false,count:p.count+1,
        prev:p,g:p.g+viaCost});
    }
  }
  const result=fail("NO_PATH");
  if(trapped){
    const {x,y,ref,pin}=start;
    const a=(start.angle??0)*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const edgeSpace=Math.min(Math.min(x,board.width-x)-(c*start.width+s*start.height)/2,
      Math.min(y,board.height-y)-(s*start.width+c*start.height)/2);
    // Translation needed specifically for a via between the outer pad edge
    // and board outline, not a claim that other directions are impossible.
    const minimumShiftMm=Math.max(0,(rules.minEdgeMm??rules.minEdge??0)+diameter+rules.minClearance-edgeSpace);
    result.blockedTerminals=[{ref,pin,net,x,y,width,clearance:rules.minClearance,
      code:"TRAPPED_PAD_ESCAPE",maxReachMm,minimumShiftMm}];
  }
  return result;
}

import {power} from './route-policy.mjs'
// Cut a narrow outward-only pin exit in local package coordinates.
export function chipZones(board,rules,net){
 const kind=rules.netRules?.[net]?.kind
 if(!(kind?kind==='power':power.test(net)||rules.powerNets?.includes(net)||rules.supplies?.some(s=>s.net===net)))return []
 const zones=[]
 for(const p of board.parts??[]){
  if(p.dnp||p.mounted===false||!p.width||!p.height||
    !(/^(U|IC)\d/i.test(p.ref)||/^(mcu|ic|sensor|regulator|driver|opamp|processor)$/i.test(p.role)))continue
  const a=(p.angle??0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),w=p.width/2,h=p.height/2
  let boxes=[[-w,-h,w,h]]
  for(const q of board.pads??[]){
   if(q.ref!==p.ref||q.net!==net)continue
   const x=c*(q.x-p.x)+s*(q.y-p.y),y=c*(q.y-p.y)-s*(q.x-p.x)
   const r=Math.max(rules.minWidth??0,rules.minWidthByNet?.[net]??0,rules.netRules?.[net]?.minWidth??0)/2+.001
   if(Math.abs(x)>w+r||Math.abs(y)>h+r)continue
   const theta=((q.angle??0)-(p.angle??0))*Math.PI/180
   const dx=(Math.abs(Math.cos(theta))*q.width+Math.abs(Math.sin(theta))*q.height)/2||0
   const dy=(Math.abs(Math.sin(theta))*q.width+Math.abs(Math.cos(theta))*q.height)/2||0
   const [l,b,u,t]=w-Math.abs(x)<h-Math.abs(y)?
    [x<0?-w:x-r,y-r-dy,x<0?x+r:w,y+r+dy]:[x-r-dx,y<0?-h:y-r,x+r+dx,y<0?y+r:h]
   boxes=boxes.flatMap(([i,j,k,m])=>{
    if(i>=u||k<=l||j>=t||m<=b)return [[i,j,k,m]]
    const L=Math.max(i,l),R=Math.min(k,u)
    return [[i,j,L,m],[R,j,k,m],[L,j,R,b],[L,t,R,m]].filter(([a,b,c,d])=>a<c&&b<d)
   })
  }
  for(const [i,j,k,m] of boxes){
   const x=(i+k)/2,y=(j+m)/2
   zones.push({ref:p.ref,x:p.x+c*x-s*y,y:p.y+s*x+c*y,width:k-i,height:m-j,angle:p.angle})
  }
 }
 return zones
}
export function routeZoneIssues(board,rules){
 const issues=[]
 for(const v of board.vias??[]){
  const actual=Math.min(v.x,v.y,board.width-v.x,board.height-v.y)-v.diameter/2
  if(actual<rules.minViaEdgeMm-eps)issues.push({code:'viaEdge',severity:'hard',
   source:'route-policy',net:v.net,at:xy(v),actual,required:rules.minViaEdgeMm,
   reason:'过孔铜边至板框净距不足',repair:'将过孔向板内移动'})
 }
 const zones=[...rules.keepouts??[],...rules.routeKeepouts??[],...board.keepouts??[]]
 for(const z of new Set(zones)){
  const zone=zonePose(board,z)
  const required=Math.max(rules.minClearance,zone.clearance??0)
  const gap=zone.diameter?line=>edgeGap(line,{a:xy(zone),b:xy(zone),width:zone.diameter}):rectangle(zone)
  for(const t of [...board.tracks??[],...board.vias??[]]){
   if(zone.allowNets?.includes(t.net)||zone.layer&&t.layer&&t.layer!==zone.layer)continue
   const a=[t.x1??t.x,t.y1??t.y],b=[t.x2??t.x,t.y2??t.y]
   const actual=gap({a,b,width:t.diameter??t.width})
   if(actual<required-eps)issues.push({code:'routeKeepout',severity:'hard',
    source:'route-policy',ref:zone.ref,net:t.net,layer:t.layer,at:a,end:b,actual,
    required,reason:'铜边至禁布区净距不足',repair:'移动过孔或绕开禁布区'})
  }
 }
 return issues
}
export function powerIssues(board,rules){
 const cache=new Map(),issues=[]
 for(const t of [...board.tracks??[],...board.vias??[]]){
  if(!cache.has(t.net))cache.set(t.net,chipZones(board,rules,t.net).map(z=>({ref:z.ref,gap:rectangle(z)})))
  const a=[t.x1??t.x,t.y1??t.y],b=[t.x2??t.x,t.y2??t.y]
  const hit=cache.get(t.net).find(z=>z.gap({a,b,width:t.diameter??t.width}) < -eps)
  if(hit)issues.push({severity:'hard',code:'powerUnderChip',source:'电源绕行约束',ref:hit.ref,net:t.net,layer:t.layer,at:a,end:b,repair:'从供电脚向外出线，主干绕过芯片'})
 }
 return issues
}
