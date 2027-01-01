import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join,resolve,extname} from 'node:path'
import {existsSync,mkdirSync,readdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'

export async function renderBoard(folder,input,{quality='proof',gerber,side='top',signal}={}){
  const root=[process.env.MAKERMIND_ATLAS,resolve(import.meta.dirname,'../../../../../local-data/Atlas-Render'),
    resolve(import.meta.dirname,'../../../../../../Atlas-Render')].find(dir=>dir&&existsSync(join(dir,'atlas_render')))
  if(!root)throw Error('请安装 Atlas Render 并设置 MAKERMIND_ATLAS')
  const py=join(root,'.atlas','geo','Scripts','python.exe')
  const step=/^\.ste?p$/i.test(extname(input))
  if(!step && extname(input)!=='.json')throw Error('需要 PCB STEP 或 Gerber 任务 JSON')
  const out=join(folder,'文档','PCB渲染-'+randomUUID())
  mkdirSync(join(folder,'文档'),{recursive:true})
  const args=step?['step',resolve(input),'--offline','--side',side,...(gerber?['--gerber',resolve(gerber)]:[])]
    :['render',resolve(input),'--views','hero','flat']
  const run=async args=>promisify(execFile)(py,['-I','-B','-X','utf8','-m','atlas_render',...args],
    {cwd:root,windowsHide:true,timeout:1200000,maxBuffer:8388608,signal})
  await run([...args,'--quality',quality,'--out',out])
  if(!step)await run(['verify',out,'--job',resolve(input)])
  const files=readdirSync(out,{recursive:true})
  const images=files.filter(f=>f.endsWith('.png'))
  if(!images.length)throw Error('渲染没有返回图像')
  return {out,images,scenes:files.filter(f=>f.endsWith('.blend'))}
}
