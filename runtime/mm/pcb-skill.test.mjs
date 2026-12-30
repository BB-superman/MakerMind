import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,mkdirSync,cpSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {hardwareSkillPrompt,inspectSkill,skillsDirectory} from './skills.mjs'
import {referencePrompt} from './circuit-references.mjs'

const id='makermind-hardware'
test('home wish retains circuit reference, preview boundary and layout guidance',()=>{
  const prompt=referencePrompt('做一个桌面温湿度计')
  for (const term of ['LOLIN','0x44','0.60.0-preview.1','[wish]','[H5]','需求卡','[H7]','只讨论模式']) assert.ok(prompt.includes(term),term)
  assert.ok(!prompt.includes('[H6]'))
  assert.match(referencePrompt('设计一块双层PCB'),/\[H6\].*实.*铺铜/)
  assert.equal(referencePrompt('什么是PCB？'),'')
  assert.equal(hardwareSkillPrompt('今天天气如何'),'')
})
test('project hints load selected PCB stages without leaking the full source register',()=>{
  const route=hardwareSkillPrompt('清线和过孔优化')
  assert.match(route,/\[H6\].*保护分支/)
  assert.doesNotMatch(route,/\[wish\]|\[H5\]|github.com/)
  const review=hardwareSkillPrompt('检查DRC')
  assert.match(review,/\[H4\].*原生 DRC/)
  assert.match(review,/\[H7\].*检查点/)
  assert.doesNotMatch(review,/\[H6\]/)
  assert.ok(hardwareSkillPrompt('PCB设计').length<1200)
})
test('all H4-H7 strategy units resolve to pinned references, not verified capabilities',()=>{
  const file=inspectSkill(id,'profiles/pcb.json')
  assert.equal(file.skill.status,'unverified')
  const {families}=JSON.parse(file.text)
  const {records,sources}=JSON.parse(inspectSkill(id,'provenance/pcb.json').text)
  const expected=JSON.parse(readFileSync(new URL('../../docs/reports/h3-matrix.json',import.meta.url),'utf8')).units
    .filter(u=>/^H[4-7]$/.test(u.target))
  const units=families.flatMap(f=>f.units)
  assert.deepEqual(units.map(x=>x.id).sort(),expected.map(x=>x.id).sort())
  assert.deepEqual(Object.keys(records).sort(),expected.flatMap(u=>u.ids).sort())
  for (const unit of units) for (const id of unit.ids) {
    const {source,path,lines}=records[id]
    assert.match(source,/@[a-f0-9]{40}$/)
    assert.ok(path&&lines&&sources[source].license)
  }
  assert.ok(Object.keys(sources).some(k=>k.startsWith('staystrongluo-eng/lceda-layout-skill@')))
})
test('runtime uses alternate installation path and reloads changed references without executing scripts',t=>{
  const root=mkdtempSync(join(tmpdir(),'mm pcb skill '))
  const old=process.env.MAKERMIND_SKILLS_DIR
  t.after(()=>{
    if (old===undefined) delete process.env.MAKERMIND_SKILLS_DIR
    else process.env.MAKERMIND_SKILLS_DIR=old
    rmSync(root,{recursive:true,force:true})
  })
  mkdirSync(join(root,'easyeda-eprj3-skill'))
  const original=join(skillsDirectory(),id)
  for (const f of ['SKILL.md','profiles/pcb.json','references/pcb.md']) cpSync(join(original,f),join(root,id,f))
  process.env.MAKERMIND_SKILLS_DIR=root
  assert.match(hardwareSkillPrompt('优化走线'),/45°/)
  const target=join(root,id,'references/pcb.md')
  writeFileSync(target,readFileSync(target,'utf8').replace('45°','测试标识'))
  assert.match(hardwareSkillPrompt('优化走线'),/测试标识/)
  writeFileSync(target,'')
  assert.match(hardwareSkillPrompt('优化走线'),/未加载/)
})
