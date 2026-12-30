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
