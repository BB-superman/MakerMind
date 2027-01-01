import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {join} from 'node:path'
const choices={
  intensity:['standard','quick','deep'],snapshot:['approval','manual'],
  filenames:['both','original','label'],camera:['angled','front','top'],zoom:[1,0.5,2],
  units:[1,5,10,50,100,500],layer:[0.2,0.1,0.15,0.3],infill:[15,10,20,30,50,100],nozzle:[0.4,0.25,0.6,0.8]
}
let file
export function settings({key,next}={},folder){
  if(folder)file=join(folder,'engineering-settings.json')
  const target=file??(process.env.APPDATA&&join(process.env.APPDATA,'MakerMind','engineering-settings.json'))
  const saved=target && existsSync(target)?JSON.parse(readFileSync(target,'utf8')):{}
  const values=Object.fromEntries(Object.entries(choices).map(([k,list])=>[k,list.includes(saved[k])?saved[k]:list[0]]))
  if(key!==undefined){
    if(!Object.hasOwn(choices,key))throw Error('未知工程设置')
    const value=choices[key].find(option=>String(option)===String(next))
    if(value===undefined)throw Error('无效的选项')
    values[key]=value
    if(values.layer>values.nozzle*0.8)throw Error('请先降低层高，或选择更大的喷嘴')
    writeFileSync(file+'.tmp',JSON.stringify(values))
    renameSync(file+'.tmp',file)
  }
  return values
}
