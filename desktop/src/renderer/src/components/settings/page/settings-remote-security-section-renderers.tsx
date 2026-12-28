import { DeveloperPermissionsPane } from '../developer-permissions/DeveloperPermissionsPane'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'
import { PrivacyPane } from '../privacy/PrivacyPane'
import { RuntimeEnvironmentsPane } from '../runtime-environments/catalog/RuntimeEnvironmentsPane'
import { RuntimeServersPageProvider } from '../runtime-environments/runtime-servers-page-context'
import { SshPane } from '../ssh/SshPane'
import { SshHostsHeaderSlot, SshHostsHeaderSlotProvider } from '../ssh/ssh-hosts-header-slot'
import { SettingsSection } from '../section-layout/SettingsSection'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SettingsRenderContext } from './settings-render-context'
import { MakerMindEdaPage } from '../general/Connections'

export function renderServersSettingsSection(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element {
  const { model, navigation, view } = context
  const mounted = view.isSectionMounted('servers')
  if (isMakerMindDesktop()) {
    return (
      <SettingsSection
        id="servers"
        title={t('makermind.settings.eda', '嘉立创 EDA')}
        description={t(
          'makermind.settings.edaDescription',
          '连接本机嘉立创 EDA 专业版，并读取当前工程。'
        )}
        searchEntries={navigation.getSectionSearchEntries('servers')}
      >
        {mounted ? <MakerMindEdaPage /> : null}
      </SettingsSection>
    )
  }
  return (
    <RuntimeServersPageProvider>
      <SettingsSection
        id="servers"
        title={t('auto.components.settings.Settings.022effa46f', 'Remote Orca servers')}
        description={
          model.isWebClient
            ? t('auto.components.settings.Settings.7686cb5c36', 'Connect to a saved Orca server.')
            : t(
                'auto.components.settings.Settings.remoteServersDescription',
                'Work on another machine from here.'
              )
        }
        searchEntries={navigation.getSectionSearchEntries('servers')}
        fullWidthDescriptionOnNarrow
      >
        {mounted ? (
          <RuntimeEnvironmentsPane
            settings={model.settings}
            setActiveRuntimeEnvironmentPreference={model.setActiveRuntimeEnvironmentPreference}
            canGeneratePairingUrl={!model.isWebClient}
            allowLocalRuntime={!model.isWebClient}
            addServerIntentSignal={model.remoteServerAddIntentSignal}
          />
        ) : null}
      </SettingsSection>
    </RuntimeServersPageProvider>
  )
}

export function renderSshSettingsSection(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element | null {
  const { model, navigation, view } = context
  const mounted = view.isSectionMounted('ssh')
  return model.showDesktopOnlySettings ? (
    <SshHostsHeaderSlotProvider>
      <SettingsSection
        id="ssh"
        title={t('auto.components.settings.Settings.045db77e21', 'SSH hosts')}
        description={t(
          'auto.components.settings.Settings.c2ee313198',
          'Use existing machines over SSH for files, terminals, Git, and workspaces.'
        )}
        searchEntries={navigation.getSectionSearchEntries('ssh')}
        headerAction={mounted ? <SshHostsHeaderSlot /> : undefined}
      >
        {mounted ? <SshPane addTargetIntentSignal={model.sshHostAddIntentSignal} /> : null}
      </SettingsSection>
    </SshHostsHeaderSlotProvider>
  ) : null
}

export function renderDeveloperPermissionsSettingsSection(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element | null {
  const { model, navigation, view } = context
  return model.showDesktopOnlySettings && model.isMac ? (
    <SettingsSection
      id="developer-permissions"
      title={t('auto.components.settings.Settings.65660d4548', 'macOS Permissions')}
      description={t(
        'auto.components.settings.Settings.9b83cc62c2',
        'macOS privacy access for terminal-launched developer tools.'
      )}
      searchEntries={navigation.getSectionSearchEntries('developer-permissions')}
    >
      {view.isSectionMounted('developer-permissions') ? <DeveloperPermissionsPane /> : null}
    </SettingsSection>
  ) : null
}

export function renderPrivacySettingsSection(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element {
  const { model, navigation, view } = context
  return (
    <SettingsSection
      id="privacy"
      title={
        isMakerMindDesktop()
          ? t('makermind.settings.privacy', '隐私与安全')
          : t('auto.components.settings.Settings.742ca66ea6', 'Privacy & telemetry')
      }
      description={t(
        'auto.components.settings.Settings.c1b43dc4e2',
        isMakerMindDesktop() ? '管理 MakerMind 的匿名遥测设置。' : 'Anonymous usage data and telemetry controls.'
      )}
      searchEntries={navigation.getSectionSearchEntries('privacy')}
    >
      {view.isSectionMounted('privacy') ? <PrivacyPane settings={model.settings} /> : null}
    </SettingsSection>
  )
}
