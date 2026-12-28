import type { KeybindingActionId } from '../../../../../shared/keybindings/types'

const MAKERMIND_SHORTCUT_ACTION_IDS = new Set<KeybindingActionId>([
  'app.settings',
  'sidebar.left.toggle',
  'zoom.in',
  'zoom.out',
  'zoom.reset',
  'tab.close',
  'tab.rename',
  'tab.reopenClosed',
  'tab.nextSameType',
  'tab.previousSameType',
  'tab.nextAllTypes',
  'tab.previousAllTypes',
  'tab.previousRecent',
  'tab.selectByIndex',
  'tab.moveLeft',
  'tab.moveRight',
  'chat.find',
  'page.search',
  'settings.search'
])

export function isMakerMindShortcutAction(actionId: KeybindingActionId): boolean {
  return MAKERMIND_SHORTCUT_ACTION_IDS.has(actionId)
}
