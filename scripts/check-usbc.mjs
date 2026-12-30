import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

// Axis-aligned lower bound. Treat each unconnected terminal as a separate net.
function envelope([id,x,y,layer,angle,p,ox,oy,special]){
  if(![1,2,12].includes(layer)||angle%90||special)throw Error('unsupported geometry')
  if(p.padType==='POLYGON'){
    if(angle||p.path.some(v=>v!=='L'&&!Number.isFinite(v)))throw Error('unsupported polygon')
    const coords=p.path.filter(v=>v!=='L')
    const xs=coords.filter((_,i)=>i%2===0),ys=coords.filter((_,i)=>i%2)
    return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)]
  }
  if(!['RECT','OVAL','ELLIPSE'].includes(p.padType)||!(p.width>0&&p.height>0))throw Error('unsupported shape')
  const [w,h]=angle%180?[p.height,p.width]:[p.width,p.height]
  const allowance=Math.hypot(ox??0,oy??0)
  return [x-w/2-allowance,x+w/2+allowance,y-h/2-allowance,y+h/2+allowance]
}

export function screen({pins,pads,error,name}){
  if(error)return {reason:error}
  if(/MALE|公头/i.test(name))return {reason:'plug'}
  const nets=new Map(pins.map(([id,label])=>{
    const key=String(label).toUpperCase()
    const net=/^D[P+][12]?$/.test(key)?'DP':/^D[NM-][12]?$/.test(key)?'DN':
      /^(EH|SH\d*|SHELL)$/.test(key)?'GND':/^(GND|VBUS|CC[12])$/.test(key)?key:'NC:'+id
    return [id,net]
  }))
  const values=[...nets.values()]
  if(['DP','DN','VBUS','GND'].some(n=>values.filter(v=>v===n).length<2)||
    !['CC1','CC2'].every(n=>values.includes(n)))return {reason:'missing USB2 pins'}
  if(nets.size!==pins.length||pads.some(p=>!nets.has(p[0]))||
    [...nets.keys()].some(id=>!pads.some(p=>p[0]===id)))return {reason:'pin/pad mismatch'}
  let boxes
  try{boxes=pads.map(envelope)}catch(e){return {reason:e.message}}
  const gaps=[]
  for(const [i,a] of boxes.entries())for(let j=0;j<i;j++){
    const b=boxes[j],left=pads[i],right=pads[j]
    if(nets.get(left[0])===nets.get(right[0]))continue
    if(left[3]!==right[3]&&![left[3],right[3]].includes(12))continue
    const gap=Math.hypot(Math.max(0,a[0]-b[1],b[0]-a[1]),Math.max(0,a[2]-b[3],b[2]-a[3]))
    if(!Number.isFinite(gap))return {reason:'invalid geometry'}
    gaps.push({pair:[left[0],right[0]],gap})
  }
  gaps.sort((a,b)=>a.gap-b.gap)
  if(!gaps.length)return {reason:'no comparable pads'}
  return {reason:gaps[0].gap<10?'clearance review':'candidate',minimum:gaps[0],below10:gaps.filter(g=>g.gap<10)}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const data=JSON.parse(readFileSync(process.argv[2]))
  for(const d of data.devices){
    d.result=screen(d)
    if(d.result.minimum)console.log(d.code,d.result.reason,d.result.minimum.gap,d.result.below10.length)
    if(d.result.reason==='missing USB2 pins')delete d.pads
  }
  console.log(Object.entries(Object.groupBy(data.devices,x=>x.result.reason)).map(([k,v])=>[k,v.length]))
  writeFileSync(process.argv[3],JSON.stringify(data)+'\n')
}
