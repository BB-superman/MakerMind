import { packages } from './skill-catalog.mjs'
import {join} from "node:path";
import {writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {recipePcbInput} from "./recipe-pcb-loop.mjs";
import {routeOffline} from "./route-offline.mjs";
import {skillsDirectory} from "./skills.mjs";

const {world} = createRequire(import.meta.url)(join(skillsDirectory(),packages.project,"scripts","lib","pcb-model.js"));

function bounds(fp,pose) {
  const b = fp.bbox;
  const a = world([b.x1,b.y1],pose);
  const c = world([b.x2,b.y2],pose);
  return {left:Math.min(a.x,c.x),right:Math.max(a.x,c.x),bottom:Math.min(a.y,c.y),top:Math.max(a.y,c.y)};
}

export function fitBoard(design,geometry,layout) {
  const {width,height,place:anchors} = layout;
  if (![width,height].every(n=>Number.isFinite(n)&&n>=100&&n<=6000)) throw Error("板框尺寸无效");
  const placed = [], place = {}, terminals = [];
  const assigned = new Set(design.parts.filter(p=>p.ic).map(p=>p.id));
  if (Object.keys(anchors).length!==assigned.size) throw Error("主要器件的布局数量不符");
  const groups = new Map(design.blocks.flatMap(b=>b.parts.map(id=>[id,b.title])));
  const legal = b => b.left>=12 && b.right<=width-12 && b.bottom>=12 && b.top<=height-12 &&
    placed.every(p=>b.left>=p.right+20 || b.right<=p.left-20 || b.top<=p.bottom-20 || b.bottom>=p.top+20);
  const add = (fp,pose) => {
    placed.push(bounds(fp,pose));
    place[fp.ref]=pose;
    for(const pad of fp.pads) {
      const {x,y}=world(pad.at,pose);
      pad.boardAt=[x,y];
      terminals.push({x,y,net:pad.net,group:groups.get(fp.ref)});
    }
  };
  const passives=[];
  for (const fp of geometry.footprints) {
    if (!assigned.has(fp.ref)) { passives.push(fp); continue; }
    const pose=anchors[fp.ref];
    if (!Array.isArray(pose)||pose.length!==3||!pose.every(Number.isFinite)||![0,90,180,270].includes(pose[2]))
      throw Error("缺少有效位姿 "+fp.ref);
    const b=bounds(fp,pose);
    if (b.left<0 || b.bottom < -50 || b.top>height+50 || b.right>width ||
        placed.some(p=>b.left<p.right+8 && b.right>p.left-8 && b.top>p.bottom-8 && b.bottom<p.top-8))
      throw Error("主要器件边界冲突 "+fp.ref);
    add(fp,pose);
  }
  for (const fp of passives) {
    const group=groups.get(fp.ref);
    const targets=fp.pads.map(p=>{
      const peers=terminals.filter(q=>q.net===p.net);
      const local=peers.filter(q=>q.group===group);
      return local.length?local:peers;
    });
    let score=Infinity,best;
    for (const angle of [0,90,180,270]) {
      const pads=fp.pads.map(p=>world(p.at,[0,0,angle]));
      for(let x=30;x<width;x+=10) for(let y=30;y<height;y+=10) {
        const pose=[x,y,angle];
        if(!legal(bounds(fp,pose)))continue;
        let cost=0;
        for(const [i,pad] of pads.entries()) {
          let distance=width+height;
          for(const q of targets[i])distance=Math.min(distance,Math.hypot(q.x-x-pad.x,q.y-y-pad.y));
          cost+=distance*(design.powers[fp.pads[i].net]?1:3);
        }
        if(cost<score){score=cost;best=pose;}
      }
    }
    if(!best)throw Error("无空余位置 "+fp.ref);
    add(fp,best);
  }
  design.board={width,height,layers:2};
  design.pcb={mode:"placed-only",place,rules:{clearance:6,trackWidth:6}};
}

export function planBlankPcb(design,geometry,layout,work,signal) {
  fitBoard(design,geometry,layout);
  const save=(file,data)=>writeFileSync(join(work,file+".json"),JSON.stringify(data,null,2));
  save("placement",design);
  const conservative=structuredClone(geometry);
  const approximated=[];
  for(const f of conservative.footprints)for(const p of f.pads){
    if(["OVAL","POLYGON","OBLONG"].includes(p.shape)){
      approximated.push(f.ref+"."+p.num);
      p.shape="RECT";
    }
  }
  // The geometry reader counts library references, while the writer resolves ICs by MPN.
  const parts = design.parts.map(part => part.ic && part.lcsc
    ? {...part, libraryRef: part.lcsc}
    : part);
  const {board,rules,pending}=recipePcbInput({...design,parts},conservative);
  for(const net of rules.groundNets){
    const input=board.pads.find(p=>p.net===net && board.pads.some(q=>
      q.ref===p.ref && /^(VBUS|VIN|5V)$/.test(q.net)) && /^(J|CN|USB)/.test(p.ref));
    if(input) rules.planes[net].anchor=input.id;
  }
  rules.gridMm=.2;
  rules.maxExpanded=6000;
  const result=routeOffline(board,rules,{signal,ripLimit:1});
  save("diagnostic",{approximated,pending,issues:result.issues,failures:result.failures,productionEligible:false});
  const mil=x=>Number((x/.0254).toFixed(6));
  design.pcb.mode="routed";
  design.pcb.tracks=result.board.tracks.map(t=>({net:t.net,layer:t.layer,width:mil(t.width),
    points:[[mil(t.x1),mil(t.y1)],[mil(t.x2),mil(t.y2)]]}));
  design.pcb.vias=result.board.vias.map(v=>({net:v.net,diameter:mil(v.diameter),drill:mil(v.drill),at:[mil(v.x),mil(v.y)]}));
  save("routed",design);
  return result;
}
