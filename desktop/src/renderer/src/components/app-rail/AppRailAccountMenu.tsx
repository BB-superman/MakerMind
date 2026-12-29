import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { UserRound } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { cn } from '@/lib/class-names'
import { MakerMindProjectPickerDialog } from '@/components/onboarding/landing/MakerMindProjectPickerDialog'
import { useTranslate } from '@/i18n/use-translate'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type {
  HelpMenuController,
  SetupMilestones
} from '@/components/sidebar/chrome/help-menu-controller'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { APP_RAIL_ICON_STROKE_WIDTH, AppRailButton } from './AppRailButton'

const LazyAppRailAccountMenuContent = lazyWithRetry(
  () =>
    import('./AppRailAccountMenuContent').then((module) => ({
      default: module.AppRailAccountMenuContent
    })),
  { reloadKey: 'app-rail-account-menu-content' }
)

export type AppRailAccount = {
  name: string
  email: string | undefined
  initial: string
  avatarUrl?: string
}

export function appRailAccount(
  cloud: { displayName?: string; email?: string } | undefined,
  fallbackName: string
): AppRailAccount {
  const email = cloud?.email?.trim() || undefined
  const name = cloud?.displayName?.trim() || email || fallbackName
  const initial = (Array.from(name)[0] ?? '?').toLocaleUpperCase()
  return { name, email, initial }
}

/** MakerMind keeps the native rail button and opens its useful product actions from one menu. */
export function AppRailAccountMenu({
  help,
  milestones,
  settingsActive,
  onOpenSettings,
  tabStop
}: {
  help: HelpMenuController
  milestones: SetupMilestones | null
  settingsActive: boolean
  onOpenSettings: () => void
  tabStop: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const setupDescriptionId = useId()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const viewAtOpenRef = useRef<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [edaAccount, setEdaAccount] = useState<{
    available?: boolean
    loggedIn: boolean
    displayName?: string
    avatar?: string
  }>()
  const [avatarFailed, setAvatarFailed] = useState(false)
  const hasOpenedMenu = useLatchedOpen(menuOpen)
  const sidebarOpen = useAppStoreKey('sidebarOpen')
  const settingsLabel = t('auto.components.sidebar.SidebarSettingsHelpMenu.a428c25998', 'Settings')
  const refreshAccount = useCallback(async (force = false): Promise<void> => {
    if (!window.makerMind) return
    try {
      setEdaAccount(
        (await window.makerMind('eda-account', { force })) as {
          available?: boolean
          loggedIn: boolean
          displayName?: string
          avatar?: string
        }
      )
    } catch {
      setEdaAccount({ available: false, loggedIn: false })
    }
  }, [])
  useEffect(() => {
    void refreshAccount()
    return (
      window.makerMindOn?.('mm:account-updated', (payload: {
        available?: boolean
        loggedIn: boolean
        displayName?: string
        avatar?: string
      }) => {
        setEdaAccount(payload)
      }) || (() => {})
    )
  }, [refreshAccount])
  useEffect(() => {
    setAvatarFailed(false)
  }, [edaAccount?.avatar])
  const account: AppRailAccount | null = edaAccount?.loggedIn
    ? {
        ...appRailAccount({ displayName: edaAccount.displayName }, '嘉立创账号'),
        ...(!avatarFailed && edaAccount.avatar ? { avatarUrl: edaAccount.avatar } : {})
      }
    : null
  const accountLabel = account ? `嘉立创账号：${account.name}` : '嘉立创账号：未登录'

  return (
    <>
      <DropdownMenu
        modal={false}
        open={menuOpen}
        onOpenChange={(open) => {
          if (open) {
            viewAtOpenRef.current = useAppStore.getState().activeView
          }
          setMenuOpen(open)
          help.handleMenuOpenChange(open)
        }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <AppRailButton
                ref={triggerRef}
                itemId="account"
                label={accountLabel}
                aria-describedby={milestones ? setupDescriptionId : undefined}
                tile
                tabStop={tabStop}
                icon={
                  <span className="relative grid size-6 shrink-0 place-items-center">
                    {account?.avatarUrl ? (
                      <img
                        src={account.avatarUrl}
                        alt=""
                        draggable={false}
                        className="size-6 rounded-full object-cover"
                        onError={() => setAvatarFailed(true)}
                      />
                    ) : account ? (
                      <span className="grid size-6 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                        {account.initial}
                      </span>
                    ) : (
                      <span className="grid size-6 place-items-center rounded-full bg-muted text-muted-foreground">
                        <UserRound
                          size={14}
                          strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
                          aria-hidden
                        />
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute -bottom-0.5 -right-0.5 size-2 rounded-full border border-background',
                        account ? 'bg-status-success' : 'bg-muted-foreground/55'
                      )}
                    />
                  </span>
                }
              />
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={6}>{accountLabel}</TooltipContent>
        </Tooltip>
        {hasOpenedMenu ? (
          <React.Suspense fallback={null}>
            <LazyAppRailAccountMenuContent
              account={account}
              help={help}
              onRefreshAccount={refreshAccount}
              milestones={milestones}
              settingsActive={settingsActive}
              settingsLabel={settingsLabel}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => useAppStore.getState().setSidebarOpen(!sidebarOpen)}
              onOpenProjects={() => setProjectsOpen(true)}
              onOpenSettings={onOpenSettings}
              onRequestSignOut={() => {}}
              triggerRef={triggerRef}
              viewAtOpenRef={viewAtOpenRef}
            />
          </React.Suspense>
        ) : null}
      </DropdownMenu>
      <MakerMindProjectPickerDialog
        open={projectsOpen}
        onOpenChange={setProjectsOpen}
        onOpened={() => void refreshAccount(false)}
      />
      {milestones ? (
        <span id={setupDescriptionId} className="sr-only">
          {t(
            'auto.components.setup.guide.SetupGuideProgressRing.dac3a4724a',
            '{{value0}} of {{value1}} setup steps complete',
            { value0: milestones.done, value1: milestones.total }
          )}
        </span>
      ) : null}
    </>
  )
}
