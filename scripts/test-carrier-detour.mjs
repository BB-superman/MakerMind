import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {scoreLayout} from '../runtime/mm/layout-score.mjs'
import assert from 'node:assert/strict'
// Input: generated right-button ThermoCarrier V2 directory. Only write to a fresh workspace.
const src=resolve(process.argv[2])
const work=mkdtempSync(resolve('local-data/repair18-'))
const build=(...args)=>execFileSync(process.execPath,[resolve("resources/easyeda/skills/easyeda-eprj3-skill/scripts/build.js"),...args],{encoding:'utf8',maxBuffer:10000000})
const read=f=>JSON.parse(readFileSync(join(work,f),'utf8'))
const geometry=JSON.parse(build('--design',join(src,'skeleton.json'),'--dir',join(work,'geom'),'--geometry'))
const design=JSON.parse(readFileSync(join(src,'design.json'),'utf8'))
design.pcb.tracks[0].points.shift()
assert.equal(design.pcb.tracks[1].net,'SDA')
design.pcb.tracks[1].points.splice(1,0,[350,360])
design.pcb.tracks.push({net:'SDA',layer:1,width:10,points:[[350,360],[210,360]]})
const score=await scoreLayout(design,geometry,work,AbortSignal.timeout(30000))
console.log(work,read('repair.json').attempts.map(a=>[a.strategy,a.expanded,a.blocked,a.path_mm]))
assert.equal(read('before-repair.json').pcb.tracks[0].points.length,2)
assert.equal(read('repair.json').applied,true)
assert.equal(score.copper.status,'checked')
assert.equal(read('repair.json').attempts.at(-1).strategy,'astar')
writeFileSync(join(work,'design.json'),JSON.stringify(design))
build('--design',join(work,'design.json'),'--dir',join(work,'ThermoCarrier.eprj3'),'--report',join(work,'build-report.json'),'--quiet')
const r=read('build-report.json')
console.log(r.drc.errors,r.drc.warnings,r.pcb.rats,r.netcheck.match)
assert.equal(r.pcb.rats,0)
assert.equal(r.drc.errors,0)
assert.equal(r.netcheck.match,true)

