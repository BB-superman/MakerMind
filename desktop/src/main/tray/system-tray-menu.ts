import { translateMain } from '../i18n/main-i18n'
import { quitAndStopAllSessionsMenuText } from '../menu/app-menu-quit-item'
import type { MenuItemConstructorOptions as TrayMenuItem } from 'electron'
import type { SystemTrayOptions } from './system-tray'

// Tray/menu listeners lack IPC promise guards; contain action failures rather than throw fatally into main.
export function safeMenuAction(action: () => void): () => void {
  return () => {
    try {
      action()
    } catch (error) {
      console.error('[system-tray] menu action failed', error)
    }
  }
}

export function buildTrayMenu(opts: SystemTrayOptions, devLabel: string | null): TrayMenuItem[] {
  return [
    ...(devLabel
      ? ([
          // Label dev trays by worktree/branch to distinguish concurrent instances.
          { label: devLabel, enabled: false },
          { type: 'separator' }
        ] satisfies TrayMenuItem[])
      : []),
    {
      id: 'open',
      label: translateMain('makermind.tray.open', 'Open MakerMind'),
      click: safeMenuAction(() => opts.onOpen())
    },
    { type: 'separator' },
    ...(opts.onQuitAndStopAllSessions
      ? ([
          {
            id: 'quit-completely',
            ...quitAndStopAllSessionsMenuText(),
            click: safeMenuAction(opts.onQuitAndStopAllSessions)
          }
        ] satisfies TrayMenuItem[])
      : []),
    {
      id: 'quit',
      label: translateMain('tray.quit', 'Quit'),
      click: safeMenuAction(() => opts.onQuit())
    }
  ]
}
