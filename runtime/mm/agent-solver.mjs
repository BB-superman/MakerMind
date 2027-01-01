import { packages } from './skill-catalog.mjs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {join} from 'node:path'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {skillsDirectory} from './skills.mjs'
import {findPath,geometry} from './path-search.mjs'

const {padContact}=await import(pathToFileURL(join(skillsDirectory(),packages.geometry,'scripts','measure-routing.mjs')))

const executable = fileURLToPath(new URL('./agent-solver.exe', import.meta.url))
const mil = mm => mm / 0.0254
const point = (x,y) => [mil(x),mil(y)]
const identity = pad => pad.ref + '.' + pad.pin

// The CLI receives only the fixed offline command. Never expose shell arguments to a model.
export function checkAgentEscape(snapshot,component) {
  if(!snapshot.components?.some(c=>c.designator===component) || !/^[A-Za-z]+\d+$/.test(component))
    throw Error('器件位号无效')
  const dir=mkdtempSync(join(tmpdir(),'mm-escape-'))
  try {
    const file=join(dir,'board.json'),out=join(dir,'report.json')
    writeFileSync(file,JSON.stringify(snapshot))
    const cli=fileURLToPath(new URL('./easyeda-offline.exe',import.meta.url))
    const result=spawnSync(cli,['pcb','routability','--board',file,'--out',out,'--component',component],
      {cwd:dir,env:{...process.env,EASYEDA_SKILLS_DIR:skillsDirectory()},encoding:'utf8',windowsHide:true,timeout:30000})
    if(result.error) throw result.error
    let report
    try {report=JSON.parse(readFileSync(out,'utf8'))}
    catch {throw Error(result.stderr.slice(0,500)||'上游未生成可读报告')}
    return {report,exitCode:result.status,source:'pcb-dump',productionEligible:false}
  } finally {
    rmSync(dir,{recursive:true,force:true})
  }
}

// Fixed-placement offline probes. NPTHs are conservative copper obstacles on both layers.
export function prepareProbe(input, pairs, rules) {
  for(const key of ['minWidth','minClearance','minEdgeMm','viaDiameter','viaDrill','gridMm','maxDetourMm','maxExpanded']){
    if(!Number.isFinite(rules[key]) || rules[key]<=0) throw Error('缺少有效规则 '+key)
  }
  if(!Number.isInteger(rules.maxVias)||rules.maxVias<0||rules.maxVias>2) throw Error('仅支持 0–2 个过孔')
  if (rules.layers !== 2 || input.pours?.length || input.keepouts?.length ||
      rules.keepouts?.length || rules.routeKeepouts?.length)
    throw Error('探测要求双层矩形板、无铺铜和额外禁布区')
  const pads = input.pads.map((p,i) => {
    if (!['rect','circle'].includes(p.shape) || ![1,2].includes(p.layer) || (p.drill && !p.throughHole))
      throw Error('暂不支持该焊盘形状或孔型')
    return {...p,pin:String(i+1)}
  })
  for (const [i,h] of (input.holes ?? []).entries()) {
    if (h.plated || !h.drill) throw Error('仅支持非金属化圆孔')
    pads.push({ref:'NPTH'+i,pin:'1',net:'NPTH'+i,x:h.x,y:h.y,layer:1,
      width:h.drill,height:h.drill,shape:'circle',throughHole:true})
  }
  const components = Object.entries(Object.groupBy(pads,p=>p.ref)).map(([ref,group])=>{
    const boxes = group.map(p=>{
      if ((p.angle??0)%90) throw Error('仅支持正交焊盘')
      const [w,h] = p.angle%180 ? [p.height,p.width] : [p.width,p.height]
      return [mil(p.x-w/2),mil(p.y-h/2),mil(p.x+w/2),mil(p.y+h/2)]
    })
    const bbox = {minX:Math.min(...boxes.map(b=>b[0])),minY:Math.min(...boxes.map(b=>b[1])),
      maxX:Math.max(...boxes.map(b=>b[2])),maxY:Math.max(...boxes.map(b=>b[3]))}
    return {ref,locked:true,side:group[0].layer,anchor:point(group[0].x,group[0].y),bbox,
      pads:group.map(p=>({padNumber:p.pin,net:p.net,layer:p.throughHole?12:p.layer,
        center:point(p.x,p.y),rotation:p.angle??0,width:mil(p.width),height:mil(p.height),shape:p.shape}))}
  })
  const maxX=mil(input.width), maxY=mil(input.height)
  const board={schemaVersion:1,units:'mil',components,
    outline:{source:'polygon',bbox:{minX:0,minY:0,maxX,maxY},points:[[0,0],[maxX,0],[maxX,maxY],[0,maxY]]},
    stackup:{copper:[{id:1,name:'TOP',role:'signal'},{id:2,name:'BOTTOM',role:'signal'}]},
    rules:{clearance:mil(rules.minClearance),trackTrack:mil(rules.minClearance),
      copperToEdge:mil(rules.minEdgeMm),trackWidthMinimum:mil(rules.minWidth),
      viaDiameter:mil(rules.viaDiameter),viaDrill:mil(rules.viaDrill),source:'MakerMind'},
    tracks:input.tracks.map((t,i)=>({primitiveId:'t'+i,net:t.net,layer:t.layer,width:mil(t.width),
      points:[point(t.x1,t.y1),point(t.x2,t.y2)]})),
    vias:input.vias.map((v,i)=>({primitiveId:'v'+i,net:v.net,at:point(v.x,v.y),
      diameter:mil(v.diameter),drill:mil(v.drill),fromLayer:1,toLayer:2}))}
  board.semanticHash=createHash('sha256').update(JSON.stringify(board)).digest('hex')
  const demands=pairs.map(([a,b],i)=>{
    if (!input.pads[a]?.net || a===b || pads[a].net!==input.pads[b]?.net) throw Error('端点网络不匹配')
    const net=pads[a].net
    return {id:'d'+i,net,from:identity(pads[a]),to:identity(pads[b]),layers:[1,2],
      width:mil(rules.minWidthByNet?.[net]??rules.minWidth),maxVias:rules.maxVias}
  })
  const request={schemaVersion:1,units:'mil',maxStates:rules.maxExpanded+10,maxCandidates:1,
    layout:{fixedRefs:components.map(c=>c.ref),groups:[],minGap:0,maxStates:10,maxCandidates:1},
    routing:{demands,step:mil(rules.gridMm),maxDetour:mil(rules.maxDetourMm),maxStates:rules.maxExpanded}}
  return {board,request,pads}
}

