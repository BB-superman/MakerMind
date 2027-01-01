import {capture} from '../../makermind-schematic/scripts/design.mjs'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {join} from 'node:path'

export async function capturePages(call,pages,dir){
  if(!pages.length || pages.some(id=>!id) || new Set(pages).size!==pages.length)throw Error('图页清单异常')
  await mkdir(dir,{recursive:true})
  const folder=await mkdtemp(join(dir,'capture-'))
  const files=[]
  let project
  for(const page of pages){
    const shot=await capture(call,page)
    project??=shot.project
    if(shot.project!==project || shot.page!==page || shot.result.errors.length)throw Error('采集异常 '+page+' '+folder)
    const file=join(folder,String(files.length+1)+'.json')
    await writeFile(file,JSON.stringify(shot),{flag:'wx'})
    files.push(file)
  }
  return {project,folder,files}
}
