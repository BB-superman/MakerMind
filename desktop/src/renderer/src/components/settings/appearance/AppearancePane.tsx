import { buildThemeLooks } from '@/components/onboarding/onboarding-theme-looks'
import {
  selectedThemeLookId,
  themeLookSettingsUpdate
} from '@/components/onboarding/onboarding-theme-look-settings'
import { usePluginTerminalThemes } from '@/store/plugins/appearance/plugin-themes'
import type React from 'react'
import { useLayoutEffect } from 'react'

import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

import { AppearanceInterfaceSection } from './AppearanceInterfaceSection'
import { AppearanceWindowSidebarSection } from './AppearanceWindowSidebarSection'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SettingsRow, SettingsSegmentedControl } from '../form-controls/SettingsFormControls'
import { matchesSettingsSearch } from '../search/settings-search'
import { useAppStore } from '../../../store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isWorktreeCardStyleInSettings,
  selectDrawsNewWorktreeCards
} from '@/store/appearance/worktree-card-style'
import { getWorktreeCardStyleEntry } from './appearance-worktree-card-style-search'
import { USAGE_PERCENTAGE_DISPLAY_SETTING_ID } from './appearance-usage-percentage-search'
import { getAppIconEntries } from './appearance-app-icon-search'
import {
  getCodeEditorThemeEntries,
  getLanguageEntries,
  getLayoutEntries,
  getStatusBarEntries,
  getThemeEntries,
  getTilingWindowModeEntry,
  getTitlebarEntries,
  getTypographyEntries,
  getZoomEntries
} from './appearance-search'
import { getMenuBarIconEntries, getSystemTrayEntries } from './appearance-system-presence-search'
import {
  getSidebarEntries,
  getLeftSidebarAppearanceEntry,
  getWorkspaceCardLayoutEntry
} from './appearance-sidebar-search'
import { getReduceVisualEffectsEntries } from './appearance-reduce-visual-effects-search'
import {
  getPluginIconThemeSearchEntry,
  getThemeSlotSearchEntries
} from './appearance-theme-slot-search'
import { getTerminalAppearanceSearchEntries } from '../terminal/terminal-search'
import { TerminalAppearanceSection } from '../terminal/appearance/TerminalAppearanceSection'
import type { UseTerminalConfigImportReturn } from '../terminal/configuration/useTerminalConfigImport'
import type { UseWarpThemeImportReturn } from '../terminal/themes/useWarpThemeImport'
import { AppIconSelector } from './AppIconSelector'
import { normalizeAppIconId } from '../../../../../shared/app-lifecycle/identity/app-icon'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { SHOW_UI_LANGUAGE_SETTING } from '@/i18n/supported-languages'
import { useTranslate } from '@/i18n/use-translate'
import {
  LOCAL_SETTINGS_HOST_SCOPE,
  type SettingsHostScope
} from '../host-scope/settings-host-scope'
import { appStoreActions } from '@/store/actions'
import { usePluginIconThemeStore } from '@/store/plugins/appearance/plugin-icon-themes'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'

type AppearancePaneProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  applyTheme: (theme: 'system' | 'dark' | 'light') => void
  fontSuggestions: string[]
  terminalFontSuggestions: string[]
  onRequestFontSuggestions?: () => void
  systemPrefersDark: boolean
  terminalConfigImport: UseTerminalConfigImportReturn
  warpThemes: UseWarpThemeImportReturn
  hostScope?: SettingsHostScope
}

