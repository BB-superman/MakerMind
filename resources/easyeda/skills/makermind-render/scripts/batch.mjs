import {readFile,realpath} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join,sep} from 'node:path'
import {createReadStream} from 'node:fs'

export async function verifyRender(dir){
  const root=await realpath(dir)
  const {files,views}=JSON.parse(await readFile(join(root,'run.json'),'utf8'))
  if(!views.length || !Object.keys(files).length)throw Error('渲染清单为空')
  const issues=[]
  for(const [name,hash] of Object.entries(files)){
    try{
      const path=await realpath(join(root,name))
      if(!path.startsWith(root+sep))throw Error('文件越界')
      const digest=createHash('sha256')
      for await(const chunk of createReadStream(path))digest.update(chunk)
      if(digest.digest('hex')!==hash)issues.push([name,'内容变化'])
    }catch(error){issues.push([name,error.message])}
  }
  for(const view of views)if(!files['images/'+view+'.png'])issues.push([view,'缺图'])
  return {views,files:Object.keys(files).length,issues}
}
