import {readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const cwd=fileURLToPath(new URL('../',import.meta.url))
const dir=join(cwd,'runtime','mm')
const installed=join(process.env.LOCALAPPDATA??'','Programs','Python','Python313','python.exe')
const python=process.env.MAKERMIND_PYTHON||(existsSync(installed)?installed:'python')
const env={...process.env}
if(!env.MM_C3_SOURCE){
 const source=join(cwd,'local-data','c3-placed-9io1bL')
 if(['design','geometry'].every(n=>existsSync(join(source,n+'.json'))))env.MM_C3_SOURCE=source
 else console.warn('缺少历史副本，C3 布局回归将跳过')
}
function run(command,args){
 const r=spawnSync(command,args,{cwd,env,stdio:'inherit',windowsHide:true})
 if(r.error)throw r.error
 if(r.status!==0)process.exit(r.status??1)
}
const tests=readdirSync(dir).filter(n=>n.endsWith('.test.mjs')&&
 /^(placement-|component-relations|mechanical-intent|loop-intent|engineering-intent|terminal-tree|route-|path-search|measure-|r2-geometry|board-evaluation|evaluation-v3|pcb-loop|recipe-pcb-loop|design-loop|pcb-repair)/.test(n))
run(process.execPath,['--test',...tests.map(n=>join(dir,n))])
for(const name of ['measure-copper','plan-copper','return-corridor'])
 run(python,['-I','-X','utf8',join(dir,name+'.test.py')])