export function AppearancePane({
  settings,
  updateSettings,
  applyTheme,
  fontSuggestions,
  terminalFontSuggestions,
  onRequestFontSuggestions,
  systemPrefersDark,
  terminalConfigImport,
  warpThemes,
  hostScope = LOCAL_SETTINGS_HOST_SCOPE
}: AppearancePaneProps): React.JSX.Element {
  const t = useTranslate()
  const searchQuery = useAppStoreKey('settingsSearchQuery')
  const appearanceAccordionDeepLink = useAppStoreKey('appearanceAccordionDeepLink')
  const clearAppearanceAccordionDeepLink = appStoreActions.clearAppearanceAccordionDeepLink
  const isWebClient = isWebClientLocation()
  // Web clients have no local system tray; require desktop Electron.
  const supportsSystemTray = ['win32', 'linux'].includes(getRendererAppPlatform()) && !isWebClient
  const isDesktopMac = getRendererAppPlatform() === 'darwin' && !isWebClient
  const tilingWindowModeEntry =
    getRendererAppPlatform() === 'linux' && !isWebClient ? getTilingWindowModeEntry(t) : undefined
  // The new card style ignores the layout, and switching it would reset the user's card picks.
  const drawsNewWorktreeCards = useAppStore(selectDrawsNewWorktreeCards)
  const workspaceCardLayoutEntry = drawsNewWorktreeCards ? undefined : getWorkspaceCardLayoutEntry()
  const worktreeCardStyleEntry = isWorktreeCardStyleInSettings(settings)
    ? getWorktreeCardStyleEntry()
    : undefined
  const hasPluginIconThemes = usePluginIconThemeStore((state) => state.entries.length > 0)

  useLayoutEffect(() => {
    if (!appearanceAccordionDeepLink) {
      return
    }
    clearAppearanceAccordionDeepLink()
    const frameId = requestAnimationFrame(() => {
      document
        .getElementById(USAGE_PERCENTAGE_DISPLAY_SETTING_ID)
        ?.scrollIntoView({ block: 'nearest' })
    })
    return () => {
      cancelAnimationFrame(frameId)
    }
  }, [appearanceAccordionDeepLink, clearAppearanceAccordionDeepLink])
  const interfaceTitle = t('auto.components.settings.AppearancePane.interfaceTitle', 'Interface')
  const terminalTitle = t('auto.components.settings.AppearancePane.terminalTitle', 'Terminal')
  const windowSidebarTitle = t(
    'auto.components.settings.AppearancePane.e90c5d745a',
    'Window & sidebar'
  )
  const windowSidebarSummary = t(
    'auto.components.settings.AppearancePane.windowSidebarSummary',
    'Sidebar, status bar, and file explorer'
  )

  const interfaceSearchEntries = [
    { title: interfaceTitle },
    ...getThemeEntries(),
    ...Object.values(getThemeSlotSearchEntries()),
    ...(hasPluginIconThemes ? [getPluginIconThemeSearchEntry()] : []),
    ...getCodeEditorThemeEntries(),
    ...getZoomEntries(),
    ...getTypographyEntries(),
    ...(SHOW_UI_LANGUAGE_SETTING ? getLanguageEntries() : []),
    ...getTitlebarEntries(),
    ...getReduceVisualEffectsEntries(),
    ...getSystemTrayEntries({ showSystemTray: supportsSystemTray }),
    ...getMenuBarIconEntries({ showMenuBarIcon: isDesktopMac })
  ]
  const terminalSearchEntries = [
    { title: terminalTitle },
    ...getTerminalAppearanceSearchEntries({
      showDesktopThemeImports: !isWebClient
    })
  ]
  const windowSearchEntries = [
    {
      title: windowSidebarTitle,
      description: windowSidebarSummary
    },
    ...(!isMakerMindDesktop() ? getStatusBarEntries() : []),
    ...getSidebarEntries(),
    ...getLayoutEntries(),
    ...(tilingWindowModeEntry ? [tilingWindowModeEntry] : []),
    getLeftSidebarAppearanceEntry(),
    ...(worktreeCardStyleEntry ? [worktreeCardStyleEntry] : []),
    ...(workspaceCardLayoutEntry ? [workspaceCardLayoutEntry] : [])
  ]

  const interfaceMatches = matchesSettingsSearch(searchQuery, interfaceSearchEntries)
  const terminalMatches =
    !isMakerMindDesktop() && matchesSettingsSearch(searchQuery, terminalSearchEntries)
  const windowMatches = matchesSettingsSearch(searchQuery, windowSearchEntries)
  const interfaceLabelMatches = matchesSettingsSearch(searchQuery, { title: interfaceTitle })
  const terminalLabelMatches = matchesSettingsSearch(searchQuery, { title: terminalTitle })
  const windowLabelMatches = matchesSettingsSearch(searchQuery, {
    title: windowSidebarTitle,
    description: windowSidebarSummary
  })
  const appIconMatches =
    !isMakerMindDesktop() && matchesSettingsSearch(searchQuery, getAppIconEntries())

  if (isMakerMindDesktop()) {
    return (
      <SettingsGroup title={t('makermind.settings.appearance', '外观')}>
        <SettingsRow
          label={t('makermind.settings.theme', '界面主题')}
          description={t('makermind.settings.themeDescription', '选择跟随系统、浅色或深色外观。')}
          control={
            <SettingsSegmentedControl
              ariaLabel={t('makermind.settings.theme', '界面主题')}
              value={settings.theme ?? 'system'}
              onChange={(theme) => {
                updateSettings({ theme })
                applyTheme(theme)
              }}
              options={[
                { value: 'system', label: t('makermind.settings.themeSystem', '跟随系统') },
                { value: 'light', label: t('makermind.settings.themeLight', '浅色') },
                { value: 'dark', label: t('makermind.settings.themeDark', '深色') }
              ]}
            />
          }
        />
        <MakerMindStyles
          settings={settings}
          updateSettings={updateSettings}
          dark={settings.theme === 'dark' || (settings.theme !== 'light' && systemPrefersDark)}
        />
      </SettingsGroup>
    )
  }

  return (
    <>
      {interfaceMatches ? (
        <SettingsGroup title={interfaceTitle}>
          <AppearanceInterfaceSection
            settings={settings}
            updateSettings={updateSettings}
            applyTheme={applyTheme}
            fontSuggestions={fontSuggestions}
            onRequestFontSuggestions={onRequestFontSuggestions}
            isDesktopMac={isDesktopMac}
            supportsSystemTray={supportsSystemTray}
            forceVisiblePrimary={interfaceLabelMatches}
          />
        </SettingsGroup>
      ) : null}

      {terminalMatches ? (
        <SettingsGroup title={terminalTitle}>
          <TerminalAppearanceSection
            settings={settings}
            updateSettings={updateSettings}
            systemPrefersDark={systemPrefersDark}
            terminalFontSuggestions={terminalFontSuggestions}
            onRequestFontSuggestions={onRequestFontSuggestions}
            terminalConfigImport={terminalConfigImport}
            warpThemes={warpThemes}
            forceVisiblePrimary={terminalLabelMatches}
            hostScope={hostScope}
          />
        </SettingsGroup>
      ) : null}

      {windowMatches ? (
        <SettingsGroup title={windowSidebarTitle}>
          <AppearanceWindowSidebarSection
            settings={settings}
            updateSettings={updateSettings}
            tilingWindowModeEntry={tilingWindowModeEntry}
            worktreeCardStyleEntry={worktreeCardStyleEntry}
            workspaceCardLayoutEntry={workspaceCardLayoutEntry}
            showStatusBar={!isMakerMindDesktop()}
            forceVisiblePrimary={windowLabelMatches}
          />
        </SettingsGroup>
      ) : null}

      {/* Keep the App Icon easter egg at the bottom instead of inside Interface advanced. */}
      {appIconMatches ? (
        <SettingsGroup>
          <SearchableSetting
            title={t('auto.components.settings.AppearancePane.907888cd09', 'App icon')}
            description={t(
              'auto.components.settings.AppearancePane.0cd9b8228f',
              'Appears in the Dock and window switcher.'
            )}
            keywords={getAppIconEntries().flatMap((entry) => [
              entry.title,
              entry.description ?? '',
              ...(entry.keywords ?? [])
            ])}
            className="py-4"
          >
            <AppIconSelector
              value={normalizeAppIconId(settings.appIcon)}
              onChange={(appIcon) => updateSettings({ appIcon })}
            />
          </SearchableSetting>
        </SettingsGroup>
      ) : null}
    </>
  )
}

