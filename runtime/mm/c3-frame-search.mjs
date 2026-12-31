import {c3MmInput,c3MilOutput,c3AntennaConflicts} from './c3-mm-adapter.mjs'
import {generatePlacements} from './placement-search.mjs'
import {moduleFloorplans} from './module-floorplan.mjs'

const mil=x=>x/.0254
const mm=x=>x*.0254
const ceil=x=>Math.ceil(x*10)/10
const round=x=>Math.round(x*100)/100

// Three-key C3Climate mechanical profile. Keep USB insertion depth and antenna
// overhang from the measured packages. All other coordinates follow the frame.
export function climateFrames(design,geometry,options={}){
 const c=options.constraints??{}
 if(design.name!=='C3Climate'||options.compact===false||options.candidateId||
    Object.keys(options.locked??{}).length||c.locks?.length||
    c.mountCentersMm||design.board.layers!==2||
    !design.parts.some(p=>p.id==='J2'&&p.lcsc==='C165948'))return []
 const boxes=new Map(geometry.footprints.map(f=>[f.ref,f.bbox]))
 if(!['J1','J2','U2','C3','R1','SW1','SW2','SW3'].every(r=>boxes.has(r)))return []
 const sw=boxes.get('SW1'),usb=boxes.get('J2'),radio=boxes.get('U2'),header=boxes.get('J1')
 const resistor=boxes.get('R1'),cap=boxes.get('C3')
 const gap=mm(25),pitch=Math.ceil((mm(sw.y2-sw.y1)+gap)*100)/100,inset=2.9
 const keyX=ceil(mm(sw.x2)+mm(10)),headerX=ceil(mm(header.y2)+mm(10))
 const radioX=round(keyX+mm(radio.x2-sw.x1)+gap+.02)
 const width=ceil(headerX-mm(header.y1)+mm(resistor.y2-resistor.y1+cap.x2-cap.x1-radio.x1)+3*gap+radioX)
 const height=ceil(Math.max(inset+2.5+mm(225)+2*pitch+mm(sw.y2-sw.y1)+.02,
   mm(180.5+usb.y2+resistor.y2-resistor.y1+450-radio.y1)+2*gap))
 const frames=[],seen=new Set()
 const original={width:mm(design.board.width),height:mm(design.board.height)}
 const fixed=c.fixedSize??(design.board.locked?original:null)
 if(design.board.locked&&['width','height'].some(k=>Math.abs(original[k]-fixed[k])>1e-7))
  throw Error('固定尺寸与已锁定板框冲突')
 const sides=['top','right','bottom','left']
 // Vary both axes by real routing pitches. Try the square and opposite
 // aspect as independent layouts, not as scaled versions of existing parts.
 const step=mm(10+10),square=ceil(Math.sqrt(width*height))
 const sizes=[...(options.moduleSizes??[]),[width,height],[width-step,height],[width,height-step],[width-step,height-step],
  [width+step,height],[width,height+step],[width+step,height+step],[square,square],[height,width]]
 for(const k of [0,1,2,3]){
  if(c.usbSide&&sides[k]!==c.usbSide)continue
  const turn=k%2
  const trials=fixed?[turn?[fixed.height,fixed.width]:[fixed.width,fixed.height]]:sizes
  for(const [a,b] of trials){
  const w=fixed?a:round(a),h=fixed?b:round(b)
  const W=turn?h:w,H=turn?w:h
  if(!(w>=2*inset+5&&h>=2*inset+5)||W>Math.min(original.width,c.maxWidth??Infinity)+1e-7||H>Math.min(original.height,c.maxHeight??Infinity)+1e-7)continue
  const rotate=([x,y])=>[[x,y],[mil(h)-y,x],[mil(w)-x,mil(h)-y],[y,mil(w)-x]][k]
  for(const flip of [false,true]){
  const buttonSide=sides[(k+(flip?3:1))%4]
  if((options.side??c.buttonSide)&&buttonSide!==(options.side??c.buttonSide))continue
  const key=[W,H,k,flip].join('/')
  if(seen.has(key))continue
  seen.add(key)
  const x=mil(w-radioX),y=mil(h)
  const anchors={U2:[x,y-450,0],J2:[mil(w/2),180.5,0],J1:[mil(headerX),mil(h/2-.5),90]}
  const center=(inset+2.5-mm(sw.y1)+h-mm(225)-mm(sw.y2))/2
  for(let i=0;i<3;i++)anchors['SW'+(i+1)]=[mil(w-keyX),mil(center+(i-1)*pitch),0]
  // Exchange the two side banks without mirroring any physical footprint.
  if(flip){
   anchors.J1[0]=mil(w-headerX)
   for(let i=1;i<=3;i++)anchors['SW'+i][0]=mil(keyX)
   anchors.U2[0]=mil(keyX+gap)+sw.x2-radio.x1
  }
  // Project free-space module centres onto the required insertion edges.
  // Use the actual rounded key anchor, not its nominal board setback.
  const plan=options.modulePlans?.find(p=>ceil(p.board.width)===w&&ceil(p.board.height)===h)
  if(plan){
   const poses=c3MilOutput(plan.board,geometry).place
   const xMin=flip?anchors.U2[0]:mil(headerX+gap)+header.y2-radio.x1
   const xMax=flip?mil(w-headerX-gap)+header.y1-radio.x2:anchors.U2[0]
   const portMargin=mil(inset+2.5+gap)
   if(xMin<=xMax)anchors.U2[0]=Math.max(xMin,Math.min(xMax,poses.U2[0]))
   anchors.J2[0]=Math.max(portMargin-usb.x1,Math.min(mil(w)-portMargin-usb.x2,poses.J2[0]))
  }
  const radioCenter=anchors.U2[0]
  for(const [ref,pose] of Object.entries(anchors))
   anchors[ref]=[...rotate(pose),(pose[2]+90*k)%360]
  // Reserve the full footprint span to its assigned edge before placement.
  // Depth is a maximum setback, independent of the final pose. The side
  // banks above round the 10 mil edge margin up to the next 0.1 mm.
  const access=[...(c.access??[])]
  function reserve(ref,side,span,depth,purpose){
   if(access.some(a=>a.ref===ref))return
   const p=design.parts.find(p=>p.id===ref)
   if(!p||p.matingDirection==='vertical'||p.operationArea)return
   access.push({ref,side,angle:anchors[ref][2],width:mm(span),depth,purpose,
    source:'C3Climate footprint bbox and edge anchor',assemblyVerified:false})
  }
  reserve('J2',sides[k],usb.x2-usb.x1,mm(10),'usb-insertion')
  // The generic I2C port is an unpopulated surface pad bank. Reserve
  // edge service access only. Do not infer a vertical header or its height.
  if(design.parts.some(p=>p.id==='J1'&&p.footprint?.name==='HDR_4P_I2C'&&!p.lcsc))
   reserve('J1',sides[(k+(flip?1:3))%4],header.x2-header.x1,mm(10)+.1,'pad-service')
  for(const ref of ['SW1','SW2','SW3']){
   const b=boxes.get(ref)
   reserve(ref,buttonSide,b.y2-b.y1,mm(10)+.1,'button-edge-access')
  }
  const [x1,y1]=rotate([radioCenter-300,y-225]),[x2,y2]=rotate([radioCenter+300,y])
  frames.push({w:W,h:H,buttonSide,usbSide:sides[k],anchors,
   antennaKeepoutMil:[Math.min(x1,x2),Math.min(y1,y2),Math.max(x1,x2),Math.max(y1,y2)],
   constraints:{...c,access,compactTrial:true,
   mountCentersMm:[[inset,inset],[W-inset,inset],[inset,H-inset],[W-inset,H-inset]]}})
  }
  }
 }
 return frames
}

