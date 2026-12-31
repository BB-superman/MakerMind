import {placementPressure} from "./placement-pressure.mjs";

function* candidates(board,rules,pressure){
  const locked=new Set((rules.locks??[]).map(p=>p.ref));
  const parts=new Map(board.parts.filter(p=>!p.locked&&!locked.has(p.ref)).map(p=>[p.ref,p]));
  const pitch=rules.minWidth+rules.minClearance;
  const seen=new Set();
  function* poses(ref,dx,dy,distance=pitch){
    const part=parts.get(ref);
    if(!part)return;
    const {x,y,angle=0}=part;
    const scale=distance/(Math.hypot(dx,dy)||1);
    const u=dx*scale,v=dy*scale;
    for(const [a,b,r] of [[u,v,0],[0,0,90],[-u,-v,0],[0,0,270],[2*u,2*v,0],[0,0,180],[-v,u,0],[v,-u,0]]){
      if(!a&&!b&&!r)continue;
      const pose=[ref,x+a,y+b,(angle+r+360)%360],key=JSON.stringify(pose);
      if(!seen.has(key)){seen.add(key);yield pose}
    }
  }
  for(const c of pressure.conflicts){
    if(!c.at)continue;
    const [x,y]=c.at;
    if(c.code==="ESCAPE"||c.code==="COINCIDENT"){
      for(const ref of [...c.refs.slice(1),c.refs[0]]){
        const p=parts.get(ref);
        if(p)yield* poses(ref,p.x===x&&p.y===y?1:p.x-x,p.y-y);
      }
      continue;
    }
    const path=pressure.channels.find(q=>q.net===c.net&&q.layer===c.layer&&
      q.refs[0]===c.refs[0]&&(q.refs[1]===c.refs[1]||q.refs[0]===q.refs[1])&&
      (c.code!=="CHANNEL"||(q.bottleneck?.at[0]===x&&q.bottleneck.at[1]===y)));
    if(!path)continue;
    const [dx,dy]=path.dir;
    const blockers=c.code==="CHANNEL"?path.bottleneck?.sides??[]:
      c.code==="BODY"?c.refs.slice(2):[];
    for(const ref of [...blockers,...path.refs]){
      const p=parts.get(ref);
      if(!p)continue;
      const side=Math.sign((p.y-y)*dx-(p.x-x)*dy)||1;
      yield* poses(ref,-dy*side,dx*side,Math.max(pitch,c.required-c.actual));
    }
  }
  // Pull long connections together using pad positions, including offset pins.
  for(const e of [...pressure.channels].sort((a,b)=>b.lengthMm-a.lengthMm)){
    const [dx,dy]=e.dir,step=Math.min(pitch,e.lengthMm/2);
    yield* poses(e.refs[0],dx,dy,step);
    yield* poses(e.refs[1],-dx,-dy,step);
  }
}

// The caller owns legal moves, including transformed pads and connector access.
export function refinePlacement(board,rules,{move,score=(_,p)=>p.cost,limit=32,signal,anneal=false}){
  signal?.throwIfAborted();
  let pressure=placementPressure(board,rules),cost=score(board,pressure);
  let attempts=0,improvements=0;
  let best={board,pressure,cost,improvements},seed=rules.placementSeed??17;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const initialTemperature=Math.max(.1,Math.abs(cost)*.01);
  while(attempts<limit){
    let improved=false;
    let poses=candidates(board,rules,pressure);
    if(anneal){
      poses=[...poses];
      for(let i=poses.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1));
        [poses[i],poses[j]]=[poses[j],poses[i]];
      }
    }
    for(const pose of poses){
      signal?.throwIfAborted();
      if(attempts>=limit)break;
      attempts++;
      const next=move(board,...pose);
      signal?.throwIfAborted();
      if(!next)continue;
      const estimate=placementPressure(next,rules),value=score(next,estimate);
      const temperature=initialTemperature*(1-attempts/(limit+1));
      if(Number.isFinite(value)&&(value<cost||anneal&&random()<Math.exp((cost-value)/temperature))){
        board=next;
        pressure=estimate;
        cost=value;
        if(value<best.cost)best={board,pressure,cost,improvements:++improvements};
        improved=true;
        break; // Recompute priorities after every accepted pose.
      }
    }
    if(!improved)break;
  }
  signal?.throwIfAborted();
  return {...best,attempts};
}
