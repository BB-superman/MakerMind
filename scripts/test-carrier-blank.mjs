import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {routeBlank,scoreLayout} from '../runtime/mm/layout-score.mjs'
import assert from 'node:assert/strict'
// Input: generated ThermoCarrier directory. Only write to a fresh workspace.
const src=resolve(process.argv[2])
const work=mkdtempSync(resolve('local-data/blank15-'))
const build=(...args)=>execFileSync(process.execPath,[resolve("resources/easyeda/skills/easyeda-eprj3-skill/scripts/build.js"),...args],{encoding:'utf8',maxBuffer:10000000})
const read=f=>JSON.parse(readFileSync(join(work,f),'utf8'))
const skeleton=JSON.parse(readFileSync(join(src,'skeleton.json'),'utf8'))
if(process.argv.includes('--reverse'))skeleton.pcb.place.J2[2]=180
if(process.argv.includes('--mirror')){
  for(const pos of Object.values(skeleton.pcb.place)){
    pos[0]=skeleton.board.width-pos[0]
    pos[2]=180-(pos[2]||0)
  }
}
writeFileSync(join(work,'skeleton.json'),JSON.stringify(skeleton))
const geometry=JSON.parse(build('--design',join(work,'skeleton.json'),'--dir',join(work,'geom'),'--geometry'))
const design=JSON.parse(readFileSync(join(src,'design.json'),'utf8'))
design.pcb.place=skeleton.pcb.place
design.pcb.tracks=[]
design.pcb.vias=[]
const signal=AbortSignal.timeout(30000)
const route=await routeBlank(design,geometry,work,signal)
console.log(work,route.report,route.reason)
assert.equal(route.complete,true)
design.pcb.tracks=route.tracks
design.pcb.vias=route.vias
console.log('vias',route.vias.length)
const score=await scoreLayout(design,geometry,work,signal)
assert.equal(score.status,'scored',score.reason)
console.log(score.cost,score.metrics.bends_acute_foldback_count)
assert.equal(score.copper.status,'checked')
assert.deepEqual(design.pcb.tracks,route.tracks)
writeFileSync(join(work,'design.json'),JSON.stringify(design))
build('--design',join(work,'design.json'),'--dir',join(work,'ThermoCarrier.eprj3'),'--report',join(work,'build-report.json'),'--quiet')
const r=read('build-report.json')
console.log(r.drc.errors,r.drc.warnings,r.pcb.rats,r.netcheck.match)
const pads=JSON.parse(execFileSync(process.execPath,[
  resolve("resources/easyeda/skills/easyeda-eprj3-skill/scripts/padcheck.js"),
  "--dir",join(work,"ThermoCarrier.eprj3"),"--json"],{encoding:"utf8"}))
assert.equal(pads.errors.length,0)
assert.equal(pads.counts.vias,route.vias.length)
assert.equal(r.drc.counts.vias,route.vias.length)
assert.equal(r.pcb.rats,0)
assert.equal(r.drc.errors,0)
assert.equal(r.netcheck.match,true)

