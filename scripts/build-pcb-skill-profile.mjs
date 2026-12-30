// Regenerate offline from the frozen H2/H3 registers; no upstream code copied.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const repo=fileURLToPath(new URL('../',import.meta.url))
const read=name=>JSON.parse(readFileSync(join(repo,'docs/reports',name+'.json'),'utf8'))
const root=join(repo,'resources/easyeda/skills/makermind-hardware')
const write=(dir,data)=>{
  mkdirSync(join(root,dir),{recursive:true})
  writeFileSync(join(root,dir,'pcb.json'),JSON.stringify(data,null,2)+'\n')
}
const matrix=read('h3-matrix')
const units=matrix.units.filter(u=>/^H[4-7]$/.test(u.target))
const register=new Map(read('h2-register').records.map(r=>[r.id,r]))
const licenses=read('h2-licenses')
const trees=read('h1-trees')
const sources={},records={},families=[]
for (const u of units) {
  let f=families.find(f=>f.title===u.title)
  if (!f) {
    f={phase:u.target,title:u.title,conflict:u.conflict,units:[]}
    families.push(f)
  }
  f.units.push({id:u.id,name:u.name,layer:u.layer,ids:u.ids})
  for (const id of u.ids) {
    const {repo,commit,path,lines}=register.get(id).source
    const key=repo+'@'+commit
    if (!sources[key]) {
      const matches=r=>r.repo===repo && r.commit===commit
      const evidence=licenses.filter(matches)
      sources[key]={license:[...new Set(evidence.map(l=>l.license))].join(' / ')||'未核定',
        files:trees.find(matches)?.licenseFiles??[]}
    }
    records[id]={source:key,path,lines}
  }
}
write('profiles',{revision:'H7',priority:matrix.priority,hardConflict:matrix.hardConflict,families})
write('provenance',{revision:'H7',decision:'方法参考与独立实现。未分发上游源码。许可范围以文件和版本为准，未核定时禁止复制。',sources,records})