function invoke({board,request},verify,signal) {
  signal?.throwIfAborted()
  const result=spawnSync(executable,[],{input:JSON.stringify({board,request,verify}),
    encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:16*1024*1024})
  if(result.error) throw result.error
  if(result.status!==0) throw Error(result.stderr.slice(0,500))
  return JSON.parse(result.stdout)
}

function search(input,pairs,rules,probe,engine,signal) {
  if(engine==='makermind-pcb') return invoke(probe,undefined,signal)
  if(engine!=='makermind') throw Error('未知求解器')
  const working={width:input.width,height:input.height,pads:probe.pads,
    tracks:[...input.tracks],vias:[...input.vias]}
  const candidates=[]
  let states=0
  for(const [i,[a,b]] of pairs.entries()){
    const demand=probe.request.routing.demands[i]
    const result=findPath(working,{...rules,maxExpanded:rules.maxExpanded-states},
      {net:demand.net,start:working.pads[a],end:working.pads[b],
        width:rules.minWidthByNet?.[demand.net]??rules.minWidth,signal})
    states+=result.expanded
    if(!result.tracks.length) return {status:'incomplete',states,reason:result.reason}
    const routes=[],vias=[]
    for(const t of result.tracks){
      const prev=routes.at(-1)
      const at=point(t.x1,t.y1)
      if(prev && Math.hypot(...at.map((n,j)=>n-prev.points.at(-1)[j]))>1e-5) throw Error('路径不连续')
      if(prev?.layer!==t.layer){
        if(prev){
          const via=result.vias.find(v=>Math.hypot(v.x-t.x1,v.y-t.y1)<1e-6)
          if(!via) throw Error('换层缺过孔')
          vias.push({id:demand.id+'v'+vias.length,net:t.net,at,diameter:mil(via.diameter),
            drill:mil(via.drill),fromLayer:prev.layer,toLayer:t.layer})
        }
        routes.push({id:demand.id+'r'+routes.length,net:t.net,layer:t.layer,width:mil(t.width),points:[at]})
      }
      routes.at(-1).points.push(point(t.x2,t.y2))
    }
    working.tracks.push(...result.tracks)
    working.vias.push(...result.vias)
    candidates.push({demandId:demand.id,routes,vias})
  }
  return {status:'candidate',states,routes:candidates,check:invoke(probe,candidates,signal)}
}

