/**
 * Placement heuristic, not routed geometry. H4 mm coordinates, absolute pad
 * centers, centered rectangular bodies, angles in degrees. Same-face body
 * shadows are soft obstacles. Keepouts without layer span all faces.
 * Only compare identical terminal lists, constraints and board sizes.
 * Explicit planes are deferred to the copper analyzer. Cross-face edges are
 * projected on both terminal faces, never treated as verified transitions.
 * Optional pressureEscapeMm overrides a two-pitch lookahead. minWidthByNet
 * may raise demand. Pads without dimensions obstruct as points.
 */
const eps=1e-8;
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const dirs=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
const xy=p=>[p.x,p.y];
const along=(p,[dx,dy],d)=>({x:p.x+d*dx,y:p.y+d*dy});
const point=p=>Number.isFinite(p.x)&&Number.isFinite(p.y);
const positive=v=>Number.isFinite(v)&&v>0;
const padId=p=>JSON.stringify([p.ref,p.pin,p.x,p.y,p.layer]);

// Prim over physical pads. Stable tie-breaking avoids input order as a score.
function tree(pads){
  const [first,...others]=[...pads].sort((a,b)=>padId(a).localeCompare(padId(b)));
  const work=others.map(b=>({a:first,b,length:distance(first,b)})),edges=[];
  while(work.length){
    let index=0;
    for(let i=1;i<work.length;i++)if(work[i].length<work[index].length)index=i;
    const [edge]=work.splice(index,1);
    edges.push(edge);
    for(const e of work){
      const d=distance(edge.b,e.b);
      if(d<e.length){e.a=edge.b;e.length=d}
    }
  }
  return edges;
}
function box(p){
  const r=(p.angle??0)*Math.PI/180;
  return {...p,c:Math.cos(r),s:Math.sin(r),w:(p.width??0)/2,h:(p.height??0)/2};
}
// Signed interval on an infinite line in the rectangle's own coordinates.
// Square expansion at corners conservatively estimates clearance.
function interval(p,[dx,dy],o,margin=0){
  const x=p.x-o.x,y=p.y-o.y;
  let lo=-Infinity,hi=Infinity;
  for(const [u,v,r] of [[x*o.c+y*o.s,dx*o.c+dy*o.s,o.w+margin],
    [y*o.c-x*o.s,dy*o.c-dx*o.s,o.h+margin]]){
    if(Math.abs(v)<eps){
      if(Math.abs(u)>r-eps)return null;
    }else{
      const a=(-r-u)/v,b=(r-u)/v;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      if(hi-lo<=eps)return null;
    }
  }
  return [lo,hi];
}
const onFace=(o,l)=>o.throughHole||o.layer==null||o.layer===l;
export function placementPressure(board,rules={}){
  const conflicts=[],escapes=[],channels=[],edges=[];
  const result={cost:0,lengthMm:0,conflicts,escapes,channels,edges,estimated:true};
  function penalize(code,penalty,net,refs,p,layer,actual,required){
    conflicts.push({code,net,refs:[...new Set(refs)],at:p?xy(p):null,layer,actual,required});
    result.cost+=penalty;
  }
  const {width,height}=board,{minWidth,minClearance:gap}=rules;
  const parts=board.parts??[],pads=board.pads??[],zones=rules.keepouts??[];
  if(![width,height,minWidth].every(positive)||!Number.isFinite(gap)||gap<0||!pads.length||
      !Number.isFinite(rules.minEdge??0)||(rules.minEdge??0)<0||
      [...parts,...zones].some(p=>!point(p)||!positive(p.width)||!positive(p.height)||!Number.isFinite(p.angle??0))||
      pads.some(p=>!point(p)||!p.ref||p.layer==null||!Number.isFinite(p.angle??0))){
    penalize("MISSING_GEOMETRY",1e9,null,[],null,null,null,"板框、线规、焊盘与本体");
    return result;
  }
  const boundary=box({x:width/2,y:height/2,width,height});
  const obstacles=[
    ...parts.filter(p=>p.mounted!==false&&!p.dnp).map(box),
    ...zones.map((p,i)=>box({...p,ref:p.ref??"keepout:"+i,zone:true}))
  ];
  const terminals=pads.map(p=>box({...p,width:positive(p.width)?p.width:0,height:positive(p.height)?p.height:0}));
  const nets=new Map();
  for(const p of terminals){
    if(!p.net||rules.planes?.[p.net])continue;
    if(!nets.has(p.net))nets.set(p.net,[]);
    nets.get(p.net).push(p);
  }
  for(const [net,group] of nets){
    if(group.length<2)continue;
    const w=positive(rules.minWidthByNet?.[net])?Math.max(minWidth,rules.minWidthByNet[net]):minWidth;
    const margin=gap+w/2;
    for(const p of group){
      const reach=positive(rules.pressureEscapeMm)?rules.pressureEscapeMm:2*(w+gap);
      const blockedBy=new Set(),open=[];
      const radius=reach+Math.hypot(p.w,p.h);
      const near=o=>onFace(o,p.layer)&&Math.abs(o.x-p.x)<=radius+o.w+o.h+2*margin&&
        Math.abs(o.y-p.y)<=radius+o.w+o.h+2*margin;
      const neighbors=obstacles.filter(o=>(o.zone||o.ref!==p.ref)&&near(o))
        .concat(terminals.filter(q=>q.net!==net&&near(q)));
      for(const [index,dir] of dirs.entries()){
        const end=(interval(p,dir,p)?.[1]??0)+reach;
        const edge=interval(p,dir,boundary,-((rules.minEdge??0)+w/2));
        if(!edge||edge[0]>eps||edge[1]<end-eps){blockedBy.add("board");continue}
        const blocks=o=>{
          const span=interval(p,dir,o,margin);
          return span&&span[1]>eps&&span[0]<end-eps;
        };
        const hit=neighbors.find(blocks);
        if(hit)blockedBy.add(hit.ref);
        else open.push(index*45);
      }
      escapes.push({net,ref:p.ref,pin:p.pin,layer:p.layer,at:xy(p),open,blockedBy:[...blockedBy]});
      result.cost+=(8-open.length)/8;
      if(open.length<2)penalize("ESCAPE",open.length?4:16,net,[p.ref,...blockedBy],p,p.layer,open.length,2);
    }
    for(const {a,b,length} of tree(group)){
      const refs=[a.ref,b.ref];
      edges.push({net,from:[a.ref,a.pin],to:[b.ref,b.pin],lengthMm:length});
      result.lengthMm+=length;
      if(length<=eps){penalize("COINCIDENT",20,net,refs,a,a.layer,0,w);continue}
      if(a.layer!==b.layer)result.cost+=2;
      const dir=[(b.x-a.x)/length,(b.y-a.y)/length];
      for(const layer of new Set([a.layer,b.layer])){
        const obs=obstacles.filter(o=>onFace(o,layer)&&(o.zone||!refs.includes(o.ref)));
        for(const o of obs){
          const slice=interval(a,dir,o,margin);
          if(!slice)continue;
          const start=Math.max(slice[0],0),end=Math.min(slice[1],length);
          if(end-start>eps)penalize(o.zone?"KEEPOUT":"BODY",5+end-start,net,
            [...refs,o.ref],along(a,dir,(start+end)/2),layer,end-start,0);
        }
        channels.push({net,refs,layer,a:xy(a),b:xy(b),width:w,dir,lengthMm:length});
      }
    }
  }
  // Probe each edge at midspan and at nearby projected obstacle centers.
  // The two nearest transverse boundaries delimit one open channel.
  for(const e of channels){
    const p={x:e.a[0],y:e.a[1]},[dx,dy]=e.dir,normal=[-dy,dx];
    const obs=obstacles.filter(o=>onFace(o,e.layer)&&(o.zone||!e.refs.includes(o.ref)));
    const peers=channels.filter(q=>q.net!==e.net&&q.layer===e.layer&&
      Math.abs(dx*q.dir[0]+dy*q.dir[1])>0.95);
    const stations=new Set([e.lengthMm/2]);
    for(const o of obs){
      const pos=(o.x-p.x)*dx+(o.y-p.y)*dy;
      if(pos>eps&&pos<e.lengthMm-eps&&
        Math.abs((o.y-p.y)*dx-(o.x-p.x)*dy)<Math.hypot(o.w,o.h)+4*(gap+e.width))stations.add(pos);
    }
    let worst=null;
    for(const d of stations){
      const at=along(p,e.dir,d),span=interval(at,normal,boundary);
      if(!span||span[0]>0||span[1]<0)continue;
      let [lo,hi]=span,left="board",right="board";
      for(const o of obs){
        const s=interval(at,normal,o);
        if(!s)continue;
        if(s[0]<=0&&s[1]>=0){lo=hi=0;left=right=o.ref;break}
        if(s[1]<0&&s[1]>lo){lo=s[1];left=o.ref}
        if(s[0]>0&&s[0]<hi){hi=s[0];right=o.ref}
      }
      const demand=new Map([[e.net,e.width]]);
      for(const q of peers){
        const t=((at.x-q.a[0])*dx+(at.y-q.a[1])*dy)/(dx*q.dir[0]+dy*q.dir[1]);
        if(t<0||t>q.lengthMm)continue;
        const offset=(q.a[1]+q.dir[1]*t-at.y)*dx-(q.a[0]+q.dir[0]*t-at.x)*dy;
        if(offset>=lo&&offset<=hi)demand.set(q.net,q.width);
      }
      const required=[...demand.values()].reduce((x,y)=>x+y,0)+(demand.size-1)*gap+
        [left,right].reduce((s,id)=>s+(id==="board"?(rules.minEdge??0):gap),0);
      const free=hi-lo,slack=free-required;
      if(!worst||slack<worst.slack)worst={at:xy(at),sides:[left,right],nets:[...demand.keys()],free,required,slack};
    }
    e.bottleneck=worst;
    if(worst?.slack < -eps)
      penalize("CHANNEL",6-worst.slack*2,e.net,[...e.refs,...worst.sides],
        {x:worst.at[0],y:worst.at[1]},e.layer,worst.free,worst.required);
  }
  // Coefficients are placement tie-breakers, not fabrication thresholds.
  result.cost+=result.lengthMm;
  return result;
}
