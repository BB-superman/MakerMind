export const weightsV3=Object.freeze({electrical:18,services:15,placement:12,routing:14,power:12,
 signal:7,manufacturing:8,space:5,visual:5,thermal:2,maintenance:2})

// The supplied rating retains all cumulative stage gates from V2.
export function rateEngineering(rating,{board,rules,proof,post}){
 const issues=[],rows=[],missing=[...rating.missing],blockers=[...rating.blockers]
 const problem=(code,severity,detail={})=>{
  issues.push({source:'services',code,severity,repair:'核对服务脚、实际电源路径及对应回流铜形',...detail})
  const list=severity==='hard'?blockers:missing
  if(!list.includes(code))list.push(code)
 }
 const plan=rules.engineering
 for(const c of plan?.conflicts??[])problem(c.code??c.reason,'hard',c)
 for(const item of plan?.unresolved??[])problem(item.code??item.reason,'unknown',item)
 const loops=plan?.electrical.loops??[]
 const constraints=[...(rules.criticalPairs??[])]
 const matches=(t,q)=>!!t&&!!q&&t.ref===q.ref&&t.pin!=null&&String(t.pin)===String(q.pin)
 for(const loop of loops.filter(l=>l.capacitor)){
  if(!constraints.some(p=>[p.a,p.b].every(t=>matches(t,loop.host)||matches(t,loop.capacitor))))
   constraints.push({a:loop.capacitor,b:loop.host,net:loop.net,maxDistance:loop.maxDistance})
 }
 for(const pair of constraints){
  const pins=[pair.a,pair.b].map(t=>board.pads.filter(p=>matches(t,p)))
  const [a,b]=pins.map(list=>list[0])
  const detail={ref:pair.a?.ref,net:pair.net??a?.net,required:pair.maxDistance,at:a?[a.x,a.y]:null}
  if(pins.some(l=>l.length!==1)||!a.net||a.net!==b.net||a.net!==detail.net){
   problem('serviceEndpoints','hard',detail);continue
  }
  const distance=Math.hypot(a.x-b.x,a.y-b.y)
  const max=pair.maxDistance
  rows.push({...detail,distance,a:pair.a,b:pair.b})
  if(!Number.isFinite(distance)||!Number.isFinite(max)||max<=0)problem('serviceLimit','unknown',detail)
  else if(distance>max)problem('serviceDistance','hard',{...detail,actual:distance})
 }
 if(post)for(const l of loops){
  const samePins=(set,expected)=>Array.isArray(set)&&set.length===expected.length&&expected.every(t=>set.some(p=>matches(p,t)))
  const trace=(Array.isArray(proof?.rows)?proof.rows:[]).find(t=>t?.net===l.net&&t.returnNet===l.returnNet&&
   samePins(t.powerPins,l.powerPins)&&samePins(t.returnPins,l.returnPins))
  if(!trace||!l.returnNet||!l.returnPins.length||![trace.pathMm,trace.returnMm].every(v=>Number.isFinite(v)&&v>0)||
   !Array.isArray(trace.copperIds)||!trace.copperIds.length||trace.complete!==true)
   problem('loopEvidence','unknown',{net:l.net,ref:l.capacitor?.ref})
  else if(trace.connected!==true)problem('loopContinuity','hard',{net:l.net,ref:l.capacitor?.ref})
 }
 const excluded=new Set(rating.notApplicable)
 const metrics={...rating.metrics}
 if(!constraints.length&&!loops.length)excluded.add('services')
 else if(!constraints.length&&!post)excluded.add('services')
 else if(!constraints.length)metrics.services=issues.length?null:100
 else metrics.services=issues.length||!rows.length?null:100*Math.min(...rows.map(r=>Math.max(0,1-r.distance/r.required)))
 let totalWeight=0,knownWeight=0,points=0
 for(const [key,w] of Object.entries(weightsV3)){
  if(excluded.has(key))continue
  totalWeight+=w
  if(!Number.isFinite(metrics[key])){if(!missing.includes(key))missing.push(key);continue}
  knownWeight+=w;points+=w*metrics[key]
 }
 const gatesPassed=rating.gatesPassed&&!issues.length
 const score=totalWeight&&knownWeight===totalWeight&&!missing.length?points/totalWeight:null
 return {...rating,version:3,metrics,score,knownWeight,totalWeight,blockers,missing,gatesPassed,
  passed:gatesPassed&&score!==null,notApplicable:[...excluded].sort(),serviceMeasurements:rows,issues}
}
