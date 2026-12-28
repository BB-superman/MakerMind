// @vitest-environment happy-dom

import { afterEach, expect, it } from 'vitest'
import type { AgentPickerEntry } from '../../../../shared/agent-launch/picker/agent-launch-picker'
import { makerMindChatEntries } from './makermind-chat-only'

const originalMakerMind = window.makerMind
afterEach(() => {
  window.makerMind = originalMakerMind
})

function entry(
  agent: AgentPickerEntry['agent'],
  surfaces: AgentPickerEntry['surfaces'],
  defaultSurface: AgentPickerEntry['defaultSurface']
): AgentPickerEntry {
  return {
    agent,
    label: agent,
    rows: [],
    surfaces,
    defaultSurface,
    terminal: {},
    structured: {},
    catalog: { origin: 'probe', fetchedAt: 1, models: [] }
  }
}

it('filters terminal-only agents and normalizes chat-capable agents for MakerMind', () => {
  window.makerMind = async () => undefined
  const result = makerMindChatEntries([
    entry('codex', ['chat', 'terminal'], 'terminal'),
    entry('claude', ['terminal'], 'terminal')
  ])
  expect(
    result.map(({ agent, surfaces, defaultSurface }) => ({ agent, surfaces, defaultSurface }))
  ).toEqual([{ agent: 'codex', surfaces: ['chat'], defaultSurface: 'chat' }])
})

it('preserves shared launch surfaces outside the MakerMind desktop shell', () => {
  window.makerMind = undefined
  const original = entry('codex', ['chat', 'terminal'], 'terminal')
  expect(makerMindChatEntries([original])).toEqual([original])
})
