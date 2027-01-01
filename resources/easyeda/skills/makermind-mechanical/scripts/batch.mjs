import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'

export async function printInventory(dir){
  const files=await readdir(dir)
  const assemblies=[],parts=[],issues=[]
  for(const name of files){
    if(!/\.(stl|stp|step)$/i.test(name))continue
    const data=await readFile(join(dir,name))
    if(!/\.stl$/i.test(name)){
      if(data.subarray(0,32).toString().includes('ISO-10303-21') && data.subarray(-128).toString().includes('END-ISO-10303-21'))assemblies.push(name)
      else issues.push(name)
      continue
    }
    const count=data.length>=84?data.readUInt32LE(80):0
    const triangles=84+50*count===data.length?count:(data.toString().match(/facet\s+normal/gi)??[]).length
    if(!triangles)issues.push(name)
    parts.push({name,triangles})
  }
  const check=files.includes('check.json')?JSON.parse(await readFile(join(dir,'check.json'),'utf8')):null
  return {assemblies,parts,issues,intersections:check?.intersections??null}
}
