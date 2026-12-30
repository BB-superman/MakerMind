import {edgeGap} from "./copper-review.mjs";
const minus=([x,y],[u,v])=>[x-u,y-v];
const len=v=>Math.hypot(...v);
const cross=([x,y],[u,v])=>x*v-y*u;
const move=(p,d,t)=>p.map((v,i)=>Number((v+t*d[i]).toFixed(4)));
const same=(p,q)=>len(minus(p,q))<0.00001;
const other=(l,p)=>same(l.a,p)?l.b:l.a;
const touches=(l,p)=>edgeGap(l,{a:p,b:p,width:0})<=-l.width/2+1e-5;
const size=l=>len(minus(l.b,l.a));

function slide(mid,ends,distance){
  const d=minus(mid.b,mid.a),newEnds=[];
  for(const [i,p] of [mid.a,mid.b].entries()){
    const q=other(ends[i],p),v=minus(q,p);
    const t=distance*len(d)/cross(d,v);
    if(!Number.isFinite(t)||t>=1||Math.abs(t)*len(v)>15)return;
    const point=move(p,v,t);
    if(len(minus(q,point))<1)return;
    newEnds.push(point);
  }
  const [a,b]=newEnds;
  if(len(minus(b,a))<1||minus(b,a).reduce((s,x,i)=>s+x*d[i],0)<=0)return;
  return [{...mid,a,b},...ends.map((l,i)=>({...l,[same(l.a,i?mid.b:mid.a)?"a":"b"]:newEnds[i]}))];
}

// Conservative copper envelopes from the same pcbGeometry used by independent D001.
export function clearanceObstacles(geo){
  const pads=geo.pads.map(p=>{
    const x=p.x-p.w/2,y=p.y-p.h/2,u=x+p.w,v=y+p.h;
    const corners=[[x,y],[u,y],[u,v],[x,v]];
    return {net:p.net,layer:p.layer,x,y,u,v,edges:corners.map((a,i)=>({a,b:corners[(i+1)%4],width:0}))};
  });
  return [...pads,...geo.vias.map(v=>({net:v.net,layer:12,a:[v.x,v.y],b:[v.x,v.y],width:v.width}))];
}
export function obstacleGap(l,o){
  if(!o.edges)return edgeGap(l,o);
  if([l.a,l.b].some(([x,y])=>x>=o.x&&x<=o.u&&y>=o.y&&y<=o.v))return -l.width/2;
  return Math.min(...o.edges.map(e=>edgeGap(l,e)));
}
function losses(lines,obstacles,limit){
  const gaps=new Map();
  for(const l of lines){
    const margin=limit+l.width/2;
    const left=Math.min(l.a[0],l.b[0])-margin,right=Math.max(l.a[0],l.b[0])+margin;
    const bottom=Math.min(l.a[1],l.b[1])-margin,top=Math.max(l.a[1],l.b[1])+margin;
    for(let i=0;i<obstacles.length;i++){
      const o=obstacles[i];
      if(o.net===l.net||l.layer!==12&&o.layer!==12&&o.layer!==l.layer)continue;
      if(o.edges?(o.x>right||o.u<left||o.y>top||o.v<bottom):
        (Math.min(o.a[0],o.b[0])-o.width/2>right||Math.max(o.a[0],o.b[0])+o.width/2<left||
         Math.min(o.a[1],o.b[1])-o.width/2>top||Math.max(o.a[1],o.b[1])+o.width/2<bottom))continue;
      const gap=obstacleGap(l,o);
      if(gap<limit-1e-6)gaps.set(l.id+":"+i,gap);
    }
  }
  return gaps;
}

