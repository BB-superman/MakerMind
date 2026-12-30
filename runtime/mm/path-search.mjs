// H4 geometry in mm. Reuse the audit's round-ended copper distance kernel.
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {skillsDirectory} from "./skills.mjs";
const {edgeGap}=await import(pathToFileURL(join(skillsDirectory(),"makermind-hardware","scripts","copper-review.mjs")));

const eps=1e-7, dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const xy=p=>[p.x,p.y];
const round=x=>Math.round(x*1e9)/1e9;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function rectangle(p){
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

// Static broad phase: index copper once per search, not once per expanded cell.
function geometry(board,rules,net,start,end){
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
    const rect=kind==="pad"&&!p.diameter&&p.shape!=="circle"||kind==="body"||kind==="zone";
    const row={a,b,width,layer:p.throughHole||p.hole||p.drill?null:p.layer,kind,same:p.net===net,
      measure:rect?rectangle(p):null};
    visit(...a,...b,rect?Math.hypot(width,p.height??width)/2:width/2,k=>{
      if(!buckets.has(k))buckets.set(k,[]);
      buckets.get(k).push(row);
    });
  }
  const pads=new Set([...(board.pads??[]),start,end]);
  const connected=new Set([...pads].filter(p=>p.net===net||p===start||p===end).map(p=>p.ref));
  for(const p of pads)add(p===start||p===end?{...p,net}:p,"pad");
  for(const p of board.parts??[])if(!connected.has(p.ref)&&!p.dnp&&p.mounted!==false)add(p,"body");
  for(const p of [...(rules.keepouts??[]),...(board.keepouts??[])])add(p,"zone");
  for(const p of board.tracks??[])add(p,"track");
  for(const p of board.vias??[])add(p,"via");
  let stamp=0;
  return (from,to,width,via=false)=>{
    const r=width/2,margin=r+(rules.minEdgeMm??rules.minEdge??0);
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
        if(d<(o.kind==="body"?0:gap)-eps)return true;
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

export function findPath(board,rules,{net,start,end,width,signal,history}){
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
  const viaLimit=Math.min(high?.maxVias??Infinity,rules.maxVias??Infinity);
  if(!allowed.includes(start.layer)||!allowed.includes(end.layer))return fail("NO_PATH");
  const clear=geometry(board,rules,net,start,end);
  if(!clear(start,start,width)||!clear(end,end,width))return fail("NO_PATH");
  const heap=[],best=new Map();
  const leave=extension(board,net,start),arrive=extension(board,net,end);
  const minRun=rules.minSegmentMm??0;
  const endRun=dirs.map((_,i)=>escape(end,i,rules));
  function offer(p){
    const dx=Math.abs(p.x-end.x),dy=Math.abs(p.y-end.y);
    const h=Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy)+(p.layer===end.layer?0:viaCost);
    const run=p.dir>=0&&p.dir%2&&Number.isFinite(maxDiagonalMm)?p.run:
      Math.min(p.run,Math.max(p.required,endRun[p.dir]??0));
    const k=[p.x,p.y,p.layer,p.dir,round(run),p.first?1:0,Number.isFinite(viaLimit)?p.count:0].join();
    if(best.get(k)<=p.g+eps)return;
    best.set(k,p.g);
    p.f=p.g+h;p.key=k;
    push(heap,p);
  }
  offer({x:start.x,y:start.y,layer:start.layer,dir:-1,run:0,required:0,first:true,count:0,g:0});
  while(heap.length){
    signal?.throwIfAborted();
    const p=pop(heap);
    if(best.get(p.key)<p.g-eps)continue;
    if(expanded>=maxExpanded)return fail("SEARCH_LIMIT");
    expanded++;
    if(p.layer===end.layer&&distance(p,end)<eps){
      if(p.run+eps>=Math.max(p.required,endRun[p.dir]??0))return output(p,net,width,diameter,drill,expanded);
      continue;
    }
    const ready=p.run+eps>=p.required;
    for(let dir=0;dir<8;dir++){
      const bend=p.dir>=0&&dir!==p.dir;
      if(bend&&(!ready||![1,7].includes(Math.abs(dir-p.dir))))continue;
      const [u,v]=dirs[dir];
      // Add a shortened step at a terminal axis to reach off-grid pads exactly.
      const ax=u*(end.x-p.x),ay=v*(end.y-p.y);
      const delta=Math.min(step,ax>eps?ax:Infinity,ay>eps?ay:Infinity);
      for(const d of delta<step-eps?[delta,step]:[step]){
        const len=d*(dir%2?Math.SQRT2:1),run=(bend?0:p.run)+len;
        if(dir%2&&run>maxDiagonalMm+eps)continue;
        const next={x:round(p.x+d*u),y:round(p.y+d*v),layer:p.layer};
        if(!clear(p,next,width))continue;
        const first=p.first&&!bend;
        const required=Math.max(minRun,first?escape(start,dir,rules):0);
        const penalty=Math.max(0,history?.(next.x,next.y,p.layer,net)??0);
        offer({...next,dir,run,required,first,prev:p,count:p.count,
          g:p.g+len*(1+penalty)+(bend?(rules.bendCost??.35):0)+
            (!p.prev?leave([u,v]):0)+(p.layer===end.layer&&distance(next,end)<eps?arrive([-u,-v]):0)});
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
  return fail("NO_PATH");
}
