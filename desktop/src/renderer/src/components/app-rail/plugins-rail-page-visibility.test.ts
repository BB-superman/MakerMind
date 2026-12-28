// @vitest-environment happy-dom

import { expect, it } from 'vitest'
import { sanitizeHydratedActiveView } from '@/store/slices/ui/ui-slice-hydration-sanitizers'
import { isRailDestinationShown } from './app-rail-destinations'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'

it('restores only the MakerMind workspace and settings shells', () => {
  expect(sanitizeHydratedActiveView('plugins', true)).toBe('terminal')
  expect(sanitizeHydratedActiveView('plugins', false)).toBe('terminal')
  expect(sanitizeHydratedActiveView('automations', false)).toBe('terminal')
  expect(sanitizeHydratedActiveView('terminal', true)).toBe('terminal')
  expect(sanitizeHydratedActiveView('settings', false)).toBe('settings')
  expect(sanitizeHydratedActiveView('settings', true)).toBe('terminal')
})

it('hides product destinations only in MakerMind and preserves shared app behavior', () => {
  const previousBridge = window.makerMind
  const settings = getDefaultSettings('/tmp/makermind-test')
  try {
    window.makerMind = async () => undefined
    expect(isRailDestinationShown({ settings }, 'tasks')).toBe(false)

    window.makerMind = undefined
    expect(isRailDestinationShown({ settings }, 'tasks')).toBe(true)
  } finally {
    window.makerMind = previousBridge
  }
})
