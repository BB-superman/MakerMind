import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const file='docs/reports/r0-baseline.json',vault='local-data/r0-objects/'
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=f=>JSON.parse(readFileSync(f))
const root='local-data/Live-H7-XhSuaU/'
const native=(name,size,folder)=>({name,size,files:['local-data/'+folder+'/C3Climate.eprj3/pcb/PCB1.epcb2']})
const samples=[
 native('早期预览',[55.88,43.18],'Preview-4-open-de4JP1'),
 native('第一版紧凑布局',[40.64,34.29],'Preview-GND-JUvi0m'),
 native('四孔布局',[40.64,34.29],'Live-Mount-XhSuaU'),
 native('第二版紧凑布局',[34,28],'Live-34x28-XhSuaU'),
 native('AI 辅助布局',[32.2,27.7],'Live-32.2x27.7-review'),
 {name:'自动组合布局（离线）',size:[32.2,27.7],files:[root+'auto-32.2-27.7.json',root+'frame-review.json']}
]
const cases=read('docs/reports/r0-cases.json')
const strategies=read('docs/reports/h2-register.json').records
assert.equal(cases.length,18)
for(const [i,c] of cases.entries()){
 assert.equal(c.id,'F'+String(i+1).padStart(3,'0'))
 assert.ok(c.inputs.length&&c.inputs.every(k=>samples[k-1]))
 assert.ok(strategies.some(r=>r.id===c.method),c.id)
 for(const key of ['issue','cause','repair','regression','result'])assert.ok(c[key]?.trim(),c.id)
}
if(process.argv.includes('--freeze')){
 mkdirSync(vault,{recursive:true})
 const objects={}
 function pin(path){
  const bytes=readFileSync(path),hash=sha(bytes)
  if(!existsSync(vault+hash))writeFileSync(vault+hash,gzipSync(bytes),{flag:'wx'})
  objects[path]=hash
 }
 for(const s of samples){
  const [path]=s.files
  if(path.endsWith('epcb2')){
   const dir=path.split('/pcb/')[0]
   for(const f of readdirSync(dir,{recursive:true}).map(f=>f.replaceAll('\\','/')).sort()){
    if(!f.startsWith('.tmp')&&/\.(eprj3|epcb2|esch2)$/.test(f)&&dir+'/'+f!==path)s.files.push(dir+'/'+f)
   }
   const diag=dir+'/../diagnostic.json'
   if(existsSync(diag))s.files.push(diag.replace('C3Climate.eprj3/../',''))
  }
  s.files.forEach(pin)
 }
 for(const f of ['h0-baseline','h7-preview','h3-matrix','h2-register','pcb-climate-diagnostic'])pin('docs/reports/'+f+'.json')
 for(const f of ['design','geometry','placement'])pin('local-data/c3-placed-9io1bL/'+f+'.json')
 for(const f of ['runtime/mm/c3-frame-search.mjs','runtime/mm/c3-build-pcb.mjs','scripts/check-climate-placement.mjs','runtime/mm/path-search.mjs','runtime/mm/path-search.test.mjs','runtime/mm/route-cleanup.mjs','resources/easyeda/skills/makermind-hardware/scripts/measure-routing.mjs'])pin(f)
 const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
 writeFileSync(file,JSON.stringify({commit,skill:'0.60.0-preview.1',nativeAccepted:false,samples,objects},null,2)+'\n',{flag:'wx'})
}
const baseline=read(file)
assert.equal(baseline.samples.length,6)
for(const [path,hash] of Object.entries(baseline.objects)){
 assert.equal(sha(gunzipSync(readFileSync(vault+hash))),hash,path)
 if(path.includes('.eprj3/')||path.startsWith('docs/'))assert.equal(sha(readFileSync(path)),hash,path)
}
for(const b of read('docs/reports/h0-baseline.json').boards.slice(0,2))
 assert.equal(baseline.objects[b.folder+'/C3Climate.eprj3/pcb/PCB1.epcb2'],b.sha256)
console.log('R0',baseline.samples.length,'samples',cases.length,'cases',Object.keys(baseline.objects).length,'verified files')
