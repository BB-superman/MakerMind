// Translation-only search in mil. Board coordinates come from official --geometry.
function extent(f, [x,y,rotation=0]){
  const b=f.bbox;
  const r=Math.max(Math.abs(b.x1),Math.abs(b.x2));
  const h=Math.max(Math.abs(b.y1),Math.abs(b.y2));
  const [w,d]=rotation%180?[h,r]:[r,h];
  const bounds=[-w,-d,w,d];
  for(const p of f.pads){
    const u=p.boardAt[0]-x,v=p.boardAt[1]-y;
    const radius=Math.max(p.width,p.height)/2;
    bounds[0]=Math.min(bounds[0],u-radius);
    bounds[1]=Math.min(bounds[1],v-radius);
    bounds[2]=Math.max(bounds[2],u+radius);
    bounds[3]=Math.max(bounds[3],v+radius);
  }
  return bounds;
}

function cost(footprints,origin,place){
  const nets=new Map();
  for(const f of footprints){
    const [x,y]=place[f.ref], [a,b]=origin[f.ref];
    for(const p of f.pads){
      if(!p.net)continue;
      if(!nets.has(p.net))nets.set(p.net,[]);
      nets.get(p.net).push([p.boardAt[0]+x-a,p.boardAt[1]+y-b]);
    }
  }
  let hpwl=0,nearest=0,elbows=0;
  for(const pts of nets.values()){
    if(pts.length<2)continue;
    for(const axis of [0,1]){
      const coords=pts.map(p=>p[axis]);
      hpwl+=Math.max(...coords)-Math.min(...coords);
    }
    for(const a of pts){
      let best=Infinity;
      let turn=0;
      for(const b of pts)if(a!==b){
        const dx=Math.abs(a[0]-b[0]),dy=Math.abs(a[1]-b[1]);
        const distance=Math.hypot(dx,dy);
        const penalty=Math.min(dx,dy,Math.abs(dx-dy))<0.001?0:1;
        if(distance+penalty*100<best+turn*100){best=distance;turn=penalty}
      }
      elbows+=turn;
      nearest+=best;
    }
  }
  return {hpwl,nearest,elbows,total:hpwl+nearest/2+elbows*120};
}

export function optimizePlacement(design,geometry,{movable,locked=[],gap=60,edge=50,step=50}){
  const {width,height}=design.board;
  const origin=design.pcb.place,place=structuredClone(origin);
  const {footprints}=geometry;
  const boxes=new Map(footprints.map(f=>[f.ref,extent(f,origin[f.ref])]));
  const before=cost(footprints,origin,place);
  let best=before,evaluated=0;
  const refs=movable.filter(ref=>boxes.has(ref)&&!locked.includes(ref));
  for(let pass=0;pass<3;pass++){
    const start=best;
    for(const ref of refs){
      const [l,t,r,b]=boxes.get(ref);
      let selected=place[ref];
      const fixed=[];
      for(const [id,[x1,y1,x2,y2]] of boxes){
        if(id===ref)continue;
        const [x,y]=place[id];
        fixed.push([x+x1-gap,y+y1-gap,x+x2+gap,y+y2+gap]);
      }
      const xs=new Set([selected[0]]),ys=new Set([selected[1]]);
      for(let x=Math.ceil((edge-l)/step)*step;x+r<=width-edge;x+=step)xs.add(x);
      for(let y=Math.ceil((edge-t)/step)*step;y+b<=height-edge;y+=step)ys.add(y);
      const part=footprints.find(f=>f.ref===ref);
      for(const p of part.pads)for(const other of footprints){
        if(other.ref===ref)continue;
        for(const q of other.pads)if(q.net && q.net===p.net){
          const align=i=>+(q.boardAt[i]+place[other.ref][i]-origin[other.ref][i]-p.boardAt[i]+origin[ref][i]).toFixed(4);
          xs.add(align(0));ys.add(align(1));
        }
      }
      for(const x of xs){
        for(const y of ys){
          if(x+l<edge||x+r>width-edge||y+t<edge||y+b>height-edge)continue;
          if(fixed.some(([a,c,d,e])=>x+r>a&&x+l<d&&y+b>c&&y+t<e))continue;
          place[ref]=[x,y,origin[ref][2]??0];
          const score=cost(footprints,origin,place);
          evaluated++;
          if(score.total<best.total-1e-6){
            best=score;
            selected=place[ref];
          }
        }
      }
      place[ref]=selected;
    }
    if(start===best)break;
  }
  return {before,after:best,place,evaluated,moved:refs.filter(ref=>place[ref].some((v,i)=>v!==(origin[ref][i]??0)))};
}

export function localCandidate(design,geometry,locked=[]){
  const movable=geometry.footprints.map(f=>f.ref).filter(ref=>/^[RC][0-9]+$/.test(ref));
  const candidates=[];
  for(const ref of movable){
    const result=optimizePlacement(design,geometry,{movable:[ref],locked,gap:80});
    if(!result.moved.length)continue;
    const [x,y]=design.pcb.place[ref];
    result.displacement=Math.hypot(result.place[ref][0]-x,result.place[ref][1]-y);
    candidates.push(result);
  }
  return candidates.sort((a,b)=>a.displacement-b.displacement||a.after.total-b.after.total)[0];
}

export function improves(a,b){
  if(!a||!b||b.status!=="scored"||a.status!=="scored"||
     b.copper?.status!=="checked"||a.copper?.status!=="checked")return false;
  if(b.quality?.blockers.length||a.quality&&!b.quality)return false;
  return b.cost<a.cost && b.vias<=a.vias &&
    ["total_length_mm","bends_acute_foldback_count","component_passthrough_count","via_in_pad_count"]
      .every(key=>b.metrics[key]<=a.metrics[key]);
}
