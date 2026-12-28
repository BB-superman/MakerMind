// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest'
import { formatAgentTypeLabel } from '../../../../../shared/agent-status/presentation/agent-type-label'
import {
  defaultAgentChatLabel,
  makerMindAgentChatTitle
} from '../../../../../shared/agent-session/conversation-naming/agent-session-chat-label'
import { makerMindAgentName } from '../../../../../shared/makermind/makermind-runtime'
import { nativeChatEmptyStateCopy } from './NativeChatEmptyState'
import { resolveSessionOptionHarnessSwitch } from '../session/options/controls/NativeChatSessionOptionPickers'

const originalMakerMind = window.makerMind
const originalPiHome = process.env.MAKERMIND_PI_HOME

afterEach(() => {
  window.makerMind = originalMakerMind
  if (originalPiHome === undefined) {
    delete process.env.MAKERMIND_PI_HOME
  } else {
    process.env.MAKERMIND_PI_HOME = originalPiHome
  }
})

describe('MakerMind chat surface branding', () => {
  it('replaces the internal runtime name in labels, empty copy and errors', () => {
    window.makerMind = async () => undefined
    delete process.env.MAKERMIND_PI_HOME

    expect(formatAgentTypeLabel('pi')).toBe('MakerMind')
    expect(defaultAgentChatLabel('pi')).toBe('MakerMind 对话')
    expect(makerMindAgentChatTitle('pi', 'Pi Chat')).toBe('MakerMind 对话')
    expect(makerMindAgentChatTitle('pi', '电源网络检查')).toBe('电源网络检查')
    expect(makerMindAgentName('Pi')).toBe('MakerMind')
    expect(nativeChatEmptyStateCopy('empty', {}, 'pi')).toEqual({
      title: '开始与 MakerMind 对话',
      subtitle: '询问当前嘉立创工程，分析原理图、PCB 和硬件问题'
    })
  })

  it('uses the model picker without upstream coding-agent switching in MakerMind', () => {
    expect(resolveSessionOptionHarnessSwitch(true, true, { selectedAgent: 'pi' })).toBeNull()
    expect(resolveSessionOptionHarnessSwitch(false, true, { selectedAgent: 'codex' })).toEqual({
      selectedAgent: 'codex'
    })
  })

  it('preserves upstream labels outside the MakerMind shell', () => {
    window.makerMind = undefined
    delete process.env.MAKERMIND_PI_HOME

    expect(formatAgentTypeLabel('pi')).toBe('Pi')
    expect(defaultAgentChatLabel('pi')).toBe('Pi Chat')
    expect(makerMindAgentChatTitle('pi', 'Pi Chat')).toBe('Pi Chat')
  })
})
