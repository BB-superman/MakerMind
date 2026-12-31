import {geometryDigest,fingerprintOf} from './board-evaluation.mjs'
import {arrayReview} from './placement-community.mjs'

const finite=Number.isFinite
const point=p=>finite(p.x)&&finite(p.y)
const exact=(a,b)=>a.length===b.length&&a.every(r=>b.includes(r))
const single=rows=>rows.length===1?rows[0]:null

// Verify only the structured proposition (code, refs, net). AI explanations,
// suggested repairs and assertions of success are never evidence or authority.
export function verifyReviewFinding(finding,{board,rules={},rating,reference}){
  const {refs,net,code}=finding
  const result=(status,evidence)=>({...finding,status,evidence})
  const unknown=reason=>result('unverified',{reason})
  const measured=(failed,proof)=>result(failed?'verified':'contradicted',proof)
  if(!board||!Array.isArray(refs)||new Set(refs).size!==refs.length)
    return unknown('缺少唯一的复核对象')
  const pads=board.pads??[],parts=board.parts??[]
  const array=['rowOffset','pitchVariation','excessPitch','rowAsymmetry'].includes(code)
  if(array||code==='returnCorridor'){
    const {fingerprint,...baseline}=reference??{}
    if(!fingerprint||rating?.fingerprint!==fingerprint||fingerprintOf({...baseline,rules})!==fingerprint||
      !board.revision||board.revision!==baseline.revision||board.revision!==rating.revision||
      geometryDigest(board)!==rating.digest||rating.issues?.some(i=>['inventory','revision','rules'].includes(i.code)))
      return unknown('需同版工程、约束和几何测量')
    const proof={digest:rating.digest,fingerprint,stage:rating.stage}
    if(array){
      if(net!==null||refs.length<2||!['placement','prePour','postPour','final'].includes(rating.stage)||
        !refs.every(ref=>single(parts.filter(p=>p.ref===ref&&point(p)))))
        return unknown('需完整的阵列位号和位置')
      const matches=row=>Array.isArray(row.refs)&&exact(refs,row.refs)
      const row=single((rating.measurements?.arrays??[]).filter(matches))
      if(!row)return unknown('未测得唯一匹配的整行阵列')
      const review=arrayReview(board,rules)
      const current=single(review.rows.filter(matches))
      if(!current||fingerprintOf(current)!==fingerprintOf(row))return unknown('阵列测量不一致')
      const errors=review.issues.filter(i=>i.code===code&&matches(i))
      return measured(errors.length>0,{...proof,source:'arrays',row,errors})
    }
    if(!net||refs.length!==1||!/^via-(0|[1-9]\d*)$/.test(refs[0])||
      !['postPour','final'].includes(rating.stage))return unknown('需铺铜后的信号过孔编号及网络')
    const via=board.vias?.[Number(refs[0].slice(4))]
    const copper=rating.measurements?.copper
    const row=single((copper?.corridors??[]).filter(r=>r.via===refs[0]))
    if(!via||!point(via)||via.net!==net||row?.net!==net||row.at?.[0]!==via.x||row.at?.[1]!==via.y||
      !Array.isArray(row.entries)||new Set(row.entries.map(e=>e.layer)).size<2||
      !Array.isArray(row.review)||!Array.isArray(row.common))
      return unknown('过孔、坐标或换层入口不匹配')
    // Missing stack data or a missing fill cannot prove a physical interruption.
    const failures=['interrupted_entry_strip','probe_outside_reference','probe_without_margin','no_common_local_return']
    if(row.review.some(reason=>!failures.includes(reason))||
      !row.entries.every(e=>{
        const mapped=rules.referenceLayers?.[e.layer]
        return mapped?.[0]===e.reference&&mapped?.[1]===e.target&&finite(e.uncoveredMm2)&&
          copper.coverage?.some(c=>c.net===e.reference&&c.layer===e.target&&finite(c.area)&&c.area>0)&&
          !copper.issues?.some(i=>i.net===e.reference&&['anchor','missingFill','referenceUnknown'].includes(i.code))
      }))return unknown('缺少有效的参考面、入口或锚点证据')
    if(!row.review.length&&!row.common.length)return unknown('缺少共同回流孔证据')
    return measured(row.review.length>0,{...proof,source:'copper.corridors',...row})
  }
  if(code==='serviceDistance'||code==='critical_distance'){
    if(refs.length!==2)return unknown('需同时指定外围器件和服务对象')
    const pairs=[...(rules.criticalPairs??[])]
    for(const loop of rules.engineering?.electrical?.loops??[]){
      if(loop.capacitor&&loop.host)pairs.push({a:loop.capacitor,b:loop.host,net:loop.net,maxDistance:loop.maxDistance})
    }
    const rows=new Map()
    for(const pair of pairs){
      if(!exact(refs,[pair.a?.ref,pair.b?.ref])||(net&&pair.net&&pair.net!==net))continue
      const [a,b]=[pair.a,pair.b].map(t=>single(pads.filter(p=>p.ref===t.ref&&t.pin!=null&&String(t.pin)===String(p.pin))))
      if(!a||!b||!point(a)||!point(b)||!a.net||a.net!==b.net||
        (pair.net&&pair.net!==a.net)||!finite(pair.maxDistance)||pair.maxDistance<=0)
        return unknown('服务脚、网络或约束缺失')
      if(net&&net!==a.net)continue
      const endpoints=[a,b].map(p=>[p.ref,String(p.pin),p.x,p.y]).sort()
      rows.set(JSON.stringify([endpoints,pair.maxDistance]),{
        source:'pads',endpoints,net:a.net,actual:Math.hypot(a.x-b.x,a.y-b.y),required:pair.maxDistance})
    }
    const row=single([...rows.values()])
    if(!row)return unknown('未找到唯一匹配的服务脚对')
    return measured(row.actual>row.required,row)
  }
  if(code==='expanded'&&!refs.length&&!net){
    const actual=[board.width,board.height],required=[rules.maxWidth,rules.maxHeight]
    if(![...actual,...required].every(v=>finite(v)&&v>0))return unknown('缺少板框上限或尺寸')
    return measured(actual.some((v,i)=>v>required[i]),{source:'outline',actual,required})
  }
  if(code==='alignment'&&!net&&refs.length>=2){
    const group=single((rules.alignmentGroups??[]).filter(g=>exact(refs,g.refs??[])))
    const bodies=refs.map(ref=>single(parts.filter(p=>p.ref===ref)))
    if(!group||!['x','y'].includes(group.axis)||!finite(group.tolerance)||group.tolerance<0||
      !bodies.every(p=>p&&point(p)))return unknown('缺少唯一对齐组、中心点或容差')
    const span=k=>Math.max(...bodies.map(p=>p[k]))-Math.min(...bodies.map(p=>p[k]))
    const axis=group.autoAxis?(span('x')>=span('y')?'x':'y'):group.axis
    const actual=span(axis==='x'?'y':'x')
    return measured(actual>group.tolerance+1e-8,{source:'parts',axis,actual,required:group.tolerance})
  }
  if(code==='zeroLength'&&net){
    if(refs.some(ref=>!pads.some(p=>p.net===net&&p.ref===ref)))return unknown('位号不属于指定网络')
    const tracks=(board.tracks??[]).filter(t=>t.net===net)
    if(!tracks.length||!tracks.every(t=>[t.x1,t.y1,t.x2,t.y2].every(finite)))return unknown('走线坐标不完整')
    const points=tracks.filter(t=>t.x1===t.x2&&t.y1===t.y2).map(t=>[t.x1,t.y1,t.layer])
    return measured(points.length>0,{source:'tracks',net,points,actual:points.length,required:0})
  }
  if(code==='open'&&net){
    if(!board.revision||rating?.revision!==board.revision||rating.digest!==geometryDigest(board)||
      !['prePour','postPour','final'].includes(rating.stage)||
      (rating.stage==='prePour'&&Object.hasOwn(rules.planes??{},net)))
      return unknown('缺少适用阶段的同版铜面连通证据')
    const copper=rating.measurements?.copper
    if(Object.hasOwn(rules.planes??{},net)){
      const layers=rules.planes[net]?.layers
      if(!layers?.length||!layers.every(layer=>copper?.coverage?.some(c=>
        c.net===net&&c.layer===layer&&finite(c.area)&&c.area>0)))return unknown('缺少指定层实铜覆盖证据')
    }
    const groups=copper?.groups?.[net]
    const members=pads.filter(p=>p.net===net)
    const id=p=>p.id||p.ref+'.'+p.pin
    const ids=members.map(id)
    if(!Array.isArray(groups)||!groups.every(Array.isArray)||new Set(ids).size!==ids.length||
      new Set(groups.flat()).size!==ids.length||!exact(ids,groups.flat())||
      refs.some(ref=>!members.some(p=>p.ref===ref)))return unknown('铜面分量与焊盘清单不一致')
    const selected=members.filter(p=>!refs.length||refs.includes(p.ref)).map(id)
    if(selected.length<2)return unknown('缺少两个待核对端点')
    const actual=groups.filter(g=>g.some(x=>selected.includes(x))).length
    return measured(actual>1,{source:'copper.groups',digest:rating.digest,net,selected,actual,required:1})
  }
  return unknown('没有能够核实该规则和对象的独立测量')
}