// Allow a sliding T only when both arms remain collinear and attached. All external endpoints, nets, layers and widths stay fixed.
export function repairBends(text,native,{limit=6,attempts=3,blocked=[],geometry,fanout=false,viaMode=false}={}){
  const rows=text.split(/(?<=\n)/),tracks=[],vias=[],fixed=native.placement.flatMap(c=>c.pads.map(p=>p.at));
  let pcb=false;
  rows.forEach((row,index)=>{
    if(!/^\{"type":"(DOCHEAD|LINE|VIA|ARC)"/.test(row))return;
    const [h,b]=row.trimEnd().split("||");
    if(!b||b==="|")return;
    const {type,id}=JSON.parse(h),p=JSON.parse(b.replace(/\|$/,""));
    if(type==="DOCHEAD"){pcb=p.docType==="PCB";return}
    if(!pcb||!p.netName)return;
    if(type==="VIA"){
      const a=[p.centerX,p.centerY];
      vias.push({a,b:a,width:p.viaDiameter,layer:12,net:p.netName,id,index,p,h});
      fixed.push(a);
      return;
    }
    if(type==="ARC")throw Error("Arc endpoint constraints require manual review");
    if([1,2].includes(p.layerId))tracks.push({a:[p.startX,p.startY],b:[p.endX,p.endY],
      width:p.width,layer:p.layerId,net:p.netName,id,index,p,h});
  });
  const conflicts=(list,all)=>list.flatMap(a=>all.filter(b=>b.net!==a.net&&a.layer===b.layer&&edgeGap(a,b)<limit-1e-9).map(b=>[a,b]));
  const edits=[],fixedCopper=geometry?clearanceObstacles(geometry):[];
  function apply({old,trial,removed,delta}){
    edits.push({net:old[0].net,ids:old.map(l=>l.id),offsetMil:delta,removed});
    trial.forEach((l,i)=>{
      Object.assign(old[i],l);
      const [startX,startY]=l.a,[endX,endY]=l.b;
      rows[l.index]=l.h+"||"+JSON.stringify({...l.p,startX,startY,endX,endY})+rows[l.index].slice(rows[l.index].lastIndexOf("}")+1);
    });
  }
  if(viaMode&&geometry?.outlinePts?.length===4){
    const pads=fixedCopper.filter(o=>o.edges);
    for(const via of vias){
      const candidate=relocate(via,vias,tracks,pads,geometry.outline,limit,blocked,edits);
      if(!candidate)continue;
      const {point,trial,old,removed}=candidate;
      const from=via.a;
      apply({old,trial,removed,delta:len(minus(point,from))});
      const edit=edits.at(-1);
      edit.via={id:via.id,from,to:point};
      edit.ids.push(via.id);
      via.a=via.b=point;
      const [centerX,centerY]=point;
      rows[via.index]=via.h+"||"+JSON.stringify({...via.p,centerX,centerY})+rows[via.index].slice(rows[via.index].lastIndexOf("}")+1);
    }
  }
  if(fanout&&geometry)reroute(tracks,fixedCopper,blocked,limit,geometry.outline,apply);
  for(let pass=0;!fanout&&!viaMode&&pass<Math.min(attempts,3);pass++){
    const bad=geometry?tracks.map(l=>[l]):conflicts(tracks,tracks);
    if(!bad.length)break;
    let best;
    for(const mid of new Set(bad.map(([a])=>a))){
      if(geometry)best=undefined;
      const extra=[];
      const ends=[mid.a,mid.b].map((p,i)=>{
        if(fixed.some(q=>len(minus(p,q))<0.1))return;
        const links=tracks.filter(l=>l!==mid&&l.layer===mid.layer&&touches(l,p));
        if(!links.every(l=>l.net===mid.net&&(same(l.a,p)||same(l.b,p))))return;
        if(links.length===2){
          const [u,v]=links.map(l=>minus(other(l,p),p));
          if(Math.abs(cross(u,v))>1e-6||u[0]*v[0]+u[1]*v[1]>=0)return;
          extra.push({line:links[1],p,i});
        }else if(links.length!==1)return;
        return links[0];
      });
      if(!ends.every(Boolean)||ends[0]===ends[1])continue;
      const old=[mid,...ends,...extra.map(e=>e.line)];
      if(old.some(l=>blocked.includes(l.id)||l.p.locked||l.p.groupId||edits.some(e=>e.ids.includes(l.id))))continue;
      const rest=tracks.filter(l=>!old.includes(l));
      if(rest.some(l=>l.layer===mid.layer&&l.net===mid.net&&[l.a,l.b].some(p=>touches(mid,p)))||
        fixed.some(p=>touches(mid,p)))continue;
      const obstacles=geometry?[...fixedCopper,...rest]:rest;
      const baseline=geometry?losses(old,obstacles,limit):null;
      if(baseline?.size===0)continue;
      const count=baseline?.size??conflicts(old,rest).length;
      for(const sign of [-1,1])for(let n=1;n<=16;n++){
        const delta=n*sign/2,trial=slide(mid,ends,delta);
        if(!trial)continue;
        let valid=true;
        for(const {line,p,i} of extra){
          const point=i?trial[0].b:trial[0].a,q=other(line,p);
          const u=minus(p,q),v=minus(point,q);
          if(len(v)<1||u[0]*v[0]+u[1]*v[1]<=0)valid=false;
          trial.push({...line,[same(line.a,p)?"a":"b"]:point});
        }
        if(!valid)continue;
        let removed=count;
        if(geometry){
          const gaps=losses(trial,obstacles,limit);
          removed-=gaps.size;
          if(removed<=0||[...gaps].some(([id,gap])=>!baseline.has(id)||gap<baseline.get(id)-1e-6))continue;
        }else if(conflicts(trial,rest).length)continue;
        const cost=trial.reduce((s,l,i)=>s+Math.abs(size(l)-size(old[i])),0)+Math.abs(delta);
        if(!best||removed>best.removed||removed===best.removed&&cost<best.cost)
          best={old,trial,removed,cost,delta};
        if(!geometry||removed===count)break;
      }
      if(geometry&&best)apply(best);
    }
    if(geometry||!best)break;
    apply(best);
  }
  return {text:rows.join(""),edits,remaining:conflicts(tracks,tracks).length/2};
}

// Translate a two-layer via and intersect the shifted escape rays with the next segments.
function relocate(via,vias,tracks,pads,board,limit,blocked,edits){
  const start=via.a;
  const frozen=l=>l.p.locked||l.p.groupId||blocked.includes(l.id)||edits.some(e=>e.ids.includes(l.id));
  if(frozen(via)||via.p.viaType!=="NORMAL")return;
  const links=tracks.filter(l=>l.net===via.net&&touches(l,start));
  if(links.length!==2||links[0].layer===links[1].layer||
     links.some(l=>frozen(l)||!(same(l.a,start)||same(l.b,start))))return;
  const arms=[];
  for(const l of links){
    const kink=other(l,start);
    const next=tracks.filter(t=>t!==l&&t.layer===l.layer&&touches(t,kink));
    const n=next[0];
    const pinned=next.length!==1||n.net!==via.net||frozen(n)||!(same(n.a,kink)||same(n.b,kink))||
      vias.some(v=>same(v.a,kink))||pads.some(p=>p.net===via.net&&obstacleGap({a:kink,b:kink,width:0},p)<=0);
    arms.push({l,n:pinned?null:n,kink});
  }
  const old=arms.flatMap(({l,n})=>n?[l,n]:[l]);
  const rest=tracks.filter(l=>!old.includes(l));
  if(rest.some(l=>l.net===via.net&&edgeGap(via,l)<=0))return;
  const others=vias.filter(v=>v!==via);
  const obstacles=[...pads,...others,...rest];
  const baseline=losses([via,...old],obstacles,limit);
  if(!baseline.size)return;
  let best;
  for(let i=1;i<=20;i++)for(const dir of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]]){
    const point=move(start,dir,i/2),[x,y]=point;
    if(Math.min(x-board.x1,board.x2-x,y-board.y1,board.y2-y)<via.width/2+12)continue;
    const moved={...via,a:point,b:point};
    if(others.some(o=>edgeGap(moved,o)<limit)||pads.some(p=>obstacleGap(moved,p)<limit))continue;
    const trial=[];
    for(const {l,n,kink} of arms){
      const d=minus(kink,start);
      if(!n){
        const u=minus(kink,point);
        if(Math.abs(cross(d,u))>1e-5||len(u)<1||u[0]*d[0]+u[1]*d[1]<=0)break;
        trial.push({...l,[same(l.a,start)?"a":"b"]:point});
        continue;
      }
      const q=other(n,kink),v=minus(q,kink);
      const t=cross(d,minus(point,kink))/cross(d,v);
      if(!Number.isFinite(t)||t>=1||Math.abs(t)*len(v)>20)break;
      const bend=move(kink,v,t),u=minus(bend,point);
      if(len(u)<1||len(minus(q,bend))<1||u[0]*d[0]+u[1]*d[1]<=0)break;
      trial.push({...l,...(same(l.a,start)?{a:point,b:bend}:{b:point,a:bend})},
        {...n,[same(n.a,kink)?"a":"b"]:bend});
    }
    if(trial.length!==old.length)continue;
    const gaps=losses([moved,...trial],obstacles,limit);
    const removed=baseline.size-gaps.size;
    if(removed<=0||[...gaps].some(([id,g])=>!baseline.has(id)||g<baseline.get(id)-1e-6))continue;
    const cost=len(minus(point,start))+trial.reduce((s,l,j)=>s+Math.abs(size(l)-size(old[j])),0);
    if(!best||removed>best.removed||removed===best.removed&&cost<best.cost)best={point,old,trial,removed,cost};
  }
  return best;
}

