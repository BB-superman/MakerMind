import React from 'react'
import { FolderOpen, LogIn, PanelLeftClose, PanelLeftOpen, RefreshCw, Settings } from 'lucide-react'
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
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onOpenProjects: () => void
  onRefreshAccount?: (force?: boolean) => void | Promise<void>
  onOpenSettings: () => void
  onRequestSignOut: () => void
  triggerRef: React.RefObject<HTMLButtonElement | null>
  viewAtOpenRef: React.RefObject<string | null>
}

export function AppRailAccountMenuContent({
  account,
  help,
  milestones,
  settingsActive,
  settingsLabel,
  sidebarOpen,
  onToggleSidebar,
  onOpenProjects,
  onRefreshAccount,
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
      <div className="flex items-center gap-2 px-2 py-2">
        <span
          className={
            account
              ? 'grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground'
              : 'grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground'
          }
        >
          {account?.avatarUrl ? (
            <img
              src={account.avatarUrl}
              alt=""
              draggable={false}
              className="size-8 rounded-full object-cover"
            />
          ) : account ? (
            account.initial
          ) : (
            <LogIn className="size-4" strokeWidth={1.75} aria-hidden />
          )}
        </span>
        <div className="min-w-0">
          <div className="truncate text-xs font-medium">
            {account?.name || '未登录嘉立创'}
          </div>
          <div className="mt-0.5 truncate text-2xs text-muted-foreground">
            {account ? '已登录 · 沿用嘉立创 EDA 桌面客户端' : '登录后同步个人工程'}
          </div>
        </div>
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => void onRefreshAccount?.(true)}>
        <RefreshCw className="size-3.5" />
        刷新账号状态
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onOpenProjects}>
        <FolderOpen className="size-3.5" />
        我的工程
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onToggleSidebar}>
        {sidebarOpen ? (
          <PanelLeftClose className="size-3.5" />
        ) : (
          <PanelLeftOpen className="size-3.5" />
        )}
        {sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={() => {
          const makerMind = window.makerMind
          if (!makerMind) {
            toast.error('MakerMind 本地服务不可用，请重启应用')
            return
          }
          void makerMind('login-eda')
            .then((result: { alreadyLoggedIn?: boolean; displayName?: string } | undefined) => {
              void onRefreshAccount?.()
              toast.success(
                result?.alreadyLoggedIn
                  ? `嘉立创 EDA 当前已登录${result.displayName ? `：${result.displayName}` : ''}`
                  : '已由嘉立创 EDA 桌面客户端打开登录窗口'
              )
            })
            .catch((error: unknown) => {
              const message = String(error).replace(/^.*Error: /, '')
              console.error('[MakerMind] Could not start EasyEDA login', message)
              toast.error(message)
            })
        }}
      >
        <LogIn className="size-3.5" />
        登录嘉立创账号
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
