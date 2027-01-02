import {createReadStream,createWriteStream} from 'node:fs'
import {createGunzip} from 'node:zlib'
import {pipeline} from 'node:stream/promises'
import {join} from 'node:path'
import {cp,readFile,readdir,lstat} from 'node:fs/promises'

const catalog = {
  dew: {name:'晨露 Air', layers:2, board:'晨露.eprj3', idea:'制作一台可充电的桌面温湿度闹钟，带双闹钟、贪睡和低功耗显示。'},
  deck: {name:'MakerDeck Mini', layers:4, board:'键盘.eprj3', idea:'制作一台六键双旋钮无线宏键盘，支持办公、编程和剪辑模式。'}
}

export function productCase(id) {
  if (!Object.hasOwn(catalog,id)) throw Error('案例不存在')
  const root = join(process.resourcesPath ?? join(import.meta.dirname,'../../resources'),'product-cases',id)
  return {...catalog[id],root}
}

export async function browseCase(id) {
  const {root,name,layers,idea} = productCase(id)
  const files = (await readdir(root,{recursive:true,withFileTypes:true}))
    .filter(file => file.isFile()).map(file => join(file.parentPath,file.name).slice(root.length+1).replace(/\.step\.gz$/,'.step'))
  const image = await readFile(join(root,'文档','预览.png'))
  return {name,layers,idea,files,preview:'data:image/png;base64,'+image.toString('base64')}
}

export async function copyCase(id,workspace) {
  const {root,board} = productCase(id)
  for (const section of ['设计','文档','机械','固件']) {
    await cp(join(root,section),join(workspace,section),{
      recursive:true,force:false,errorOnExist:true,
      async filter(path) {
        if ((await lstat(path)).isSymbolicLink()) throw Error('案例含外部链接')
        return path !== join(root,'机械','DewAir.step.gz')
      }
    })
  }
  if(id==='dew'){
    await pipeline(createReadStream(join(root,'机械','DewAir.step.gz')),createGunzip(),
      createWriteStream(join(workspace,'机械','DewAir.step'),{flags:'wx'}))
  }
  return join(workspace,'设计',board)
}