const directions=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
function* paths(a,b,count){
  for(let i=0;i<8;i++)for(const turn of [-1,1]){
    const d=directions[i],e=directions[(i+turn+8)%8];
    if(count===2){
      const t=cross(minus(b,a),e)/cross(d,e),u=cross(d,minus(b,a))/cross(d,e);
      if(t>=1&&u>=1)yield [a,move(a,d,t),b];
      continue;
    }
    for(const next of [-1,1]){
      const f=directions[(i+turn+next+8)%8];
      const span=minus(b,a);
      const max=Math.min(160,Math.max(...span.map(Math.abs)));
      for(let t=1;t<=max;t+=2){
        const p=move(a,d,t),remaining=minus(b,p);
        const u=cross(remaining,f)/cross(e,f),v=cross(e,remaining)/cross(e,f);
        if(u>=1&&v>=1)yield [a,p,move(p,e,u),b];
      }
    }
  }
}
function reroute(tracks,fixed,blocked,limit,board,apply){
  const used=new Set(blocked);
  const frozen=l=>used.has(l.id)||l.p.locked||l.p.groupId;
  for(const first of tracks){
    if(frozen(first))continue;
    for(const start of [first.a,first.b]){
      if(frozen(first))break;
      const old=[first],points=[start,other(first,start)];
      let best;
      while(old.length<3){
        const tip=points.at(-1),last=old.at(-1);
        const pin={a:tip,b:tip,width:0};
        if(fixed.some(o=>o.net===first.net&&obstacleGap(pin,o)<=0))break;
        const links=tracks.filter(l=>l!==last&&l.layer===first.layer&&touches(l,tip));
        const l=links[0];
        if(links.length!==1||old.includes(l)||frozen(l)||l.net!==first.net||l.width!==first.width||
          !(same(l.a,tip)||same(l.b,tip)))break;
        old.push(l);
        const end=other(l,tip);
        points.push(end);
        const rest=tracks.filter(t=>!old.includes(t));
        const near=rest.filter(t=>t.layer===first.layer&&t.net===first.net);
        if(old.some(t=>near.some(q=>[q.a,q.b].some(p=>!same(p,start)&&!same(p,end)&&touches(t,p)))))break;
        const obstacles=[...fixed,...rest];
        const baseline=losses(old,obstacles,limit);
        if(!baseline.size)continue;
        const anchors=[start,end].map(p=>near.filter(q=>same(q.a,p)||same(q.b,p)).map(q=>minus(other(q,p),p)));
        const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
        for(const path of paths(start,end,old.length)){
          const delta=Math.max(...path.map((p,i)=>len(minus(p,points[i]))));
          if(delta<0.01||delta>45)continue;
          if(path.some(([x,y])=>Math.min(x-board.x1,board.x2-x,y-board.y1,board.y2-y)<12+first.width/2))continue;
          if(anchors[0].some(v=>dot(v,minus(path[1],start))>1e-5)||
             anchors[1].some(v=>dot(v,minus(path.at(-2),end))>1e-5))continue;
          const trial=old.map((t,i)=>({...t,...(same(t.a,points[i])?
            {a:path[i],b:path[i+1]}:{b:path[i],a:path[i+1]})}));
          const extra=trial.reduce((n,t,i)=>n+size(t)-size(old[i]),0);
          if(extra>15)continue;
          const gaps=losses(trial,obstacles,limit);
          const removed=baseline.size-gaps.size;
          if(removed<=0||[...gaps].some(([id,g])=>!baseline.has(id)||g<baseline.get(id)-1e-5))continue;
          const cost=delta+extra;
          if(!best||removed>best.removed||removed===best.removed&&cost<best.cost)
            best={old:[...old],trial,removed,delta,cost};
        }
      }
      if(best){
        apply(best);
        best.old.forEach(l=>used.add(l.id));
      }
    }
  }
}

