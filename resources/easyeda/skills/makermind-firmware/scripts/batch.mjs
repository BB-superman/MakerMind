import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'

export async function buildSummary(dir){
  const log=await readFile(join(dir,'build.log'),'utf8')
  const status=[...log.matchAll(/\[(SUCCESS|FAILED)\]/g)].at(-1)?.[1]
  const usage={}
  for(const [,key,used,max] of log.matchAll(/(RAM|Flash):.*?used (\d+) bytes from (\d+) bytes/g))
    usage[key]={used:Number(used),max:Number(max)}
  const artifacts={}
  for(const name of ['firmware.bin','firmware.elf']){
    try{
      const bytes=await readFile(join(dir,name))
      artifacts[name]={size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
    }catch(error){
      if(error.code!=='ENOENT')throw error
      artifacts[name]=null
    }
  }
  return {status:status??'unknown',usage,artifacts}
}
