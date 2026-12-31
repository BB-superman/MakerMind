import test from 'node:test'
import assert from 'node:assert/strict'
import {agentGuidance, hardwareSkillPrompt} from './skills.mjs'

test('compare bundled design guidance with the original dispatch on identical requests', t => {
  const previous = process.env.MAKERMIND_DESIGN_SKILL
  t.after(() => {
    if (previous === undefined) delete process.env.MAKERMIND_DESIGN_SKILL
    else process.env.MAKERMIND_DESIGN_SKILL = previous
  })
  const cases = [
    ['原理图检查', '全部物理脚', false],
    ['替代料选型', '相近型号', false],
    ['PCB设计', '连续两轮自检', true],
    ['USB-C 出线失败', 'trapped', false],
    ['优化走线', '增量', true],
    ['检查DRC', 'passed:false', true],
    ['丝印整理', '极性', false]
  ]
  for (const [query, marker, legacyHit] of cases) {
    process.env.MAKERMIND_DESIGN_SKILL = 'legacy'
    assert.equal(Boolean(hardwareSkillPrompt(query)), legacyHit, query)
    process.env.MAKERMIND_DESIGN_SKILL = 'agent'
    const prompt = hardwareSkillPrompt(query)
    assert.ok(prompt.includes('easyeda-agent@1.28.0') && prompt.includes(marker), query)
    assert.doesNotMatch(prompt, /debug\.exec_js|easyeda apply|--apply/)
  }
  assert.doesNotMatch(agentGuidance(['H6'], {explicitTracks:true}), /双面铺铜/)
  assert.equal(hardwareSkillPrompt('什么是丝印？'), '')
})
