import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const read=k=>JSON.parse(readFileSync('docs/reports/'+k+'.json'))
const save=(k,v)=>writeFileSync('docs/reports/r1-'+k+'.json',JSON.stringify(v,null,2)+'\n')
const matrix=read('h3-matrix'),register=read('h2-register').records
const sources=read('h3-database').sources
const licenses=read('h2-licenses')
const all=['layout','route','audit','special'].flatMap(k=>read('r1-'+k))
const links=['generate','check','repair','entry','test']
const byId=new Map(all.map(x=>[x.id,x]))
assert.equal(all.length,426)
assert.equal(byId.size,426)
const original=new Map(register.map(r=>[r.id,r]))
const unique=new Set(),files=new Map(),trees=new Map()
function upstream(id){
 assert(!unique.has(id),id)
 unique.add(id)
 const r=original.get(id),s=r.source
 const {repo,commit,path,blob,lines}=s
 if(!trees.has(repo)){
  const t=JSON.parse(gunzipSync(readFileSync('local-data/h1-cache/'+repo.replace('/','--')+'.json.gz')))
  assert.equal(t.sha,commit)
  trees.set(repo,new Map(t.tree.map(f=>[f.path,f.sha])))
 }
 assert.equal(trees.get(repo).get(path),blob)
 const buf=gunzipSync(readFileSync('local-data/h2-text/'+blob))
 assert.equal(createHash(blob.length===64?'sha256':'sha1').update('blob '+buf.length+'\0').update(buf).digest('hex'),blob)
 if(s.type!=='归档案例'){
  const rows=buf.toString().split(/\r?\n/)
  for(const span of lines.split(',')){
   const [a,b=a]=span.split('-').map(k=>Number(k.slice(1)))
   assert(a>=1&&a<=b&&b<=rows.length&&rows.slice(a-1,b).join('').trim(),id)
  }
 }
 const l=licenses.find(l=>l.repo===repo&&l.commit===commit)
 return {id,...s,method:r.action,scope:r.scope,trigger:r.trigger,limit:r.limit,decision:r.decision,
  license:l?.license??'待核',reuse:s.type==='源码'?(l?.reuse??'有源码，许可未确认，禁止直接分发'):'该引文未提供可直接执行的源码'}
}
const units=matrix.units.map(u=>{
 const a=byId.get(u.id)
 assert(a?.gap&&a.verdict,u.id)
 const origins=u.ids.map(upstream)
 const states={retrieved:'固定提交及对象核对',read:'H2 静态研究，范围限引文',distilled:'记录已关联',decision:u.mode}
 for(const k of links){
  for(const loc of a[k]){
   const [path,n]=loc.split(':')
   if(!files.has(path))files.set(path,readFileSync(path,'utf8').split(/\r?\n/))
   assert(files.get(path)[+n-1]?.trim(),loc)
  }
  states[k]=a[k].length?(k==='test'?'测试源码，执行待证':k==='entry'?'局部调用，端到端待证':'有关联，范围见结论'):
   (['generate','repair'].includes(k)&&['人工复核','工程审计','Skill',...(k==='generate'?['评分器']:[])].includes(u.layer)?'非主责':'缺证')
 }
 states.coded=links.slice(0,3).some(k=>a[k].length)?'有相关实现，完整性待证':'缺证'
 states.effective='缺同条件对照'
 return {...a,layer:u.layer,title:u.title,name:u.name,conflict:u.conflict,exceptions:u.exceptions,verify:u.verify,origins,states,
   native:'尚无单策略原生验收',beforeAfter:null}
})
assert.equal(unique.size,436)
assert.equal(units.length,426)
assert.equal(matrix.held.length,105)
for(const u of matrix.held)assert(!unique.has(u.id)&&original.has(u.id)&&u.reason)
const priority='staystrongluo-eng nengjiazhi-stack v0id-byte spiderman991 zsy-smu Mouren-Lee LuweiLiao qiao-1f Xulijun180 tangspoon66 stelliakkk Jerry-LI-2026 WuXiaoMuer wujian47 ChengminLi aklofas'.split(' ')
const core=sources.filter(s=>['S','A'].includes(s.grade)||priority.includes(s.repo.split('/')[0])).map(s=>{
 const {repo,grade,commit,unique,decision,url}=s
 const matches=units.filter(u=>u.origins.some(r=>r.repo===repo))
 const held=matrix.held.filter(h=>original.get(h.id).source.repo===repo)
 if(repo==='stelliakkk/easyeda-pcb-skill'){
  const related=['MM-R-fe729f4376529aee','MM-K-b1d271be6337']
  assert(related.every(id=>byId.has(id)))
  return {repo,grade,commit,unique,decision,url,units:[],held,related,
   reference:'https://github.com/'+repo+'/blob/'+commit+'/skills/easyeda-pcb/SKILL.md#L49-L52',
   review:'同源限制不重复计票。保护锁定件、分阶段重铺及复查回流和孤岛。关联实现 runtime/mm/c3-pour.mjs:34 与 runtime/mm/board-evaluation.mjs:116，仍缺局部回流连续性与锁定联合回归。'}
 }
 return {repo,grade,commit,unique,decision,url,units:matches.map(u=>u.id),held,open:matches.map(u=>u.gap),
  review:matches.length?'按实施单元核查，未证明上游执行效果':'没有拟采用记录，需复核排除或新增映射'}
})
for(const owner of priority)assert(core.some(c=>c.repo.startsWith(owner+'/')),owner)
assert.equal(core.filter(c=>['S','A'].includes(c.grade)).length,39)
const tasks=units.map(u=>({id:u.id,task:u.gap,accept:u.verify,missing:links.filter(k=>u.states[k]==='缺证')}))
const counts=Object.fromEntries([...links,'coded'].map(k=>[k,units.filter(u=>k==='coded'?u.states.coded!=='缺证':u[k].length).length]))
save('core',core)
save('tasks',tasks)
save('units',{counts,units})
console.log({counts,core:core.length,withoutUnit:core.filter(c=>!c.units.length).map(c=>c.repo),sources:unique.size,units:units.length,files:files.size})
