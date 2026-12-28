import React from 'react'
import { LogIn, Settings } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { useOptionalShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut
} from '@/components/ui/dropdown-menu'
import {
  MilestonesMenuItem,
  type HelpMenuController,
  type SetupMilestones
} from '@/components/sidebar/chrome/help-menu-controller'
import { refocusTriggerIfFocusLost } from './app-rail-menu-focus'
import type { AppRailAccount } from './AppRailAccountMenu'

export type AppRailAccountMenuContentProps = {
  account: AppRailAccount | null
  help: HelpMenuController
  milestones: SetupMilestones | null
  settingsActive: boolean
  settingsLabel: string
  onOpenSettings: () => void
  onRequestSignOut: () => void
  triggerRef: React.RefObject<HTMLButtonElement | null>
  viewAtOpenRef: React.RefObject<string | null>
}

export function AppRailAccountMenuContent({
  help,
  milestones,
  settingsActive,
  settingsLabel,
  onOpenSettings,
  triggerRef,
  viewAtOpenRef
}: AppRailAccountMenuContentProps): React.JSX.Element {
  const settingsShortcut = useOptionalShortcutLabel('app.settings')

  return (
    <DropdownMenuContent
      side="right"
      align="end"
      sideOffset={8}
      className="w-56"
      onCloseAutoFocus={(event) => {
        if (
          useAppStore.getState().activeView === 'settings' &&
          viewAtOpenRef.current !== 'settings'
        ) {
          event.preventDefault()
        }
        refocusTriggerIfFocusLost(triggerRef.current)
      }}
    >
      <DropdownMenuItem
        onSelect={() => {
          const makerMind = window.makerMind
          if (!makerMind) {
            toast.error('MakerMind 本地服务不可用，请重启应用')
            return
          }
          void makerMind('login-eda')
            .then((result: { alreadyLoggedIn?: boolean; displayName?: string } | undefined) =>
              toast.success(
                result?.alreadyLoggedIn
                  ? `嘉立创 EDA 当前已登录${result.displayName ? `：${result.displayName}` : ''}`
                  : '已由嘉立创 EDA 桌面客户端打开登录窗口'
              )
            )
            .catch((error: unknown) => {
              const message = String(error).replace(/^.*Error: /, '')
              console.error('[MakerMind] Could not start EasyEDA login', message)
              toast.error(message)
            })
        }}
      >
        <LogIn className="size-3.5" />
        登录
      </DropdownMenuItem>
      {milestones ? <MilestonesMenuItem milestones={milestones} progress="badge" /> : null}
      <DropdownMenuItem
        onSelect={onOpenSettings}
        aria-current={settingsActive ? 'page' : undefined}
      >
        <Settings className="size-3.5" />
        {settingsLabel}
        {settingsShortcut ? <DropdownMenuShortcut>{settingsShortcut}</DropdownMenuShortcut> : null}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {help.items}
    </DropdownMenuContent>
  )
}
