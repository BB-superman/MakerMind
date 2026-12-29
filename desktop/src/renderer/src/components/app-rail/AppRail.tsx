import { appStoreActions } from '@/store/actions'
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Blocks,
  BookOpen,
  CalendarClock,
  Files,
  Layers,
  List,
  PanelLeftDashed,
  Settings,
  Smartphone
} from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import { useHelpMenuController } from '@/components/sidebar/chrome/help-menu-controller'
import { useSetupGuideProgressSnapshot } from '@/components/setup-guide/setup-guide-progress-snapshot'
import { nextAppRailFocusIndex } from './app-rail-roving-focus'
import { WORKSPACE_LIST_REGION_ID, selectAppRailAutoHide } from './app-rail-layout'
import { AppRailFrame } from './AppRailFrame'
import { trackAppRailAutoHideToggled } from './app-rail-telemetry'
import { pages, useNavigation, navigate, togglePage, type Page } from './mm-navigation'
import { returnToTerminalView, activateListRailItem, navigateFromRail } from './app-rail-navigation'
import {
  decodeRailListState,
  selectRailListState,
  selectRevealCurrentShown
} from './app-rail-list-state'
import { ActivityRailButton } from './ActivityRailButton'
import { RevealCurrentRailButton } from './RevealCurrentRailButton'
import { WorkspaceBoardRailButton } from './WorkspaceBoardRailButton'
import { isWorkspaceBoardAvailable } from '../../../../shared/settings/workspace-board-availability'
import {
  APP_RAIL_ICON_SIZE,
  APP_RAIL_ICON_STROKE_WIDTH,
  APP_RAIL_ITEM_ATTRIBUTE,
  AppRailButton,
  RailItem,
  isAppRailItemId,
  type AppRailItemId
} from './AppRailButton'
import { AppRailMoreMenu, useAppRailSlotCapacity } from './AppRailMoreMenu'
import { AppRailCustomizeMenu, type AppRailCustomizeRow } from './AppRailCustomizeMenu'
import { AppRailAccountMenu } from './AppRailAccountMenu'
import { partitionAppRail } from './app-rail-overflow'
import { railItemOwningFocus } from './app-rail-focus-ownership'
import { useWorkspaceListRegionPresent } from './workspace-list-region-presence'
import {
  APP_RAIL_DESTINATION_IDS,
  activateRailDestination,
  selectCurrentRailDestination,
  selectShownRailDestinationsKey,
  setRailDestinationShown,
  shownRailDestinationsFromKey,
  type AppRailDestinationId
} from './app-rail-destinations'
import { getTitlebarSidebarToggle } from '@/app-shell/chrome/titlebar-sidebar-toggle-ref'
import { isMakerMindChatOnly } from '@/lib/makermind-product-policy'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

