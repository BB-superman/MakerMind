export function pathDrops(result,amps){
  return result.paths.map(({net,source,sink,ohms})=>{
    if(!Number.isFinite(ohms) || ohms<0)throw Error('路径电阻异常 '+net)
    const current=amps[net]
    if(current!=null && (!Number.isFinite(current) || current<0))throw Error('负载电流异常 '+net)
    return {net,source,sink,ohms,mV:current==null?null:ohms*current*1000}
  })
}
