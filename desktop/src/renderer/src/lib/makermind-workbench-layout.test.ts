// @vitest-environment happy-dom

import { afterEach, expect, it } from 'vitest'
import {
  CHAT_MIN_WIDTH,
  DESIGN_DEFAULT_WIDTH,
  DESIGN_MAX_WIDTH,
  DESIGN_MIN_WIDTH,
  INSPECTOR_DEFAULT_HEIGHT,
  INSPECTOR_MIN_HEIGHT,
  MAKERMIND_LAYOUT_STORAGE_KEY,
  clampDesignWidth,
  clampInspectorHeight,
  makerMindWorkbenchLayout,
  resetMakerMindWorkbenchLayoutForTests,
  updateMakerMindWorkbenchLayout
} from './makermind-workbench-layout'

afterEach(() => {
  resetMakerMindWorkbenchLayoutForTests()
  window.localStorage.clear()
})

it('clamps column and inspector sizes to usable bounds', () => {
  expect(clampDesignWidth(480, 1400)).toBe(480)
  expect(clampDesignWidth(900, 1400)).toBe(DESIGN_MAX_WIDTH)
  expect(clampDesignWidth(700, 800)).toBe(800 - CHAT_MIN_WIDTH)
  expect(clampDesignWidth(100, 800)).toBe(DESIGN_MIN_WIDTH)
  expect(clampDesignWidth(700, 800, false)).toBe(800)
  expect(clampInspectorHeight(100, 600)).toBe(INSPECTOR_MIN_HEIGHT)
  expect(clampInspectorHeight(900, 600)).toBe(420)
})

it('persists width, collapse and inspector state without storing personal project data', () => {
  updateMakerMindWorkbenchLayout({
    designWidth: 610,
    chatOpen: false,
    inspectorHeight: 330,
    inspectorOpen: false
  })
  expect(makerMindWorkbenchLayout()).toMatchObject({
    designWidth: 610,
    designOpen: true,
    chatOpen: false,
    inspectorHeight: 330,
    inspectorOpen: false
  })
  const stored = JSON.parse(window.localStorage.getItem(MAKERMIND_LAYOUT_STORAGE_KEY) || '{}')
  expect(stored).toEqual(makerMindWorkbenchLayout())
  expect(JSON.stringify(stored)).not.toMatch(/project|path|token|key/i)
  updateMakerMindWorkbenchLayout({ designWidth: DESIGN_DEFAULT_WIDTH })
  expect(makerMindWorkbenchLayout().designWidth).toBe(DESIGN_DEFAULT_WIDTH)
  updateMakerMindWorkbenchLayout({ inspectorHeight: INSPECTOR_DEFAULT_HEIGHT })
  expect(makerMindWorkbenchLayout().inspectorHeight).toBe(INSPECTOR_DEFAULT_HEIGHT)
})
