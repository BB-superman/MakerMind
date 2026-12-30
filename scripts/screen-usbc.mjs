import {EasyEdaCliAdapter} from '../runtime/mm/eda.mjs'
import {lookupOnlineParts} from '../runtime/mm/online-parts.mjs'
import {writeFileSync} from 'node:fs'

async function readLibrary(eda,codes){
  function rows(source,type){
    return source.split(/\r?\n/).filter(line=>line.includes('||')&&JSON.parse(line.split('||')[0]).type===type)
      .map(line=>JSON.parse(line.slice(line.indexOf('||')+2).trim().replace(/\|$/,'')))
  }
  const devices=await eda.lib_Device.getByLcscIds(codes)
  return Promise.all(codes.map(async code=>{
    const d=devices.find(x=>x.otherProperty['Supplier Part']===code)
    const item={code}
    try{
      if(!d)throw Error('missing device')
      const {name,uuid,libraryUuid,symbolUuid,footprintUuid,footprintName}=d
      Object.assign(item,{name,uuid,libraryUuid,symbolUuid,footprintUuid,footprintName,description:d.otherProperty['LCSC Part Name']})
      const attrs=rows(await eda.lib_Symbol.getDocumentSource(symbolUuid,libraryUuid),'ATTR')
      item.pins=attrs.filter(a=>a.key==='Pin Number').map(a=>[a.value,attrs.find(b=>b.parentId===a.parentId&&b.key==='Pin Name')?.value])
      item.pads=rows(await eda.lib_Footprint.getDocumentSource(footprintUuid,libraryUuid),'PAD').map(p=>
        [p.num,p.centerX,p.centerY,p.layerId,p.padAngle,p.defaultPad,p.padOffsetX,p.padOffsetY,p.specialPad?.length])
    }catch(e){item.error=e.message}
    return item
  }))
}
const cli=new EasyEdaCliAdapter(process.env.MM_EDA_CLI)
const call=(fn,args)=>lookupOnlineParts(cli,'return await ('+fn.toString()+')(eda,__CLI__.args.items)',{items:args})
const keywords=process.argv.slice(2)
if(!keywords.length)keywords.push('TYPE-C 16P','TYPE-C 12P','TYPE-C 14P','TYPE-C 24P','TYPE-C DIP','TYPE-C 6P')
const ids=await call(async(eda,keywords)=>{
  const groups=await eda.lib_Device.batchSearchDevices({uid:'lcsc',queries:keywords.map(wd=>({wd,limit:20,offset:0}))})
  return groups.flatMap(g=>g.devices.map(d=>d.attributes?.['Supplier Part']).filter(x=>/^C\d+$/.test(x)))
},keywords)
const codes=[...new Set(['C165948',...ids])]
const data={date:new Date(),keywords,devices:[]}
for(let i=0;i<codes.length;i+=6){
  const batch=codes.slice(i,i+6)
  try{data.devices.push(...await call(readLibrary,batch))}
  catch(e){console.error(e.message);data.devices.push(...batch.map(code=>({code,error:'CLI batch failed'})))}
  console.log(data.devices.length,codes.length)
  writeFileSync('local-data/usb-screen.json',JSON.stringify(data))
}

