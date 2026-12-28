// @vitest-environment happy-dom

import { expect, it } from 'vitest'
import {
  agentSurfaceSettingsUpdate,
  prepareSkippedOnboardingPreferences
} from './onboarding-flow-state'

it('keeps migrated and newly selected agent surfaces in chat mode', () => {
  const original = window.makerMind
  window.makerMind = async () => undefined
  try {
    expect(agentSurfaceSettingsUpdate({ agentDefaultSurface: 'terminal' }, 'terminal')).toEqual({
      agentDefaultSurface: 'chat'
    })
    expect(agentSurfaceSettingsUpdate({ agentDefaultSurface: 'chat' }, 'chat')).toEqual({})
  } finally {
    window.makerMind = original
  }
})

it("shows a settings write failure without Electron's IPC wrapper", async () => {
  const errors: (string | null)[] = []
  const applied = await prepareSkippedOnboardingPreferences({
    currentStepId: 'theme',
    lookBeforePreview: null,
    settingsTheme: 'dark',
    selectedAgent: null,
    agentSurface: 'terminal',
    settings: null,
    setTheme: () => {},
    applyTheme: () => {},
    updateSettings: async () => {
      throw new Error("Error invoking remote method 'settings:update': Error: EACCES")
    },
    setError: (message) => errors.push(message)
  })

  expect(applied).toBe(false)
  expect(errors).toEqual(['EACCES'])
})
