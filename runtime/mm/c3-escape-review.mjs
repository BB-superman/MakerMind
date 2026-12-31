// Local footprint coordinates in mil. Same-footprint spacing survives rigid placement.
export function escapeReview({footprints},{gap=10,signal=10,power=20}={}){
  const conflicts=[];
  for(const {ref,pads} of footprints){
    const rects=pads.filter(p=>p.shape==="RECT"&&!p.hole&&!(p.angle%90)).map(p=>({
      ...p,size:p.angle%180?[p.height,p.width]:[p.width,p.height]
    }));
    for(const p of rects){
      if(!p.net||p.net==="NC")continue;
      const width=["GND","3V3"].includes(p.net)?power:signal;
      for(const axis of [0,1]){
        const other=1-axis;
        const sides=[null,null];
        for(const q of rects){
          if(q.layer!==p.layer||q.net===p.net)continue;
          // Require both opposing rectangles to cover the full longitudinal span.
          if(Math.abs(q.at[other]-p.at[other])+p.size[other]/2>q.size[other]/2+1e-8)continue;
          const delta=q.at[axis]-p.at[axis],side=Number(delta>0);
          const distance=Math.abs(delta)-q.size[axis]/2;
          if(distance<p.size[axis]/2||distance>=(sides[side]?.distance??Infinity))continue;
          sides[side]={num:q.num,distance};
        }
        if(!sides.every(Boolean))continue;
        const half=(sides[0].distance+sides[1].distance)/2;
        const radius=width/2;
        if(half>=gap+radius)continue;
        // Even at the best lateral position, a round cap must extend beyond
        // the pad end by at least this much to clear both neighbour corners.
        const offset=Math.sqrt((gap+radius)**2-half**2);
        conflicts.push({ref,pin:p.num,net:p.net,layer:p.layer,axis:"xy"[axis],
          neighbours:sides.map(s=>s.num),widthMil:width,channelMil:+(2*half).toFixed(4),
          minimumEndOffsetMil:+offset.toFixed(4),status:offset>=radius?"no-round-contact":"check-end-entry"});
      }
    }
  }
  return {scope:"opposing rectangular SMD pads within each footprint",gapMil:gap,conflicts};
}

// Native pcbGeometry already accounts for both footprint and pad rotation.
export function nativePadReview(design,pads,gapMil=10){
  const findings=[];
  for(const [i,p] of pads.entries())for(const q of pads.slice(i+1)){
    if(q.ref!==p.ref||p.net&&p.net===q.net)continue;
    if(p.layer!==q.layer&&![p,q].some(x=>x.hole||x.layer===12))continue;
    const dx=Math.max(0,Math.abs(p.x-q.x)-(p.w+q.w)/2);
    const dy=Math.max(0,Math.abs(p.y-q.y)-(p.h+q.h)/2);
    const gap=Math.hypot(dx,dy);
    if(gap>=gapMil-1e-8)continue;
    const part=design.parts.find(x=>x.id===p.ref);
    findings.push({ref:p.ref,model:part?.ic,lcsc:part?.lcsc,pins:[p.num,q.num],
      nets:[p.net,q.net],envelopeGapMil:+gap.toFixed(5)});
  }
  return {source:"嘉立创 EDA V4 PCB1.epcb2",scope:"same-footprint pad envelopes",gapMil,findings};
}

export function padSummary(review,failedNets){
  if(!review?.findings?.length)return "";
  const groups=new Map();
  for(const f of review.findings){
    const row=groups.get(f.ref)??{...f,count:0,related:false};
    row.count++;
    const related=f.nets.some(net=>net&&failedNets?.includes(net));
    if((related&&!row.related)||(related===row.related&&f.envelopeGapMil<row.envelopeGapMil))
      Object.assign(row,f,{related});
    groups.set(f.ref,row);
  }
  const parts=[...groups.values()].sort((a,b)=>Number(b.related)-Number(a.related)||b.count-a.count);
  return "封装内焊盘包络间距低于 "+review.gapMil+" mil，仅记录封装几何，不计作原生 DRC 错误，共 "+review.findings.length+" 对。"+
    parts.map(p=>[p.ref,p.lcsc||p.model,p.count+" 对",p.pins.join("/")+" 为 "+p.envelopeGapMil+" mil"].filter(Boolean).join(" ")).join("。")+"。";
}
