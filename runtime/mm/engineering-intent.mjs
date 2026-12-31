import {buildComponentRelations} from './component-relations.mjs'
import {planCriticalLoops} from './loop-intent.mjs'
import {planMechanicalIntent} from './mechanical-intent.mjs'
import {placementIntent} from './placement-intent.mjs'

export const engineeringPriority=Object.freeze([
 'safety','locks','connectivity','electrical','routability','usability','area','visual'
])

// Positive means the proposed change worsens that priority. Unknown deltas
// cannot be used to justify an improvement at a lower priority.
export function compareEngineeringDelta(delta){
 for(const key of engineeringPriority){
  if(!Object.hasOwn(delta,key))continue
  if(!Number.isFinite(delta[key]))return {key,decision:'review'}
  if(delta[key])return {key,decision:delta[key]>0?'reject':'prefer'}
 }
 return {decision:'tie'}
}

export function analyzeEngineeringIntent(board,rules={}){
 const relations=buildComponentRelations(board,rules)
 const mechanical=planMechanicalIntent(board,rules,relations)
 const electrical=planCriticalLoops(board,rules,relations)
 const brief=rules.requirements??board.requirements??{}
 const text=typeof brief==='string'?brief:[brief.name,brief.purpose,brief.description].filter(Boolean).join(' ')
 const hints=[]
 for(const [pattern,action] of [
  [/桌面|desktop/i,'checkDeskAccess'],[/按键|按钮|button/i,'groupControls'],
  [/温湿度|环境监测|humidity/i,'protectAirflow'],[/USB/i,'inspectPlugClearance'],
  [/紧凑|小巧|compact/i,'searchCompactFrames']
 ])if(pattern.test(text))hints.push(action)
 const conflicts=[...relations.unresolved.filter(i=>i.reason==='conflicting-evidence'),
  ...mechanical.unresolved.filter(i=>i.code==='access-lock')]
 for(const p of board.parts.filter(p=>p.locked)){
  const locks=(rules.locks??[]).filter(l=>l.ref===p.ref)
  for(const lock of locks)for(const key of ['x','y','layer','angle']){
   const value=p[key]??(key==='angle'?0:undefined)
   if(lock[key]!=null&&lock[key]!==value)conflicts.push({code:'lockConflict',ref:p.ref,key,value,requested:lock[key]})
  }
 }
 return {purpose:text,environment:brief.environment??null,hints,priority:engineeringPriority,
  relations,mechanical,electrical,conflicts,
  unresolved:[...relations.unresolved,...mechanical.unresolved,...electrical.unresolved]}
}

export function planBoardDesign(board,input={}){
 const engineering=analyzeEngineeringIntent(board,input)
 const {mechanical,relations}=engineering
 const rules=placementIntent(board,input,relations)
 const criticalPairs=[...(rules.criticalPairs??[])]
 for(const s of relations.services){
  if(!s.part||!s.host)continue
  const cap=/^(cap|capacitor|bypass|decoupling)$/i.test(relations.roles[s.part.ref])
  if(!cap||!['datasheet','reference'].includes(s.source))continue
  const source=[...(rules.datasheetPairs??[]),...(rules.referencePairs??[])].find(p=>
   p.evidence&&p.evidence===s.evidence&&[p.a,p.b].some(t=>t.ref===s.part.ref&&String(t.pin)===String(s.part.pin))&&
   [p.a,p.b].some(t=>t.ref===s.host.ref&&String(t.pin)===String(s.host.pin)))
  if(!(Number.isFinite(source?.maxDistance)&&source.maxDistance>0))continue
  const i=criticalPairs.findIndex(p=>[s.part,s.host].every(t=>[p.a,p.b].some(q=>
   q.ref===t.ref&&String(q.pin)===String(t.pin))))
  const prior=criticalPairs[i]
  const pair={...prior,a:s.part,b:s.host,net:s.net,kind:'filter',
   maxDistance:Math.min(prior?.maxDistance??Infinity,source.maxDistance),evidence:s.evidence}
  if(i<0)criticalPairs.push(pair)
  else criticalPairs[i]=pair
 }
 engineering.electrical=planCriticalLoops(board,{...rules,criticalPairs},relations)
 engineering.unresolved=[...relations.unresolved,...mechanical.unresolved,...engineering.electrical.unresolved]
 return {...rules,engineering,criticalPairs,keepouts:mechanical.keepouts,access:mechanical.access,
  routeKeepouts:mechanical.routeKeepouts,copperKeepouts:mechanical.copperKeepouts}
}
