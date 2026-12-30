function indexPins(component){
  const pins=new Map();
  for(const pin of Object.values(component.pinInfoMap??{})){
    const key=String(pin.number);
    if(pins.has(key))throw Error("Duplicate pin "+component.props.Designator+"."+key);
    pins.set(key,pin.net??"");
  }
  return pins;
}

export function compareNative(sch,pcb,check){
  const parts=[],pins=[],metadata=[];
  let matchedPins=0;
  const ids=new Set([...Object.keys(sch.components),...Object.keys(pcb.components)]);
  for(const id of ids){
    const a=sch.components[id],b=pcb.components[id];
    const ref=(a??b).props.Designator;
    if(!a||!b){
      parts.push({id,ref,missing:a?"pcb":"schematic"});
      continue;
    }
    for(const key of ["Designator","Unique ID","Footprint","FootprintName","Device","Channel ID","Name","DeviceName","PCB Layer"]){
      const from=a.props[key]??"",to=b.props[key]??"";
      if(from!==to)metadata.push({id,ref,key,from,to});
    }
    const left=indexPins(a),right=indexPins(b);
    for(const number of new Set([...left.keys(),...right.keys()])){
      if(left.get(number)===right.get(number))matchedPins++;
      else pins.push({id,ref,number,from:left.get(number)??null,to:right.get(number)??null});
    }
  }
  return {components:ids.size,matchedPins,parts,pins,metadata,
    nativeState:check.state,violations:check.violations,productionEligible:false};
}

// Only for freshly generated carrier copies with one embedded device per component.
export function alignCarrierIds(text,sch,pcb,check){
  const diff=compareNative(sch,pcb,check);
  if(!diff.matchedPins||diff.parts.length||diff.pins.length||
    diff.metadata.some(x=>["Designator","Unique ID","Footprint","FootprintName"].includes(x.key)))
    throw Error("Component, footprint or pin mismatch");
  const devices=new Map(),targets=new Set(),parents=new Map();
  for(const [id,{props}] of Object.entries(sch.components)){
    const old=pcb.components[id].props.Device;
    if(!old||!props.Device||!props["Channel ID"]||devices.has(old)||targets.has(props.Device))
      throw Error("Missing or ambiguous device association");
    devices.set(old,props.Device);
    targets.add(props.Device);
  }
  const heads=new Set(),attrs=new Set();
  const updated=text.split(/(\r?\n)/).map(line=>{
    if(!line.includes("||"))return line;
    const at=line.indexOf("||"),header=JSON.parse(line.slice(0,at));
    if(!["DOCHEAD","COMPONENT","ATTR"].includes(header.type))return line;
    const tail=line.endsWith("|")?"|":"";
    const raw=line.slice(at+2,line.length-tail.length);
    if(!raw)return line;
    const body=JSON.parse(raw);
    if(header.type==="DOCHEAD"&&body.docType==="DEVICE"&&devices.has(body.uuid)){
      heads.add(body.uuid);
      body.uuid=devices.get(body.uuid);
    }else if(header.type==="COMPONENT"&&body.attrs?.["Unique ID"]){
      const id=body.attrs["Unique ID"],props=sch.components[id]?.props;
      const device=JSON.parse(body.attrs.DeviceName);
      if(!props||device.uuid!==pcb.components[id].props.Device)throw Error("Stale PCB snapshot");
      parents.set(header.id,device.uuid);
      device.uuid=props.Device;
      body.attrs.DeviceName=JSON.stringify(device);
      body.attrs["Channel ID"]=props["Channel ID"];
    }else if(header.type==="ATTR"&&body.key==="Device"&&parents.has(body.parentId)){
      if(body.value!==parents.get(body.parentId))throw Error("Device reference mismatch");
      attrs.add(body.parentId);
      body.value=devices.get(body.value);
    }else return line;
    return line.slice(0,at+2)+JSON.stringify(body)+tail;
  }).join("");
  if([heads,parents,attrs].some(x=>x.size!==devices.size))throw Error("Incomplete device mapping");
  return updated;
}

export function isolatedGroundPads(snapshot){
  const errors=snapshot.check?.violations;
  if(snapshot.check?.state!=="failed"||!errors?.length||!snapshot.placement)return [];
  const result=[];
  for(const e of errors){
    if(e.errorType!=="No Connection"||e.obj1Type!=="SMD Pad")return [];
    const hits=snapshot.placement.flatMap(c=>c.pads.filter(p=>
      Math.hypot(p.at[0]-e.position.x,p.at[1]-e.position.y)<0.1).map(p=>({...p,ref:c.ref})));
    if(hits.length!==1||hits[0].net!=="GND")return [];
    result.push(hits[0].ref+"."+hits[0].num);
  }
  return result;
}
