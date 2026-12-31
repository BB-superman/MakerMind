import { useSyncExternalStore } from 'react'
import {
  ALL_TUI_AGENTS,
  TUI_AGENT_DISPLAY_NAMES
} from '../../../shared/agent-launch/catalog/tui-agent-display-names'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
export type QuickAgent = TuiAgent
const pinned: TuiAgent[] = ['pi', 'claude', 'codex', 'dsh']
export const quickAgents = [...pinned, ...ALL_TUI_AGENTS.filter((id) => !pinned.includes(id))]
export const quickAgentNames = {
  ...TUI_AGENT_DISPLAY_NAMES,
  pi: 'MakerMind',
  claude: 'Claude Code',
  dsh: 'DeepSeek Harness'
}
const key = 'makermind.local-chat-agent'
export function readQuickAgent(): QuickAgent {
  const value = localStorage.getItem(key)
  return quickAgents.find((id) => id === value) ?? 'pi'
}
export function setQuickAgent(id: QuickAgent) {
  localStorage.setItem(key, id)
  window.dispatchEvent(new Event(key))
}
function subscribe(notify: () => void) {
  window.addEventListener(key, notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener(key, notify)
    window.removeEventListener('storage', notify)
  }
}
export function useQuickAgent() {
  return useSyncExternalStore(subscribe, readQuickAgent)
}