// A fixed pad centre already inside the clearance envelope cannot be fixed by moving bends alone.
export function endpointConflicts(geometry,native,limit=10){
  const anchors=native.placement.flatMap(c=>c.pads.map(p=>({...p,ref:c.ref})));
  const fixed=clearanceObstacles(geometry).slice(0,geometry.pads.length);
  const findings=[];
  for(const t of geometry.tracks){
    const line={a:[t.x1,t.y1],b:[t.x2,t.y2],width:t.width};
    for(const [index,pad] of fixed.entries()){
      if(pad.net===t.net||pad.layer!==12&&pad.layer!==t.layer||obstacleGap(line,pad)>=limit-0.001)continue;
      const matches=[];
      for(const p of [line.a,line.b]){
        const gap=obstacleGap({a:p,b:p,width:t.width},pad);
        if(gap>=limit-0.001)continue;
        const anchor=anchors.find(q=>q.net===t.net&&len(minus(p,q.at))<=0.1);
        if(anchor)matches.push({ref:anchor.ref+"."+anchor.num,at:p,gapMil:gap});
      }
      const target=geometry.pads[index];
      findings.push({net:t.net,pad:target.ref+"."+target.num,layer:t.layer,matches});
    }
  }
  return {pairs:findings.length,anchored:findings.filter(f=>f.matches.length)};
}
