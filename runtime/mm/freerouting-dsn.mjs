import {boardRules} from "./c3-rules.mjs";

// DSN uses micrometres. SES emits integer coordinates multiplied by resolution.
// C3 placedInput already supplies axis-aligned physical pad envelopes.
const scale=1000;
const unit=x=>Math.round(x*scale*1000)/1000;
const mil=x=>unit(x*0.0254);
const layers=["F.Cu","B.Cu"];
const via="Via_609.6_304.8_um";
const q=s=>{
  if(!/^[A-Za-z0-9_+.]+$/.test(s))throw Error("Unsupported C3 identifier "+s);
  return '"'+s+'"';
};

export function freeroutingDsn(input){
  const {pads,bounds_mm:bounds,keepouts_mm:zones,lines,vias}=input;
  if(lines?.length||vias?.length||!pads?.length)throw Error("Expected a blank placed board");
  if(!zones?.length)throw Error("Missing C3 antenna keepout");
  const box=b=>{
    if(b?.length!==4||!b.every(Number.isFinite)||b[0]>=b[2]||b[1]>=b[3])throw Error("Invalid routing boundary");
    return b.map(unit);
  };
  const [l,b,r,t]=box(bounds);
  const gap=Math.max(boardRules.clearanceMil,boardRules.trackGapMil);
  const edge=mil(boardRules.edgeMil-gap);
  const keepouts=[];
  function restrict(name,coords){
    for(const [i,layer] of layers.entries())
      keepouts.push('    (keepout '+name+'_'+i+' (rect '+layer+' '+coords.join(" ")+'))');
  }
  zones.forEach((z,i)=>restrict("Antenna"+i,box(z)));
  // Clearance against the guard strips supplies the remaining distance to the edge.
  if(edge>0){
    restrict("North",[l,t-edge,r,t]);
    restrict("South",[l,b,r,b+edge]);
    restrict("West",[l,b,l+edge,t]);
    restrict("East",[r-edge,b,r,t]);
  }
  const signals=new Map(),images=new Map(),stacks=new Map(),mapping=[],seen=new Set();
  for(const p of pads){
    const {id,designator:ref,pad_num:num,net,layer_id:layer,width_mm:w,height_mm:h,x_mm:x,y_mm:y}=p;
    if(!id||seen.has(id)||!ref||num==null||typeof net!=="string")throw Error("Invalid or duplicate physical pad "+id);
    seen.add(id);
    if(p.pad_shape!=="RECT"||p.angle_deg!==0||![1,2,12].includes(layer)||
      p.pad_type!==(layer===12?"TH":"SMD")||![x,y,w,h].every(Number.isFinite)||w<=0||h<=0)
      throw Error("Unsupported pad geometry "+id);
    const px=unit(x),py=unit(y);
    const dx=Math.ceil(w*scale*500-1e-8)/1000,dy=Math.ceil(h*scale*500-1e-8)/1000;
    const stack="P"+layer+"_"+Math.round(dx*1000)+"_"+Math.round(dy*1000);
    if(!stacks.has(stack)){
      const faces=layer===12?layers:[layers[layer-1]];
      stacks.set(stack,'    (padstack '+stack+' '+faces.map(f=>'(shape (rect '+f+' '+[-dx,-dy,dx,dy].join(" ")+'))').join(" ")+' (attach off))');
    }
    if(!images.has(ref))images.set(ref,{x:px,y:py,pins:[]});
    const image=images.get(ref),pin="P"+(image.pins.length+1);
    image.pins.push('      (pin '+stack+' '+pin+' '+unit((px-image.x)/scale)+' '+unit((py-image.y)/scale)+')');
    const token=ref+"-"+pin;
    mapping.push({id,ref,num,pin:token,net,layer});
    if(net){
      if(!signals.has(net))signals.set(net,[]);
      signals.get(net).push(token);
    }
  }
  const placement=[],library=[],network=[],classes=new Map();
  for(const [ref,image] of images){
    placement.push('    (component '+q("I_"+ref)+' (place '+q(ref)+' '+image.x+' '+image.y+' front 0 (lock_type position)))');
    library.push('    (image '+q("I_"+ref)+'\n'+image.pins.join("\n")+')');
  }
  for(const [net,pins] of signals){
    network.push('    (net '+q(net)+' (pins '+pins.join(" ")+'))');
    const width=Math.max(boardRules.minTrackMil,["3V3","GND"].includes(net)?20:10);
    if(!classes.has(width))classes.set(width,[]);
    classes.get(width).push(q(net));
  }
  for(const [width,nets] of classes)
    network.push('    (class W'+width+' '+nets.join(" ")+' (circuit (use_via '+via+')) (rule (width '+mil(width)+') (clearance '+mil(gap)+')))');
  const dsn=['(pcb C3Climate','  (parser (string_quote ") (space_in_quoted_tokens on))',
    '  (resolution um 1000)','  (unit um)','  (structure',
    ...layers.map((name,i)=>'    (layer '+name+' (type signal) (property (index '+i+')))'),
    '    (boundary (path pcb 0 '+[l,b,r,b,r,t,l,t,l,b].join(" ")+'))',
    ...keepouts,'    (via '+via+')','    (rule (width '+mil(Math.max(10,boardRules.minTrackMil))+') (clearance '+mil(gap)+'))',
    '  )','  (placement',...placement,'  )','  (library',...library,...stacks.values(),
    '    (padstack '+via+' '+layers.map(f=>'(shape (circle '+f+' '+mil(24)+'))').join(" ")+' (attach off))',
    '  )','  (network',...network,'  )','  (wiring)',')',''].join("\n");
  return {dsn,manifest:{engine:"Freerouting",format:"Specctra DSN",unitsPerMm:scale,sesUnitsPerMm:scale*1000,
    components:images.size,nets:signals.size,bounds,keepouts:zones,pads:mapping,
    rules:{...boardRules,appliedClearanceMil:gap,via:{name:via,diameterMil:24,drillMil:12}},
    productionEligible:false}};
}