function MakerMindStyles({
  settings,
  updateSettings,
  dark
}: {
  settings: GlobalSettings
  updateSettings: (patch: Partial<GlobalSettings>) => void
  dark: boolean
}) {
  const terminals = usePluginTerminalThemes()
  const base = dark ? 'dark' : 'light'
  const looks = buildThemeLooks({
    base,
    baseline: settings,
    pluginThemes: [],
    pluginTerminalThemes: [],
    labels: { orca: 'MakerMind', community: '内置', builtIn: () => 'MakerMind 默认' }
  })
  const current = selectedThemeLookId(settings, base, looks)
  return (
    <section aria-label="界面风格" className="py-4">
      <h3 className="text-sm font-medium">{dark ? '深色' : '浅色'}风格</h3>
      <p className="mt-1 mb-4 text-xs text-muted-foreground">
        点击立即应用。浅色和深色分别记忆，配色同步到终端。
      </p>
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(148px,1fr))' }}
      >
        {looks.map((look) => {
          const p = look.palette
          const selected = look.id === current
          return (
            <button
              type="button"
              key={look.id}
              aria-pressed={selected}
              onClick={() => {
                if (!selected)
                  updateSettings(themeLookSettingsUpdate(look, settings, settings, terminals))
              }}
              className="overflow-hidden rounded-lg border text-left hover:border-foreground aria-pressed:ring-2 aria-pressed:ring-primary"
            >
              <span
                className="flex h-16 gap-3"
                style={{ background: p.background, color: p.foreground }}
              >
                <span
                  className="w-8 border-r"
                  style={{ background: p.sidebar, borderColor: p.border }}
                />
                <span className="flex flex-col justify-center gap-2 text-xs font-semibold">
                  MakerMind
                  <span className="flex gap-1">
                    {[p.terminal.blue, p.terminal.green, p.terminal.yellow, p.terminal.magenta].map(
                      (color, i) => (
                        <span
                          key={i}
                          className="h-2 w-4 rounded-sm"
                          style={{ background: color }}
                        />
                      )
                    )}
                  </span>
                </span>
              </span>
              <span className="flex justify-between p-2 text-xs">
                {look.label}
                {selected && <span aria-hidden>✓</span>}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
