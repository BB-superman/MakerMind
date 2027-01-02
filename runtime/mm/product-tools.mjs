import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,symlink,unlink,rmdir,cp,rm,readdir,readFile,writeFile,rename,lstat} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {discoverPlatformio} from './cross-domain.mjs'

export async function buildFirmware(folder,environment){
  if(!/^[a-zA-Z0-9_][\w.-]*$/.test(environment)) throw Error('请检查 PlatformIO 环境名')
  const pio=discoverPlatformio()
  if(!pio.available)throw Error('本机未找到 PlatformIO')
  const source=join(folder,'固件')
  const work=await mkdtemp(join(tmpdir(),'MakerMind-'))
  let toolLink
  try{
    const core=pio.env?.PLATFORMIO_CORE_DIR
    if(process.platform==='win32' && pio.source==='bundled' && core && /[^\x00-\x7f]/.test(core)){
      // GCC cannot resolve a non-ASCII toolchain path on some Windows installations.
      const alias=await mkdtemp(join(tmpdir(),'MakerMindTools-'))
      toolLink=join(alias,'pio')
      await symlink(core,toolLink,'junction')
      pio.env.PLATFORMIO_CORE_DIR=toolLink
      pio.path=join(toolLink,'python3','python.exe')
    }
    for(const name of await readdir(source)){
      if(name==='.pio'||/\.(elf|bin|hex)$/.test(name))continue
      await cp(join(source,name),join(work,name),{recursive:true})
    }
    const {stdout,stderr}=await promisify(execFile)(pio.path,[...(pio.args ?? []),'run','-e',environment],{
      env:{...process.env,...pio.env},cwd:work,windowsHide:true,timeout:600000,maxBuffer:16*1024*1024})
    const dir=join(work,'.pio','build',environment)
    const files=(await readdir(dir)).filter(name=>/\.(elf|bin|hex)$/.test(name))
    if(!files.includes('firmware.elf')||!files.some(name=>/^firmware\.(bin|hex)$/.test(name)))
      throw Error('缺少可执行文件或烧录镜像')
    for(const name of files){
      const temp=join(source,'.'+randomUUID())
      await cp(join(dir,name),temp)
      await rename(temp,join(source,name))
    }
    await writeFile(join(source,'build.log'),stdout+stderr)
    return files
  }finally{
    await rm(work,{recursive:true,force:true})
    if(toolLink){
      const link=await lstat(toolLink).catch(()=>null)
      if(link?.isSymbolicLink())await unlink(toolLink)
      await rmdir(join(toolLink,'..'))
    }
  }
}

export async function productReport(folder,title){
  if(!['固件开发','结构设计','综合验证'].includes(title))throw Error('未知成果')
  const file=join(folder,'文档',title+'.md')
  if(!(await lstat(file)).isFile())throw Error('请保存项目报告')
  const detail=await readFile(file,'utf8')
  if(!detail.trim())throw Error('缺少报告正文')
  const images=[]
  for(const [,name] of detail.matchAll(/^!\[.*?\]\(([^)]+\.png)\)$/gm)){
    if(basename(name)!==name || /[:\\/]/.test(name))continue
    const path=join(folder,'文档',name)
    const info=await lstat(path)
    if(info.isFile() && info.size<2000000 && images.length<4)
      images.push('data:image/png;base64,'+(await readFile(path)).toString('base64'))
  }
  return {detail:detail.replace(/^!\[.*?\]\(.+?\.png\)$/gm,''),images}
}