export function selectClimateFrame(design,geometry,seed,options={}){
 const trials=[]
 let best
 let plans=[]
 const c=options.constraints??{}
 if(design.name==='C3Climate'&&!design.board.locked&&!c.fixedSize&&!c.locks?.length&&
    !c.mountCentersMm&&!Object.keys(options.locked??{}).length&&options.compact!==false&&
    !options.candidateId&&design.parts.some(p=>p.id==='J2'&&p.lcsc==='C165948')){
  const initial=c3MmInput(design,geometry,{...seed,antennaKeepoutMil:[0,0,0,0]},options)
  plans=moduleFloorplans(initial.board,initial.rules,{signal:options.signal})
 }
 const moduleSizes=plans.map(({board:b})=>[ceil(b.width),ceil(b.height)])
  .filter(([w,h],i,a)=>a.findIndex(([x,y])=>x===w&&y===h)===i)
 const source=climateFrames(design,geometry,{...options,moduleSizes,modulePlans:plans})
 const shortlist=new Map()
 for(const f of source){
  const group=[f.usbSide,f.buttonSide].join()
  if(!shortlist.has(group))shortlist.set(group,[])
  shortlist.get(group).push(f)
 }
 const frames=[]
 for(const group of shortlist.values()){
  const [nominal]=group
  const fromPlan=f=>moduleSizes.some(([w,h])=>['top','bottom'].includes(f.usbSide)?
   f.w===w&&f.h===h:f.w===h&&f.h===w)
  const fallback=group.filter(f=>!fromPlan(f))
  frames.push(nominal)
  if(fallback.length&&fallback[0]!==nominal)frames.push(fallback[0])
  if(group.length>1){
   const smaller=group.slice(1).sort((a,b)=>a.w*a.h-b.w*b.h)[0]
   frames.push(smaller)
   if(frames.length<=4)frames.push(...fallback.slice(4))
  }
 }
 for(const f of new Set(frames)){
  options.signal?.throwIfAborted()
  const board={...design.board,width:mil(f.w),height:mil(f.h)}
  const trial={...seed,place:{...seed.place,...f.anchors},constraints:f.constraints,antennaKeepoutMil:f.antennaKeepoutMil}
  const input=c3MmInput({...design,board},geometry,trial)
  const layouts=generatePlacements(input.board,input.rules,{v3:true,limit:0,signal:options.signal,modulePlan:plans[0]})
  for(const l of layouts){
   const row={width:f.w,height:f.h,id:l.id,buttonSide:f.buttonSide,usbSide:f.usbSide,
    moduleSizes,placementVariant:l.placementVariant}
   trials.push(row)
   if(!l.feasible){row.failure=l.rejected?.map(r=>r.failed??r.issues.map(i=>i.code))??l.reason;continue}
   if(c3AntennaConflicts(l.board,f.antennaKeepoutMil).length){row.failure='antenna';continue}
   if(l.servicePaths.some(p=>p.withinLimit===false)){row.failure='service-limit';continue}
   row.issues=l.placement.issues.map(i=>i.code)
   row.distances=input.rules.criticalPairs.filter(p=>p.kind==='filter').map(({a,b})=>{
    const [p,q]=[a,b].map(t=>l.board.pads.find(k=>k.ref===t.ref&&String(k.pin)===String(t.pin)))
    return Math.hypot(p.x-q.x,p.y-q.y)
   })
   row.services=l.servicePaths
   row.serviceEdits=l.serviceEdits
   row.symmetry=l.symmetry
   row.pressure=l.pressure.cost
   const rank=[row.services.filter(p=>p.withinLimit===false).length,
    row.services.filter(p=>p.pathMm===null).length,row.services.reduce((s,p)=>s+(p.vias??0),0),
    round(Math.max(0,...row.distances)),round(row.distances.reduce((a,b)=>a+b,0)),
    round(row.services.reduce((s,p)=>s+(p.pathMm??0),0)),row.issues.length,f.w*f.h,l.pressure.cost,l.symmetry.cost]
   const index=best?rank.findIndex((n,i)=>Math.abs(n-best.rank[i])>1e-6):-1
   if(!best||index>=0&&rank[index]<best.rank[index]){
    best={rank,board,row,placement:{...trial,place:c3MilOutput(l.board,geometry).place,board,
      moduleLayout:plans.length?{variant:l.placementVariant,modules:plans[0].modules,preRoutes:plans[0].preRoutes}:undefined,
      trace:[],thermalDistancesMm:undefined,productionEligible:false}}
   }
  }
 }
 return {best,trials}
}
