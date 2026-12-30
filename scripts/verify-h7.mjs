import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import * as api from '../runtime/mm/design-loop.mjs'
const json=file=>JSON.parse(readFileSync(file))
const root='resources/easyeda/skills/makermind-hardware/'
const ids=['resolveStrategies','buildDesignConstraints','generateCandidates','evaluateCandidate',
 'diagnoseFailures','repairCandidate','compareCandidates','verifyNativeBoard','exportStrategyEvidence']
for(const id of ids)assert.equal(typeof api[id],'function',id)
const units=json('docs/reports/h3-matrix.json').units.filter(u=>/^H[4-7]$/.test(u.target))
const families=json(root+'profiles/pcb.json').families
assert.deepEqual(families.flatMap(f=>f.units.map(u=>u.id)).sort(),units.map(u=>u.id).sort())
for(const u of units)assert(u.mode&&u.layer&&u.verify.length&&u.conflict,u.id)
const tests=['evaluator-v2','board-evaluation','measure-placement','measure-process','measure-routing',
 ...['frames','graph','intent','pressure','refine','search','transform'].map(n=>'placement-'+n),
 'path-search','route-policy','route-cleanup','route-offline','design-loop','pcb-loop','pcb-review',
 'pcb-chat','pcb-skill','recipe-pcb-loop','c3-mm-adapter','c3-independent-route','c3-flow','native-netdiff']
const run=(bin,args)=>{
 const r=spawnSync(bin,args,{encoding:'utf8',windowsHide:true,timeout:180000,maxBuffer:8*1024*1024,
  env:{...process.env,MM_C3_SOURCE:''}})
 if(r.status!==0)throw Error(r.error?.message||r.stderr+' '+r.stdout.split('not ok ').slice(1).map(s=>s.slice(0,850)).join('\n'))
 return r.stdout+r.stderr
}
const tap=run(process.execPath,['--test','--test-reporter=tap',...tests.map(n=>'runtime/mm/'+n+'.test.mjs')])
for(const field of ['fail','skipped','todo','cancelled'])assert(tap.includes('# '+field+' 0\n'))
const passed=Array.from(tap.matchAll(/^ok \d+ - (.+)$/gm),m=>m[1].trim())
const py=join(process.env.LOCALAPPDATA??'','Programs','Python','Python313','python.exe')
const python=['measure-copper','plan-copper'].flatMap(n=>{
 const s=run(process.env.MAKERMIND_PYTHON??(existsSync(py)?py:'python'),['-I','-X','utf8','runtime/mm/'+n+'.test.py','-v'])
 assert(!s.includes('skipped')&&s.includes('OK'))
 return Array.from(s.matchAll(/^(test_\w+) .*?\.\.\. ok$/gm),m=>m[1])
})
const matrix=json('docs/reports/h4-results.json').matrix
for(const rule of matrix)for(const field of ['normal','violation','boundary','missing','gaming'])
 assert([...passed,...python].includes(rule[field]),rule.rule+' '+field)
const files=[...tests.map(t=>'runtime/mm/'+t+'.test.mjs'),
 ...['pcb-loop','pcb-repair','pcb-review','design-loop','placement-search','route-tree','route-offline',
 'path-search','route-policy','route-cleanup','board-evaluation','model','wish','carrier','skills','review',
 'mutation','recipe-pcb-loop','c3-mm-adapter','c3-build-pcb','c3-saved-copper','c3-independent-route',
 'c3-flow','route-c3-copy','review-c3-routing'].map(t=>'runtime/mm/'+t+'.mjs'),
 ...['measure-copper','plan-copper','c3-saved-copper'].map(t=>'runtime/mm/'+t+'.py'),
 ...['profiles/pcb.json','provenance/pcb.json','references/pcb.md','SKILL.md','scripts/whole-board.mjs',
 'scripts/measure-placement.mjs','scripts/measure-process.mjs','scripts/measure-routing.mjs'].map(t=>root+t)]
const digests=Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f,'utf8').replaceAll('\r\n','\n')).digest('hex')]))
const summary={offline:true,productionEligible:false,interfaces:ids,families:families.length,
 decisions:units.length,h4Rules:matrix.length,node:passed.length,python:python.length}
console.log(summary)
if(process.argv.includes('--record')){
 assert.equal(json('docs/reports/hardware-stage.json').stage,'H7')
 writeFileSync('docs/reports/h7-results.json',JSON.stringify({summary,passed,python,digests},null,2)+'\n')
}
