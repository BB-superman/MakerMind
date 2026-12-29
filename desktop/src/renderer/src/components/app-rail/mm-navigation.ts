import { useSyncExternalStore } from 'react'
import { MessageSquare, GitCompare, ListChecks, ClipboardCheck, Blocks, NotebookText } from 'lucide-react'
export const pages = [
  { id: 'mmChats', label: '对话', icon: MessageSquare },
  { id: 'mmRequirements', label: '需求', icon: NotebookText },
  { id: 'mmChanges', label: '变更', icon: GitCompare },
  { id: 'mmTasks', label: '任务', icon: ListChecks },
  { id: 'mmReview', label: '检查', icon: ClipboardCheck },
  { id: 'mmModules', label: '模块', icon: Blocks }
] as const
export type Page = (typeof pages)[number]['id']
type State = { page?: Page; action?: 'create' | 'import' | 'scan'; hidden: string[] }
const key = 'makermind.rail.v1'
function readHidden() {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || '[]')
    return pages
      .slice(1)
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
  if (id === 'mmChats') return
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
