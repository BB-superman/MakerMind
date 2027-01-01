import test from 'node:test'
import assert from 'node:assert/strict'
import {agentGuidance, hardwareSkillPrompt} from './skills.mjs'

test('use bundled EasyEDA guidance even when an old profile selects legacy', t => {
  const previous = process.env.MAKERMIND_DESIGN_SKILL
  t.after(() => {
    if (previous === undefined) delete process.env.MAKERMIND_DESIGN_SKILL
    else process.env.MAKERMIND_DESIGN_SKILL = previous
  })
  const cases = [
    ['原理图检查', '全部物理脚'],
    ['替代料选型', '相近型号'],
    ['PCB设计', '连续两轮自检'],
    ['USB-C 出线失败', 'trapped'],
    ['优化走线', '增量'],
    ['检查DRC', 'passed:false'],
    ['丝印整理', '极性']
  ]
  for (const [query, marker] of cases) {
    process.env.MAKERMIND_DESIGN_SKILL = 'legacy'
    const previousProfile = hardwareSkillPrompt(query)
    process.env.MAKERMIND_DESIGN_SKILL = 'agent'
    const prompt = hardwareSkillPrompt(query)
    assert.equal(previousProfile, prompt, query)
    assert.ok(prompt.includes('MakerMind · 设计指导') && prompt.includes(marker), query)
    assert.doesNotMatch(prompt, /debug\.exec_js|easyeda apply|--apply/)
  }
  assert.doesNotMatch(agentGuidance(['H6'], {explicitTracks:true}), /双面铺铜/)
  assert.equal(hardwareSkillPrompt('什么是丝印？'), '')
})
