// Only explicit engineering requirements are enforced as dimensional limits.
// Names identify review needs, never impedance, current or isolation ratings.
const earth=/^(?:[ADPS]?GND\d*|[AD]?VSS\w*|0V|EARTH|GROUND)(?:$|[_-])/i
export const power=/^(?:VCC|VDD|VBUS|VIN|VOUT|BAT|VBAT|[+]?[0-9]+V[0-9]*)(?:$|[_-])/i
const types=[
 ['usb',/^(?:USB[_-]?D[PNM+-]|D[PN+-])$/i,90,['pair','reference','series','impedance']],
 ['crystal',/XTAL|OSC[_-]?(?:IN|OUT|[12])|^X(IN|OUT)$/i,100,['maxLengthMm','keepout']],
 ['rf',/^(RF|ANT)(?:$|[_0-9])/i,99,['reference','keepout','impedance']],
 ['foc',/^(?:GATE|ISENSE|SHUNT|PHASE|[HL]IN)[_A-Z0-9]*$/i,96,['returnPath','currentA','minWidth']],
 ['dcdc',/^(?:SW|FB|LX|BOOT)(?:$|[_0-9])/i,94,['maxLengthMm','returnPath','keepout']],
 ['adc',/^(?:ADC|VREF|AIN)/i,87,['reference','keepout']],
 ['spi',/^(?:SPI\d*[_-]?)?(?:SCK|SCLK|MOSI|MISO|N?CS)\d*$/i,76,['reference','maxParallelMm']],
 ['i2c',/^(?:I2C\d*[_-]?)?(?:SCL|SDA)\d*$/i,56,['pullup','maxBranchMm','loadPf']],
 ['power',power,80,['currentA','minWidth','maxDropV','thermal']]
]
export function routePolicy(board,input={}){
 const planes=structuredClone(input.planes??{}),issues=[],jobs=[],groups=new Map()
 const padId=p=>p.id||p.ref+'.'+p.pin
 const report=(net,code,required,severity='unknown')=>issues.push({net,code,required,severity,source:'route-policy'})
 for(const pad of board.pads){
  if(!pad.net||/^(?:N\/?C|UNCONNECTED)(?:$|[_(-])/i.test(pad.net))continue
  if(!groups.has(pad.net))groups.set(pad.net,[])
  groups.get(pad.net).push(pad)
 }
 const grounds=new Set([...groups.keys()].filter(n=>earth.test(n)||input.groundNets?.includes(n)||
  input.supplies?.some(s=>s.returnNet===n)||input.netRules?.[n]?.kind==='ground'))
 const special=input.isolated||input.highCurrent||input.rf||input.analogGround||
  [...groups.keys()].some(n=>types[2][1].test(n)||types[3][1].test(n))||
  input.highSpeed?.length||input.differentialPairs?.length
 const groundJobs=[]
 for(const net of grounds){
  const pads=groups.get(net)
  const plan=planes[net]
  const candidates=pads.filter(p=>p.powerEntry||p.ref===input.powerEntryRef||
   board.parts?.some(q=>q.ref===p.ref&&q.powerEntry))
  const anchor=plan?.anchor??input.groundAnchors?.[net]??(candidates.length===1?padId(candidates[0]):null)
  const simple=grounds.size===1&&input.layers===2&&!special&&/^(GND|GROUND|0V)$/i.test(net)
  if(!plan&&!simple){report(net,'groundTopology','明确隔离、参考层与地铜区域','hard');continue}
  if(!anchor||pads.filter(p=>padId(p)===anchor).length!==1){
   report(net,'groundEntry','唯一供电入口地焊盘','hard');continue
  }
  const minNeck=plan?.minNeck??input.minNeck??input.minWidth
  const layers=plan?.layers??[1,2]
  if(!(minNeck>0)||!layers.length||layers.some(l=>!Number.isInteger(l)||l<1||l>input.layers)){
   report(net,'planeRules','地铜层和最小铜桥宽度','hard');continue
  }
  planes[net]={...plan,anchor,layers,minNeck}
  groundJobs.push({net,anchor,layers})
 }
 for(const net of Object.keys(planes))if(!groups.has(net))report(net,'planeMissing','网表中存在对应铜面网络','hard')
 for(const [net,pads] of groups){
  if(grounds.has(net)||Object.hasOwn(planes,net)||pads.length<2)continue
  const spec=input.netRules?.[net]??{}
  const pair=input.differentialPairs?.find(p=>p.p===net||p.n===net)
  const high=input.highSpeed?.find(h=>h.net===net)
  const supply=input.supplies?.find(s=>s.net===net)
  const declared=spec.kind??(supply||input.powerNets?.includes(net)?'power':null)
  const [kind,,rank,requirements]=types.find(([k,re])=>declared?k===declared:re.test(net))??['signal',null,30,[]]
  const width=Math.max(input.minWidth,input.minWidthByNet?.[net]??0,spec.minWidth??0)
  if(!Number.isFinite(width)||width<=0)report(net,'width','有效线宽','hard')
  const data={...supply,...high,minWidth:input.minWidthByNet?.[net],reference:high?.referenceNet,
   maxParallelMm:input.maxParallelMm,pair,impedance:board.impedance?.find(i=>i.net===net&&i.revision===board.revision&&i.source&&i.stackup),...spec}
  const missing=requirements.filter(k=>data[k]==null)
  if(missing.length)report(net,kind+'Review',missing)
  const priority=spec.priority??(pair?95:high?91:rank)
  const protectedNet=!!(pair||high||spec.protected||input.protectedNets?.includes(net)||priority>=85)
  jobs.push({net,pads,width,kind,priority,protectedNet,pair,spec})
 }
 // A unique name match is only a scheduling hint. It cannot supply stackup,
 // spacing or the explicit pair evidence required by usbReview.
 const hints=new Map()
 for(const j of jobs.filter(j=>j.kind==='usb')){
  const prefix=j.net.slice(0,-1).toUpperCase()
  if(!hints.has(prefix))hints.set(prefix,[])
  hints.get(prefix).push(j)
 }
 for(const group of hints.values()){
  if(group.length!==2||group.some(j=>j.pair))continue
  const p=group.find(j=>/[P+]$/i.test(j.net)),n=group.find(j=>/[NM-]$/i.test(j.net))
  if(p&&n)p.pair=n.pair={p:p.net,n:n.net,inferred:true}
 }
 for(const pair of input.differentialPairs??[])if(![pair.p,pair.n].every(n=>jobs.some(j=>j.net===n)))
  report(pair.p,'pairIncomplete',pair.n,'hard')
 const routingZones=[...(input.routeKeepouts??[])]
 for(const job of jobs){
  const z=job.spec.keepout
  if(z?.width&&z.height)routingZones.push({...z,allowNets:[job.net]})
 }
 const rules={...input,planes,routeKeepouts:routingZones,maxDiagonalMm:input.maxDiagonalMm??3,
  protectedNets:[...new Set([...(input.protectedNets??[]),...jobs.filter(j=>j.protectedNet).map(j=>j.net)])]}
 return {rules,jobs,groundJobs,issues}
}
