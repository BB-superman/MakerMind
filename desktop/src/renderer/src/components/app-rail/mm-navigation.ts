import { useSyncExternalStore } from 'react'
import { History, BookOpen } from 'lucide-react'
export const pages = [
  { id: 'mmChanges', label: '版本', icon: History },
  { id: 'mmModules', label: 'Skill', icon: BookOpen }
] as const
export type Page = (typeof pages)[number]['id'] | 'mmTasks'
type State = { page?: Page; action?: 'create' | 'import' | 'scan'; hidden: string[] }
const key = 'makermind.rail.v1'
function readHidden() {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || '[]')
    return pages
      .filter((p) => Array.isArray(ids) && ids.includes(p.id))
      .map((p) => p.id)
  } catch {
    return []
  }
}
let state: State = { hidden: readHidden() }
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function useNavigation() {
  return useSyncExternalStore(subscribe, () => state)
}
export function navigate(page?: Page, action?: State['action']) {
  state = { ...state, page, action }
  listeners.forEach((fn) => fn())
}
export function togglePage(id: Page) {
  const hidden = state.hidden.includes(id)
    ? state.hidden.filter((x) => x !== id)
    : [...state.hidden, id]
  state = { ...state, hidden }
  listeners.forEach((fn) => fn())
  try {
    localStorage.setItem(key, JSON.stringify(hidden))
  } catch {
    /* session only */
  }
}