// Both solvers may land on the edge of oblong pads. Check continuous physical
// contact separately from evalcheck's stricter centre-to-centre convention.
function checkCopper(input,pairs,rules,pads,candidates) {
  const board={width:input.width,height:input.height,pads,tracks:[...input.tracks],vias:[...input.vias]}
  const mm=value=>value*.0254
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  let lengthMm=0
  if(candidates.length!==pairs.length) return {reason:'missing demand'}
  for(const [index,[a,b]] of pairs.entries()){
    const candidate=candidates.find(c=>c.demandId==='d'+index)
    if(!candidate?.routes?.length) return {reason:'missing path'}
    const start=pads[a],end=pads[b],net=start.net
    const clear=geometry(board,rules,net,start,end)
    const vias=candidate.vias??[]
    if(vias.length>rules.maxVias || vias.length!==candidate.routes.length-1) return {reason:'via count'}
    let last
    for(const [i,route] of candidate.routes.entries()){
      const width=mm(route.width),layer=route.layer
      if(route.net!==net || ![1,2].includes(layer) || route.points.length<2 ||
          Math.abs(width-(rules.minWidthByNet?.[net]??rules.minWidth))>1e-6) return {reason:'route metadata'}
      const points=route.points.map(([x,y])=>({x:mm(x),y:mm(y),layer}))
      for(const p of points){
        const dx=Math.max(0,Math.min(start.x,end.x)-p.x,p.x-Math.max(start.x,end.x))
        const dy=Math.max(0,Math.min(start.y,end.y)-p.y,p.y-Math.max(start.y,end.y))
        if(!Number.isFinite(dx+dy)||Math.hypot(dx,dy)>rules.maxDetourMm+1e-6) return {reason:'detour'}
      }
      const first=points[0]
      if(last){
        const via=vias[i-1]
        const v={x:mm(via.at[0]),y:mm(via.at[1]),diameter:mm(via.diameter),drill:mm(via.drill),net}
        if(via.net!==net || last.layer===layer || distance(first,v)>1e-6 || distance(last,v)>1e-6 ||
          Math.abs(v.diameter-rules.viaDiameter)>1e-6 || Math.abs(v.drill-rules.viaDrill)>1e-6 ||
          !clear(first,first,v.diameter,true)) return {reason:'via geometry'}
        board.vias.push(v)
      }
      for(let j=1;j<points.length;j++){
        const p=points[j-1],q=points[j]
        const line={a:[p.x,p.y],b:[q.x,q.y],width,layer}
        if(!i && j===1 && !padContact(start,line)) return {reason:'start contact'}
        if(i===candidate.routes.length-1 && j===points.length-1 && !padContact(end,line)) return {reason:'end contact'}
        if(!clear(p,q,width)||!clear(q,p,width)) return {reason:'clearance'}
        board.tracks.push({net,layer,width,x1:p.x,y1:p.y,x2:q.x,y2:q.y})
        lengthMm+=distance(p,q)
      }
      last=points.at(-1)
    }
  }
  return {pass:true,lengthMm,tracks:board.tracks.slice(input.tracks.length),vias:board.vias.slice(input.vias.length)}
}

export function probeRoutes(input,pairs,rules,{engine='makermind-pcb',signal}={}) {
  if(engine===packages.rules) engine='makermind-pcb'
  if(!pairs.length) throw Error('至少选择一对焊盘')
  if(engine==='hybrid'){
    const options=['makermind','makermind-pcb'].map(name=>probeRoutes(input,pairs,rules,{engine:name,signal}))
    const valid=options.filter(r=>r.copper?.pass)
    valid.sort((a,b)=>a.copper.vias.length-b.copper.vias.length || a.copper.lengthMm-b.copper.lengthMm)
    const attempts=options.map(r=>({engine:r.engine,status:r.status,states:r.states,
      reason:r.copper?.reason??r.reason,lengthMm:r.copper?.lengthMm}))
    return {...(valid[0]??options[0]),attempts}
  }
  const probe=prepareProbe(input,pairs,rules)
  const result=search(input,pairs,rules,probe,engine,signal)
  const copper=result.routes && checkCopper(input,pairs,rules,probe.pads,result.routes)
  return {engine,status:result.status,reason:result.reason,states:result.states,
    hash:probe.board.semanticHash,upstreamCheck:result.check,copper,productionEligible:false}
}