/** Icon-only app navigation below the left titlebar; one tab stop, arrow keys move within it. */
export function AppRail({
  listVisible,
  style
}: {
  listVisible: boolean
  style?: React.CSSProperties
}): React.JSX.Element {
  const t = useTranslate()
  const railListState = useAppStore(selectRailListState)
  const {
    workspacesActive,
    activityActive,
    listShowsWorkspaces,
    activityInbox: configuredActivityInbox
  } = decodeRailListState(railListState)
  const activityInbox = configuredActivityInbox && !isMakerMindChatOnly()
  const activityRailActive = activityInbox && activityActive
  const settingsActive = useAppStoreKey('activeView', (activeView) => activeView === 'settings')
  const settingsLabel = t('auto.components.sidebar.SidebarSettingsHelpMenu.a428c25998', 'Settings')
  const workspaceBoardAvailable = useAppStoreKey('settings', (settings) =>
    isWorkspaceBoardAvailable(settings)
  )
  const autoHide = useAppStore(selectAppRailAutoHide)
  const shownDestinationsKey = useAppStore(selectShownRailDestinationsKey)
  const currentDestination = useAppStore(selectCurrentRailDestination)
  const listRegionPresent = useWorkspaceListRegionPresent()
  const setupProgress = useSetupGuideProgressSnapshot()
  // The account menu's Milestones row and ring read the app-wide setup reading; the rail runs no setup checks itself.
  const setupMilestones = useMemo(
    () =>
      setupProgress?.ready && setupProgress.done < setupProgress.total
        ? { done: setupProgress.done, total: setupProgress.total }
        : null,
    [setupProgress]
  )
  const [makerMindMilestones, setMakerMindMilestones] = useState<{
    done: number
    total: number
  } | null>(null)
  useEffect(() => {
    if (!isMakerMindChatOnly() || !window.makerMind) {
      setMakerMindMilestones(null)
      return
    }
    let stale = false
    const refresh = (): void => {
      void window
        .makerMind?.('rail-status')
        .then((status) => {
          if (stale) {
            return
          }
          const value = status as {
            modelCount?: number
            selected?: string
            project?: string
          }
          const done = [
            (value.modelCount ?? 0) > 0,
            Boolean(value.selected),
            Boolean(value.project)
          ].filter(Boolean).length
          setMakerMindMilestones({ done, total: 3 })
        })
        .catch(() => {
          if (!stale) {
            setMakerMindMilestones(null)
          }
        })
    }
    refresh()
    const off = window.makerMindOn?.('mm:rail-status-changed', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      stale = true
      off?.()
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const milestones = isMakerMindChatOnly() ? makerMindMilestones : setupMilestones
  // Milestones sits at the top of the account menu, so Help's own list leaves it out; the menu has its own groups, so
  // Help's rows come grouped. The rail owns the controller so its feedback dialog outlives the account menu closing.
  const help = useHelpMenuController(null, 'grouped')

  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  // Why stable: a new ref callback each render makes React detach (null) and reattach it, and those two setToolbar
  // calls schedule an extra rail render per update when the compiler is off (ORCA_REACT_COMPILER=0).
  const attachToolbar = useCallback((node: HTMLDivElement | null) => {
    toolbarRef.current = node
    setToolbar(node)
  }, [])
  // Focus ownership sampled at the moment a fold/unfold is about to commit; only that transition may recover it.
  const transitionOwnerRef = useRef<AppRailItemId | null>(null)
  const capacity = useAppRailSlotCapacity(toolbar, () => {
    transitionOwnerRef.current = toolbarRef.current ? railItemOwningFocus(toolbarRef.current) : null
  })
  // Customize can change the shown set with its menu open; sample focus before that commits, as for a fold.
  useLayoutEffect(
    () =>
      useAppStore.subscribe((state, prev) => {
        // Leaving or entering Workspaces adds or frees Reveal current's slot, which can swap More and Customize
        // (e.g. picking a folded page from More), so it is sampled like a Customize change.
        const shownChanged =
          (state.settings !== prev.settings || state.appRailPreview !== prev.appRailPreview) &&
          selectShownRailDestinationsKey(state) !== selectShownRailDestinationsKey(prev)
        // Opening or closing the list (Mod+B) on Workspaces adds or frees that slot too. Elsewhere the list toggle moves
        // nothing on the rail, so it is not sampled (an unconsumed sample could later pull focus back to the rail).
        if (
          toolbarRef.current &&
          (shownChanged ||
            selectRevealCurrentShown(state) !== selectRevealCurrentShown(prev) ||
            selectRailListState(state) !== selectRailListState(prev))
        ) {
          // A second change before the commit must not drop the owner the first one sampled.
          transitionOwnerRef.current =
            railItemOwningFocus(toolbarRef.current) ?? transitionOwnerRef.current
        }
      }),
    []
  )
  // Hidden destinations are left out before partitioning; hidden is never folded.
  const shownDestinations = shownRailDestinationsFromKey(shownDestinationsKey)
  // Reveal current sits above the account button only while the Workspaces list is in front (its rows are what it
  // scrolls to). Like Activity, it never folds, so each takes one slot before partitioning.
  const revealCurrentShown = workspacesActive && listVisible && !isMakerMindChatOnly()
  // The board is a drawer off the Workspaces list, so its toggle shows under the same condition.
  const workspaceBoardShown = revealCurrentShown && workspaceBoardAvailable
  const fixedExtraSlots =
    (activityInbox ? 1 : 0) + (revealCurrentShown ? 1 : 0) + (workspaceBoardShown ? 1 : 0)
  const partition = partitionAppRail(
    shownDestinations.length,
    Math.max(0, capacity - fixedExtraSlots)
  )
  const railDestinations = shownDestinations.slice(0, partition.shownDestinations)
  const foldedDestinations = shownDestinations.slice(partition.shownDestinations)
  const destinationActive = (id: AppRailDestinationId): boolean => id === currentDestination

  const mm = isMakerMindChatOnly()
  const nav = useNavigation()
  const visible = mm
    ? pages.filter((p) => !nav.hidden.includes(p.id)).slice(0, Math.max(0, capacity - 4))
    : []
  const current = mm && listVisible && workspacesActive ? nav.page : undefined
  function show(page?: Page, action?: 'create' | 'import' | 'scan') {
    navigateFromRail(() => {
      returnToTerminalView(useAppStore)
      navigate(page, action)
      appStoreActions.setSidebarOpen(true)
    })
  }
  const renderedItems: AppRailItemId[] = [
    'workspaces',
    ...(activityInbox ? (['activity'] as const) : []),
    ...railDestinations,
    ...visible.map((p) => p.id),
    mm || partition.more ? 'more' : 'customize',
    ...(revealCurrentShown ? (['revealCurrent'] as const) : []),
    ...(workspaceBoardShown ? (['workspaceBoard'] as const) : []),
    'settings',
    'account'
  ]
  const shownCurrentDestination =
    currentDestination && shownDestinations.includes(currentDestination) ? currentDestination : null
  const activeItem: AppRailItemId | null = current
    ? visible.some((p) => p.id === current)
      ? current
      : 'more'
    : workspacesActive
      ? 'workspaces'
      : activityRailActive
        ? 'activity'
        : shownCurrentDestination
          ? railDestinations.includes(shownCurrentDestination)
            ? shownCurrentDestination
            : 'more'
          : settingsActive
            ? 'settings'
            : null
  const [lastFocusedItem, setLastFocusedItem] = useState<AppRailItemId | null>(null)
  const tabStopItem =
    lastFocusedItem && renderedItems.includes(lastFocusedItem)
      ? lastFocusedItem
      : activeItem && renderedItems.includes(activeItem)
        ? activeItem
        : renderedItems[0]

  const renderedKey = renderedItems.join(',')
  const renderedItemsRef = useRef(renderedItems)
  // An owner whose recovery frame has not run yet; a change that cancels the frame must hand it to the next one.
  const pendingRecoveryOwnerRef = useRef<AppRailItemId | null>(null)
  useLayoutEffect(() => {
    renderedItemsRef.current = renderedItems
  })
  // If the transition removed the focused button or its open menu, focus its new home: the button itself if it is
  // still rendered, else the "…" slot (More it folded into, or Customize/More swapping forms). Connected focus stays.
  useLayoutEffect(() => {
    const owner = transitionOwnerRef.current ?? pendingRecoveryOwnerRef.current
    transitionOwnerRef.current = null
    pendingRecoveryOwnerRef.current = owner
    if (!owner) {
      return
    }
    const frame = requestAnimationFrame(() => {
      pendingRecoveryOwnerRef.current = null
      const active = document.activeElement
      if (active && active !== document.body && active.isConnected) {
        return
      }
      const rendered = renderedItemsRef.current
      const home = rendered.includes(owner)
        ? owner
        : rendered.includes('more')
          ? 'more'
          : 'customize'
      toolbarRef.current
        ?.querySelector<HTMLElement>(`[${APP_RAIL_ITEM_ATTRIBUTE}="${home}"]`)
        ?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
    // The shown set and the list state are deps so a sample taken for a change that moved nothing on the rail is
    // consumed, not kept for a later unrelated transition.
  }, [renderedKey, shownDestinationsKey, railListState])

  // Turning the experiment off unmounts the rail (cleanup runs before its nodes leave the DOM): if a rail button or a
  // menu opened from one has focus, hand it to the titlebar's sidebar toggle, else blur. Other focus is untouched.
  useLayoutEffect(() => {
    const ownedToolbar = toolbarRef.current
    return () => {
      if (!ownedToolbar || railItemOwningFocus(ownedToolbar) === null) {
        return
      }
      const fallback = getTitlebarSidebarToggle()
      if (fallback) {
        fallback.focus({ preventScroll: true })
      } else {
        const active = document.activeElement
        if (active instanceof HTMLElement) {
          active.blur()
        }
      }
    }
  }, [])

  const navigationLabel = t('appRail.navigationLabel', 'App navigation')
  // The toolbar inside the landmark gets its own name so screen readers don't hear "App navigation" twice.
  const toolsLabel = t('appRail.toolsLabel', 'App tools')
  const workspacesLabel = isMakerMindChatOnly()
    ? t('makermind.sidebar.projects', '嘉立创工程')
    : t('appRail.workspaces', 'Workspaces')
  // The list rows' labels and icons, so the rail reads the same.
  const destinationLabel = (id: AppRailDestinationId): string => {
    switch (id) {
      case 'tasks':
        return t('auto.components.sidebar.SidebarNav.fee535205b', 'Tasks')
      case 'automations':
        return t('auto.components.sidebar.SidebarNav.f323383e9a', 'Automations')
      case 'artifacts':
        return t('auto.components.sidebar.SidebarNav.artifacts', 'Artifacts')
      case 'skills':
        return t('auto.components.sidebar.SidebarNav.skills', 'Skills')
      case 'plugins':
        return t('auto.components.settings.PluginsSettingsSection.title', 'Plugins')
      case 'mobile':
        return t(
          'auto.components.sidebar.SidebarNav.1b5c41caee',
          isMakerMindChatOnly() ? 'MakerMind Mobile' : 'Orca Mobile'
        )
    }
  }
  const destinationIcon = (
    id: AppRailDestinationId,
    size: number,
    strokeWidth?: number,
    className?: string
  ): React.ReactNode => {
    const props = { size, strokeWidth, className, 'aria-hidden': true }
    switch (id) {
      case 'tasks':
        return <List {...props} />
      case 'automations':
        return <CalendarClock {...props} />
      case 'artifacts':
        return <Files {...props} />
      case 'skills':
        return <BookOpen {...props} />
      case 'plugins':
        return <Blocks {...props} />
      case 'mobile':
        return <Smartphone {...props} />
    }
  }
  const shownDestinationSet = new Set<AppRailDestinationId>(shownDestinations)
  const customizeRows: AppRailCustomizeRow[] = isMakerMindChatOnly()
    ? pages
        .slice(1)
        .map(({ id, label, icon: Icon }) => ({
          id,
          label,
          icon: <Icon size={14} />,
          shown: !nav.hidden.includes(id),
          onToggle: () => togglePage(id)
        }))
    : APP_RAIL_DESTINATION_IDS.filter((id) => id !== 'plugins' || !isWebClientLocation()).map(
        (id) => ({
          id,
          label: destinationLabel(id),
          icon: destinationIcon(id, 14, undefined, 'size-3.5'),
          shown: shownDestinationSet.has(id),
          onToggle: () => setRailDestinationShown(id, !shownDestinationSet.has(id))
        })
      )
  // The Dock's "Turn Hiding On": a rail setting, so it sits below the page rows in the same menu.
  customizeRows.push({
    id: 'autoHide',
    label: t('appRail.autoHide', 'Auto-hide rail'),
    icon: <PanelLeftDashed className="size-3.5" aria-hidden />,
    shown: autoHide,
    separatorBefore: true,
    onToggle: () => {
      trackAppRailAutoHideToggled(!autoHide, 'customize_menu')
      appStoreActions.updateAppRailPreferences({ appRailAutoHide: !autoHide })
    }
  })
  const openSettings = (): void => useAppStore.getState().openSettingsPage()

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const items = Array.from(
      toolbarRef.current?.querySelectorAll<HTMLElement>(`[${APP_RAIL_ITEM_ATTRIBUTE}]`) ?? []
    )
    // Capture phase + preventDefault keeps Radix menu triggers from opening on ArrowDown; menu content portals but still propagates here, so only rail buttons rove.
    const target = event.target
    const index = target instanceof HTMLElement ? items.indexOf(target) : -1
    if (index === -1) {
      return
    }
    // The account button is last, so ArrowDown opens its menu (Radix's trigger key) instead of wrapping to the top.
    if (
      event.key === 'ArrowDown' &&
      items[index].getAttribute(APP_RAIL_ITEM_ATTRIBUTE) === 'account'
    ) {
      return
    }
    const next = nextAppRailFocusIndex(event.key, index, items.length)
    if (next === null) {
      return
    }
    event.preventDefault()
    items[next].focus()
  }

  const handleFocus = (event: React.FocusEvent<HTMLDivElement>): void => {
    const itemId =
      event.target instanceof HTMLElement
        ? event.target.getAttribute(APP_RAIL_ITEM_ATTRIBUTE)
        : null
    if (isAppRailItemId(itemId)) {
      setLastFocusedItem(itemId)
    }
  }

  return (
    // The list and the Settings nav share the rail's color, so only they need its divider.
    <AppRailFrame
      autoHide={autoHide}
      divider={listVisible || settingsActive}
      label={navigationLabel}
      style={style}
    >
      {/* Keep the bottom controls above the window edge and leave the account avatar visually separated. */}
      <div
        ref={attachToolbar}
        role="toolbar"
        aria-orientation="vertical"
        aria-label={toolsLabel}
        className="flex min-h-0 flex-1 flex-col items-center justify-between overflow-hidden pt-2 pb-4"
        onKeyDownCapture={handleKeyDown}
        onFocus={handleFocus}
      >
        <div className="flex flex-col items-center gap-2.5">
          <RailItem tooltip={workspacesLabel}>
            <AppRailButton
              itemId="workspaces"
              icon={
                <Layers
                  size={APP_RAIL_ICON_SIZE}
                  strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
                  aria-hidden
                />
              }
              label={workspacesLabel}
              active={workspacesActive && !current}
              // Expansion describes only the content actually in the list column.
              aria-expanded={listShowsWorkspaces ? listVisible : undefined}
              aria-controls={
                listShowsWorkspaces && listRegionPresent ? WORKSPACE_LIST_REGION_ID : undefined
              }
              tabStop={tabStopItem === 'workspaces'}
              onClick={() =>
                mm && nav.page
                  ? show()
                  : navigateFromRail(() => activateListRailItem(useAppStore, 'workspaces'))
              }
            />
          </RailItem>
          {activityInbox ? (
            <ActivityRailButton
              active={activityRailActive}
              expanded={listShowsWorkspaces ? undefined : listVisible}
              controls={
                !listShowsWorkspaces && listRegionPresent ? WORKSPACE_LIST_REGION_ID : undefined
              }
              tabStop={tabStopItem === 'activity'}
              onClick={() => navigateFromRail(() => activateListRailItem(useAppStore, 'activity'))}
            />
          ) : null}
          {railDestinations.map((id) => (
            <RailItem key={id} tooltip={destinationLabel(id)}>
              <AppRailButton
                itemId={id}
                icon={destinationIcon(id, APP_RAIL_ICON_SIZE, APP_RAIL_ICON_STROKE_WIDTH)}
                label={destinationLabel(id)}
                active={destinationActive(id)}
                tabStop={tabStopItem === id}
                onClick={() => activateRailDestination(id)}
              />
            </RailItem>
          ))}
          {visible.map(({ id, label, icon: Icon }) => (
            <RailItem key={id} tooltip={label}>
              <AppRailButton
                itemId={id}
                icon={<Icon size={15} strokeWidth={1.75} />}
                label={label}
                active={current === id}
                tabStop={tabStopItem === id}
                onClick={() => show(id)}
              />
            </RailItem>
          ))}
          {mm || partition.more ? (
            <AppRailMoreMenu
              tabStop={tabStopItem === 'more'}
              customizeRows={customizeRows}
              destinations={
                mm
                  ? [
                      ...pages
                        .filter((p) => !visible.includes(p))
                        .map(({ id, label, icon: Icon }) => ({
                          id,
                          label,
                          icon: <Icon size={14} />,
                          current: current === id,
                          onSelect: () => show(id)
                        })),
                      ...(
                        [
                          ['create', '新建嘉立创工程（Beta）'],
                          ['import', '导入工作区工程'],
                          ['scan', '扫描本地工程文件夹']
                        ] as const
                      ).map(([id, label]) => ({
                        id,
                        label,
                        icon: <Files size={14} />,
                        current: false,
                        onSelect: () => show(undefined, id)
                      })),
                      ...(
                        [
                          ['general', '模型设置'],
                          ['servers', '嘉立创 EDA 设置'],
                          ['shortcuts', '快捷键']
                        ] as const
                      ).map(([id, label]) => ({
                        id,
                        label,
                        icon: <Settings size={14} />,
                        current: false,
                        onSelect: () =>
                          navigateFromRail(() =>
                            useAppStore.getState().openSettingsTarget({ pane: id, repoId: null })
                          )
                      }))
                    ]
                  : foldedDestinations.map((id) => ({
                      id,
                      label: destinationLabel(id),
                      icon: destinationIcon(id, 14),
                      current: destinationActive(id),
                      // Automations focuses its own title when opened.
                      ownsFocusOnOpen: id === 'automations',
                      onSelect: () => activateRailDestination(id)
                    }))
              }
            />
          ) : (
            <AppRailCustomizeMenu rows={customizeRows} tabStop={tabStopItem === 'customize'} />
          )}
        </div>
        <div className="flex flex-col items-center gap-3.5">
          {revealCurrentShown ? (
            <RevealCurrentRailButton tabStop={tabStopItem === 'revealCurrent'} />
          ) : null}
          {workspaceBoardShown ? (
            <WorkspaceBoardRailButton tabStop={tabStopItem === 'workspaceBoard'} />
          ) : null}
          <RailItem tooltip={settingsLabel}>
            <AppRailButton
              itemId="settings"
              icon={
                <Settings
                  size={APP_RAIL_ICON_SIZE}
                  strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
                  aria-hidden
                />
              }
              label={settingsLabel}
              active={settingsActive}
              tabStop={tabStopItem === 'settings'}
              onClick={openSettings}
            />
          </RailItem>
          <AppRailAccountMenu
            help={help}
            milestones={milestones}
            settingsActive={settingsActive}
            onOpenSettings={openSettings}
            tabStop={tabStopItem === 'account'}
          />
        </div>
        {/* Rendered outside the account menu so Send Feedback's dialog survives the menu closing. */}
        {help.dialog}
      </div>
    </AppRailFrame>
  )
}
