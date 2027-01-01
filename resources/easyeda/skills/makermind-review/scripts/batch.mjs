import {basename} from 'node:path'
import {createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'

async function manifest(files){
  const index=new Map()
  for(const file of files){
    const name=basename(file)
    if(index.has(name))throw Error('文件名重复 '+name)
    const hash=createHash('sha256')
    for await(const chunk of createReadStream(file))hash.update(chunk)
    index.set(name,hash.digest('hex'))
  }
  return index
}

export async function compareFiles(before,after){
  const [a,b]=await Promise.all([manifest(before),manifest(after)])
  const added=[],removed=[],changed=[]
  for(const name of new Set([...a.keys(),...b.keys()])){
    if(!a.has(name))added.push(name)
    else if(!b.has(name))removed.push(name)
    else if(a.get(name)!==b.get(name))changed.push(name)
  }
  return {added,removed,changed}
}
