// Independent implementation. Inputs are native V4 geometry in mil.
const mm=0.0254;
const round=n=>Math.round(n*1e5)/1e5;
import {reviewPaths} from './path-review.mjs'
export function boardQuality(board,{plane=false,groups=[],place={},arrays=[],minWidthMil={},pathRules={}}={}){
  const nodes=new Map(),runs=new Map(),issues=[],metrics={};
  const count=id=>metrics[id]??=0;
  const flag=(id,data)=>{metrics[id]=count(id)+1;issues.push({id,...data})};
  for(const id of ["narrow","zero","offAngle","longDiagonal","right","acute","fragment","groundTrace","misaligned","returnVia","pathBends","viaInPadEnvelope"])count(id);
  count("pitch");
  const narrowest=new Map(),unverified=[];
  const adjacency=new Map(),turns=new Map();
  for(const [i,t] of board.tracks.entries()){
    const {net,layer,x1,y1,x2,y2}=t;
    const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy)*mm;
    const ref={net,layer,index:i};
    if(!length){flag("zero",ref);continue}
    if(Number.isFinite(t.width)&&t.width>0&&t.width<(narrowest.get(net)?.width??Infinity))
      narrowest.set(net,{...ref,width:t.width});
    if(plane&&net==="GND")flag("groundTrace",ref);
    if(length<0.5)metrics.fragment++;
    const angle=Math.atan2(dy,dx)*180/Math.PI;
    const octant=Math.round(angle/45);
    if(Math.abs(angle-octant*45)>1)flag("offAngle",{...ref,angle});
    else if(octant%2){
      const slope=Math.sign(dx*dy);
      const key=JSON.stringify([net,layer,slope,Math.round((y1-slope*x1)*1000)]);
      if(!runs.has(key))runs.set(key,[]);
      runs.get(key).push({lo:Math.min(x1,x2),hi:Math.max(x1,x2),ref,length});
    }
    for(const [x,y,a,b] of [[x1,y1,dx,dy],[x2,y2,-dx,-dy]]){
      const key=JSON.stringify([net,layer,round(x),round(y)]);
      if(!nodes.has(key))nodes.set(key,[]);
      nodes.get(key).push({a,b,ref});
    }
  }
  for(const list of runs.values()){
    let current;
    const finish=()=>{if(current?.length>3+1e-7)flag("longDiagonal",{...current.ref,mm:round(current.length)})};
    for(const item of list.sort((a,b)=>a.lo-b.lo)){
      if(!current||item.lo>current.hi+1e-5){finish();current={...item}}
      else if(item.hi>current.hi){
        current.length+=item.length*(item.hi-current.hi)/(item.hi-item.lo);
        current.hi=item.hi;
      }
    }
    finish();
  }
  for(const edges of nodes.values()){
    if(edges.length!==2)continue;
    const [u,v]=edges;
    const cos=(u.a*v.a+u.b*v.b)/(Math.hypot(u.a,u.b)*Math.hypot(v.a,v.b));
    for(const [a,b] of [[u,v],[v,u]]){
      if(!adjacency.has(a.ref.index))adjacency.set(a.ref.index,[]);
      adjacency.get(a.ref.index).push(b.ref.index);
      if(cos>-Math.cos(Math.PI/180))turns.set(a.ref.index,(turns.get(a.ref.index)||0)+1);
    }
    if(cos>0.01746)flag("acute",{...u.ref,next:v.ref.index});
    else if(Math.abs(cos)<=0.01746)flag("right",{...u.ref,next:v.ref.index});
  }
  // Maximal degree-two chains only. Branches and layer changes end the chain.
  const visited=new Set();
  for(const start of adjacency.keys()){
    if(visited.has(start))continue;
    let bends=0;
    const stack=[start],segments=[];
    while(stack.length){
      const i=stack.pop();
      if(visited.has(i))continue;
      visited.add(i);
      segments.push(i);
      bends+=turns.get(i)||0;
      stack.push(...adjacency.get(i));
    }
    if(bends>8)flag("pathBends",{net:board.tracks[start].net,bends:bends/2,segments});
  }
  const grounds=(board.vias??[]).filter(v=>v.net==="GND");
  for(const [i,v] of (board.vias??[]).entries()){
    if(v.net!=="GND"){
      const gap=grounds.reduce((n,g)=>Math.min(n,Math.hypot(g.x-v.x,g.y-v.y)*mm),Infinity);
      if(gap>1)flag("returnVia",{index:i,net:v.net,nearestMm:Number.isFinite(gap)?round(gap):null});
    }
    for(const p of board.pads??[]){
      if(!p.hole&&p.layer!==12&&Math.abs(v.x-p.x)<=p.w/2&&Math.abs(v.y-p.y)<=p.h/2)
        flag("viaInPadEnvelope",{index:i,net:v.net,pad:p.ref+"."+p.num});
    }
  }
  for(const [net,limit] of Object.entries(minWidthMil)){
    const hit=narrowest.get(net);
    if(!hit)unverified.push({net,check:"width"});
    else if(hit.width<limit)flag("narrow",{...hit,limit});
  }
  let evaluatedGroups=0;
  const valid=p=>p&&[0,1,2].every(k=>Number.isFinite(p[k]));
  for(const group of arrays){
    const poses=group.map(id=>place[id]);
    if(group.length<3||!poses.every(valid)){unverified.push({group,check:"pitch"});continue}
    const span=k=>Math.max(...poses.map(p=>p[k]))-Math.min(...poses.map(p=>p[k]));
    const axis=span(0)>span(1)?0:1;
    const x=poses.map(p=>p[axis]).sort((a,b)=>a-b);
    const gaps=x.slice(1).map((v,i)=>v-x[i]);
    if(span(1-axis)>1||Math.min(...gaps)<=0||Math.max(...gaps)-Math.min(...gaps)>1)
      flag("pitch",{group,gaps});
  }
  for(const group of groups){
    const poses=group.map(id=>place[id]);
    if(!poses.every(valid)){unverified.push({group,check:"alignment"});continue}
    evaluatedGroups++;
    if(![0,1].some(k=>poses.every(p=>Math.abs(p[k]-poses[0][k])<=1))||
       poses.some(p=>(p[2]-poses[0][2])%180))flag("misaligned",{group});
  }
  const o=board.outline;
  const areaMm2=o?round((o.x2-o.x1)*(o.y2-o.y1)*mm*mm):null;
  const blockers=["narrow","zero","offAngle","longDiagonal","right","acute","groundTrace"].filter(k=>metrics[k]);
  const pathReview=reviewPaths({...board,vias:board.vias??[]},pathRules);
  if (!board.vias) pathReview.viaCounts=null;
  return {version:"0.15.0",pathReview,metrics,blockers,issues,unverified,narrowest:Object.fromEntries(narrowest),evaluatedGroups,areaMm2,
    reviewCount:unverified.length+metrics.pitch+pathReview.findings.length+metrics.misaligned+metrics.returnVia+metrics.pathBends+metrics.viaInPadEnvelope,productionEligible:false};
}
