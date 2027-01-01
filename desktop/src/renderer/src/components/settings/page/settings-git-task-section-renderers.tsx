import { CommitMessageAiPane } from '../source-control/CommitMessageAiPane'
import { GitPane } from '../source-control/GitPane'
import { GitProviderApiBudgetPane } from '../source-control/GitProviderApiBudgetPane'
import { TasksPane } from '../tasks/TasksPane'
import { SettingsSection } from '../section-layout/SettingsSection'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SettingsRenderContext } from './settings-render-context'
import { EngineeringSettings } from './EngineeringSettings'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'

export function renderGitSettingsSection(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element {
  const { model, interactions, navigation, view } = context
  if (isMakerMindDesktop()) {
    return (
      <SettingsSection
        id="git"
        title={t('makermind.settings.versionControl', '工程与制造')}
        description={t(
          'makermind.settings.versionControlDescription',
          '设置阶段强度、工程版本、报价批量、装配预览和切片参数。'
        )}
        searchEntries={navigation.getSectionSearchEntries('git')}
      >
        {view.isSectionMounted('git') ? (
          <EngineeringSettings />
        ) : null}
      </SettingsSection>
    )
  }
  return (
    <SettingsSection
      id="git"
      title={t('auto.components.settings.Settings.d09b9d8f00', 'Git & source control')}
      description={t(
        'auto.components.settings.Settings.cfa34f4465',
        'Branch naming, base refs, and Git AI Author.'
      )}
      searchEntries={navigation.getSectionSearchEntries('git')}
      forceVisible={model.hasUnsavedCommitPromptChanges || model.hasUnsavedBranchPromptChanges}
    >
      {view.isSectionMounted('git') ? (
        <>
          <GitPane
            settings={model.settings}
            updateSettings={model.updateSettings}
            writeSourceControlAiSettings={interactions.writeSourceControlAiSettings}
            displayedGitUsername={navigation.displayedGitUsername}
            hostScope={model.settingsHostScope}
            hasUnsavedBranchPromptChanges={model.hasUnsavedBranchPromptChanges}
            onBranchPromptDirtyChange={model.setHasUnsavedBranchPromptChanges}
            branchPromptDiscardSignal={model.sourceControlAiPromptDiscardSignal}
            settingsSearchQuery={model.settingsSearchQuery}
          />
          <CommitMessageAiPane
            settings={model.settings}
            updateSettings={model.updateSettings}
            writeSourceControlAiSettings={interactions.writeSourceControlAiSettingsOrThrow}
            onCustomPromptDirtyChange={model.setHasUnsavedCommitPromptChanges}
            customPromptDiscardSignal={model.sourceControlAiPromptDiscardSignal}
            settingsSearchQuery={model.settingsSearchQuery}
          />
          <GitProviderApiBudgetPane
            settingsSearchQuery={model.settingsSearchQuery}
            hostScope={model.settingsHostScope}
            settings={model.settings}
            updateSettings={model.updateSettings}
          />
        </>
      ) : null}
    </SettingsSection>
  )
}

export function renderTasksSettingsSection(
  context: SettingsRenderContext,
  t: Translate = translate
): React.JSX.Element {
  const { model, navigation, view } = context
  return (
    <SettingsSection
      id="tasks"
      title={t('auto.components.settings.Settings.c0900fa64a', 'Task sources')}
      description={t(
        'auto.components.settings.Settings.tasksDescription',
        'Connect providers, install the Linear skill, and choose what appears in Tasks.'
      )}
      searchEntries={navigation.getSectionSearchEntries('tasks')}
    >
      {view.isSectionMounted('tasks') ? (
        <TasksPane settings={model.settings} updateSettings={model.updateSettings} />
      ) : null}
    </SettingsSection>
  )
}
