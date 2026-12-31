import { useSyncExternalStore } from 'react'

export const MAKERMIND_LAYOUT_STORAGE_KEY = 'makermind.workbenchLayout.v1'
export const DESIGN_MIN_WIDTH = 340
export const DESIGN_MAX_WIDTH = 720
export const DESIGN_DEFAULT_WIDTH = 480
export const CHAT_MIN_WIDTH = 360
export const CHAT_MAX_WIDTH = 960
export const CHAT_DEFAULT_WIDTH = 520
export const INSPECTOR_MIN_HEIGHT = 140
export const INSPECTOR_DEFAULT_HEIGHT = 280

export type MakerMindWorkbenchLayout = {
  designWidth: number
  chatWidth: number
  designOpen: boolean
  chatOpen: boolean
  chatOnLeft: boolean
  inspectorHeight: number
  inspectorOpen: boolean
}

export const DEFAULT_MAKERMIND_WORKBENCH_LAYOUT: MakerMindWorkbenchLayout = {
  designWidth: DESIGN_DEFAULT_WIDTH,
  chatWidth: CHAT_DEFAULT_WIDTH,
  designOpen: true,
  chatOpen: true,
  chatOnLeft: true,
  inspectorHeight: INSPECTOR_DEFAULT_HEIGHT,
  inspectorOpen: true
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function clampDesignWidth(desired: number, available: number, chatOpen = true): number {
  if (!chatOpen) return Math.max(DESIGN_MIN_WIDTH, Math.round(available))
  const max = Math.max(
    DESIGN_MIN_WIDTH,
    Math.min(DESIGN_MAX_WIDTH, Math.floor(available - CHAT_MIN_WIDTH))
  )
  return clampNumber(desired, DESIGN_MIN_WIDTH, max)
}

export function clampInspectorHeight(desired: number, available: number): number {
  const max = Math.max(INSPECTOR_MIN_HEIGHT, Math.floor(available * 0.7))
  return clampNumber(desired, INSPECTOR_MIN_HEIGHT, max)
}

function normalizeLayout(value: unknown): MakerMindWorkbenchLayout {
  if (!value || typeof value !== 'object') return { ...DEFAULT_MAKERMIND_WORKBENCH_LAYOUT }
  const raw = value as Record<string, unknown>
  return {
    designWidth: clampNumber(
      typeof raw.designWidth === 'number' && Number.isFinite(raw.designWidth)
        ? raw.designWidth
        : DESIGN_DEFAULT_WIDTH,
      DESIGN_MIN_WIDTH,
      DESIGN_MAX_WIDTH
    ),
    chatWidth: clampNumber(
      typeof raw.chatWidth === 'number' && Number.isFinite(raw.chatWidth)
        ? raw.chatWidth
        : CHAT_DEFAULT_WIDTH,
      CHAT_MIN_WIDTH,
      CHAT_MAX_WIDTH
    ),
    designOpen: typeof raw.designOpen === 'boolean' ? raw.designOpen : true,
    chatOpen: raw.designOpen === false || raw.chatOpen !== false,
    chatOnLeft: typeof raw.chatOnLeft === 'boolean' ? raw.chatOnLeft : true,
    inspectorHeight: clampNumber(
      typeof raw.inspectorHeight === 'number' && Number.isFinite(raw.inspectorHeight)
        ? raw.inspectorHeight
        : INSPECTOR_DEFAULT_HEIGHT,
      INSPECTOR_MIN_HEIGHT,
      900
    ),
    inspectorOpen: typeof raw.inspectorOpen === 'boolean' ? raw.inspectorOpen : true
  }
}

let storageKey = MAKERMIND_LAYOUT_STORAGE_KEY

function readStoredLayout(): MakerMindWorkbenchLayout {
  try {
    const raw = window.localStorage.getItem(storageKey)
    return normalizeLayout(raw ? JSON.parse(raw) : null)
  } catch {
    return { ...DEFAULT_MAKERMIND_WORKBENCH_LAYOUT }
  }
}

let currentLayout =
  typeof window === 'undefined' ? { ...DEFAULT_MAKERMIND_WORKBENCH_LAYOUT } : readStoredLayout()
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function snapshot(): MakerMindWorkbenchLayout {
  return currentLayout
}

export function makerMindWorkbenchLayout(): MakerMindWorkbenchLayout {
  return currentLayout
}

export function selectProjectLayout(project?: { uuid?: string; path?: string }): void {
  const id = project?.uuid || project?.path
  const next = id ? `${MAKERMIND_LAYOUT_STORAGE_KEY}:${id}` : MAKERMIND_LAYOUT_STORAGE_KEY
  if (next === storageKey) {
    return
  }
  storageKey = next
  currentLayout = readStoredLayout()
  emit()
}

export function updateMakerMindWorkbenchLayout(
  patch: Partial<MakerMindWorkbenchLayout>
): MakerMindWorkbenchLayout {
  currentLayout = normalizeLayout({ ...currentLayout, ...patch })
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(currentLayout))
  } catch {}
  emit()
  return currentLayout
}

export function resetMakerMindWorkbenchLayoutForTests(
  layout = DEFAULT_MAKERMIND_WORKBENCH_LAYOUT
): void {
  storageKey = MAKERMIND_LAYOUT_STORAGE_KEY
  currentLayout = normalizeLayout(layout)
  emit()
}

export function useMakerMindWorkbenchLayout(): MakerMindWorkbenchLayout {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
