import { useCallback, useMemo } from 'react'
import { CircuitBoard } from 'lucide-react'
import { applyDocumentTheme } from '@/app-shell/appearance/document-theme'
import { resolvePaintedTheme } from '@/app-shell/appearance/terminal-app-theme'
import { useSettingsNavigationMetadata } from '@/components/settings/navigation/useSettingsNavigationMetadata'
import type { SettingsNavInstallStatus } from '@/components/settings/navigation/settings-navigation-types'
import {
  COMPUTER_USE_SKILL_NAME,
  ORCHESTRATION_SKILL_NAME
} from '@/lib/skills/installation/agent-feature-skill-names'
import {
  getAgentSkillNavInstallStatus,
  getLinearAgentSkillNavInstallStatus
} from '@/components/settings/navigation/agent-skill-nav-install-status'
import { getProjectHostSetupProjectionFromState } from '../../../store/projects/project-host-setup-selector'
import {
  getSettingsSectionSearchEntries,
  rankSettingsSearchItems,
  type SettingsSearchEntry
} from '../search/settings-search'
import { deriveNeededSectionIds } from '../page/settings-load-performance'
import { DESKTOP_TERMINAL_SCROLLBACK_ROW_PRESETS as SCROLLBACK_PRESETS_ROWS } from '../../../../../shared/terminal/replay/terminal-scrollback-policy'
import type { SettingsStoreModel } from '../page/use-settings-store-model'
import type { SettingsInteractionController } from '../page/use-settings-interaction-controller'
import { hasReadyVoiceModel } from './settings-navigation-foundations'
import { buildSettingsSearchResults } from './settings-search-results'
import { getGeneralWorkspaceSearchDescriptors } from '../general/general-search'
import { getGeneralEditorSearchDescriptors } from '../editor/general-editor-search'
import { GENERAL_SUB_PAGE_ENTRY_ANCHORS } from '../general/general-setting-anchors'
import { getGeneralSubPageTitle } from '../general/general-sub-pages'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'
import { createSettingsProjectHeaderRepoLookup } from './settings-project-tree'
import { useSettingsProjectTree } from './use-settings-project-tree'
import type { SettingsProjectNavSection } from './SettingsProjectNavRow'
import {
  buildSettingsPageNavGroups,
  buildSettingsPageRows,
  MAKERMIND_SETTINGS_SECTION_IDS
} from './settings-pages'
import { useActivePageSectionIds } from './use-active-page-section-ids'

const EMPTY_SECTION_SEARCH_ENTRIES: SettingsSearchEntry[] = []

export function useSettingsNavigationModel(
  model: SettingsStoreModel,
  interactions: SettingsInteractionController
) {
  const t = useTranslate()
  // Unrelated settings mutations must not recompute scrollback mode.
  if (model.settings?.terminalScrollbackRows !== model.prevScrollbackRows) {
    model.setPrevScrollbackRows(model.settings?.terminalScrollbackRows)
    if (model.settings) {
      model.setScrollbackMode(
        SCROLLBACK_PRESETS_ROWS.includes(
          model.settings.terminalScrollbackRows as (typeof SCROLLBACK_PRESETS_ROWS)[number]
        )
          ? 'preset'
          : 'custom'
      )
    }
  }

  const applyTheme = useCallback(
    // Why the painted theme: Match Terminal may paint the other mode than the one picked.
    (theme: 'system' | 'dark' | 'light') =>
      applyDocumentTheme(resolvePaintedTheme(model.settings, theme)),
    [model.settings]
  )

  const displayedGitUsername = model.repos[0]?.gitUsername ?? ''
  const baseNavSections = useSettingsNavigationMetadata(
    model.settingsHostScope.target,
    true,
    model.optInOnlyExperimentRows
  )
  const { installed: orchestrationSkillInstalled, loading: orchestrationSkillLoading } =
    model.orchestrationSkill
  const {
    installed: linearSkillInstalled,
    loading: linearSkillLoading,
    skills: linearSkills
  } = model.linearSkill
  const { installed: computerUseSkillInstalled, loading: computerUseSkillLoading } =
    model.computerUseSkill
  const capabilityInstallStatusBySectionId = useMemo(() => {
    const applicableSkillPlan = model.skillFreshnessApplies ? model.skillPlan : null
    const next = new Map<string, SettingsNavInstallStatus>([
      [
        'orchestration',
        getAgentSkillNavInstallStatus({
          name: ORCHESTRATION_SKILL_NAME,
          installed: orchestrationSkillInstalled,
          loading: orchestrationSkillLoading,
          plan: applicableSkillPlan
        })
      ]
    ])
    if (model.linearConnected) {
      next.set(
        'linear',
        getLinearAgentSkillNavInstallStatus({
          skills: linearSkills,
          installed: linearSkillInstalled,
          loading: linearSkillLoading,
          plan: applicableSkillPlan
        })
      )
    }
    if (model.showDesktopOnlySettings) {
      next.set(
        'computer-use',
        getAgentSkillNavInstallStatus({
          name: COMPUTER_USE_SKILL_NAME,
          installed: computerUseSkillInstalled,
          loading: computerUseSkillLoading,
          plan: applicableSkillPlan
        })
      )
      if (model.settings) {
        next.set(
          'voice',
          model.voiceModelStatesLoading
            ? 'checking'
            : hasReadyVoiceModel(model.settings, model.modelStates)
              ? 'installed'
              : 'install'
        )
      }
    }
    return next
  }, [
    computerUseSkillInstalled,
    computerUseSkillLoading,
    linearSkillInstalled,
    linearSkillLoading,
    linearSkills,
    model.linearConnected,
    model.modelStates,
    model.settings,
    model.showDesktopOnlySettings,
    model.skillFreshnessApplies,
    model.skillPlan,
    model.voiceModelStatesLoading,
    orchestrationSkillInstalled,
    orchestrationSkillLoading
  ])
  const navSections = useMemo(
    () =>
      baseNavSections
        .filter((section) => MAKERMIND_SETTINGS_SECTION_IDS.has(section.id))
        .map((section) => {
          const installStatus = capabilityInstallStatusBySectionId.get(section.id)
          if (isMakerMindDesktop()) {
            const makerMindSection =
              section.id === 'general'
                ? {
                    title: t('makermind.settings.models', '模型'),
                    description: t(
                      'makermind.settings.modelsDescription',
                      '管理模型供应商，并选择当前使用的模型。'
                    ),
                    searchKeywords: ['模型', '供应商', 'API', '密钥', '模型服务']
                  }
                : section.id === 'servers'
                  ? {
                      title: t('makermind.settings.eda', '嘉立创 EDA'),
                      description: t(
                        'makermind.settings.edaDescription',
                        '连接本机嘉立创 EDA 专业版，并读取当前工程。'
                      ),
                      searchKeywords: ['嘉立创', 'EDA', '专业版', '工程', '器件', '网络'],
                      icon: CircuitBoard
                    }
                : section.id === 'git'
                  ? {
                      title: t('makermind.settings.versionControl', '工程版本管理'),
                      description: t(
                        'makermind.settings.versionControlDescription',
                        '管理当前工程文件的 Git 版本、提交记录和恢复点。'
                      ),
                      searchKeywords: ['Git', '版本', '提交', '历史', '恢复', '工程']
                    }
                  : section.id === 'appearance'
                    ? {
                        title: t('makermind.settings.appearance', '外观'),
                        description: t(
                          'makermind.settings.appearanceDescription',
                          '调整 MakerMind 的主题和界面外观。'
                        ),
                        searchKeywords: ['主题', '颜色', '浅色', '深色', '外观']
                      }
                    : section.id === 'shortcuts'
                      ? {
                          title: t('makermind.settings.shortcuts', '快捷键'),
                          description: t(
                            'makermind.settings.shortcutsDescription',
                            '调整聊天、标签页和常用操作的快捷键。'
                          ),
                          searchKeywords: ['快捷键', '键盘', '聊天', '标签页']
                        }
                      : section.id === 'privacy'
                        ? {
                            title: t('makermind.settings.privacy', '隐私与安全'),
                            description: t(
                              'makermind.settings.privacyDescription',
                              '查看诊断、遥测和工程数据保护选项。'
                            ),
                            searchKeywords: ['隐私', '安全', '诊断', '遥测', '数据']
                          }
                        : section.id === 'session-history'
                          ? {
                              title: t('makermind.settings.sessionHistory', '会话历史'),
                              description: t(
                                'makermind.settings.sessionHistoryDescription',
                                '管理本机保存的 AI 对话记录。'
                              ),
                              searchKeywords: ['会话', '历史', '对话', '记录']
                            }
                          : null
            if (makerMindSection) {
              return {
                ...section,
                ...makerMindSection,
                searchEntries: [],
                ...(installStatus ? { installStatus } : {})
              }
            }
          }
          return installStatus ? { ...section, installStatus } : section
        }),
    [baseNavSections, capabilityInstallStatusBySectionId, t]
  )
  const navSectionById = useMemo(
    () => new Map(navSections.map((section) => [section.id, section] as const)),
    [navSections]
  )
  const searchCandidates = useMemo(() => {
    // General sub-page rows carry anchors in descriptors, not in their search entries.
    const generalAnchorByTitle = new Map<string, string>([
      ...[...getGeneralWorkspaceSearchDescriptors(), ...getGeneralEditorSearchDescriptors()].map(
        (descriptor) => [descriptor.entry.title, descriptor.sectionId] as const
      ),
      ...GENERAL_SUB_PAGE_ENTRY_ANCHORS.map(
        ([page, anchor]) => [getGeneralSubPageTitle(page, translate), anchor] as const
      )
    ])
    return buildSettingsSearchResults(navSections, (section, entry) =>
      section.id === 'general' ? generalAnchorByTitle.get(entry.title) : undefined
    )
  }, [navSections])
  const sectionSearchEntriesById = useMemo(
    () =>
      new Map(
        navSections.map(
          (section) => [section.id, getSettingsSectionSearchEntries(section)] as const
        )
      ),
    [navSections]
  )
  const getSectionSearchEntries = useCallback(
    (sectionId: string) => sectionSearchEntriesById.get(sectionId) ?? EMPTY_SECTION_SEARCH_ENTRIES,
    [sectionSearchEntriesById]
  )

  const visibleNavSections = useMemo(() => {
    const rankedSections = rankSettingsSearchItems(
      model.settingsSearchQuery,
      navSections,
      (section) => sectionSearchEntriesById.get(section.id) ?? EMPTY_SECTION_SEARCH_ENTRIES
    ).map(({ item }) => item)
    const visible = [...rankedSections]
    for (const [id, dirty] of [
      ['git', model.hasUnsavedCommitPromptChanges || model.hasUnsavedBranchPromptChanges],
      ['chat', model.hasUnsavedChatPromptChanges]
    ] as const) {
      const section = navSectionById.get(id)
      if (dirty && section && !visible.some((item) => item.id === id)) {
        visible.push(section)
      }
    }
    return visible
  }, [
    model.hasUnsavedCommitPromptChanges,
    model.hasUnsavedBranchPromptChanges,
    model.hasUnsavedChatPromptChanges,
    navSectionById,
    navSections,
    sectionSearchEntriesById,
    model.settingsSearchQuery
  ])
  const visibleSectionIds = useMemo(
    () => new Set(visibleNavSections.map((section) => section.id)),
    [visibleNavSections]
  )
  const projectByRepoId = useMemo(() => {
    const projection = getProjectHostSetupProjectionFromState({
      repos: model.repos,
      projects: model.projects,
      projectHostSetups: model.projectHostSetups
    })
    const projectById = new Map(projection.projects.map((project) => [project.id, project]))
    const nextProjectByRepoId = new Map<string, (typeof projection.projects)[number]>()
    for (const setup of projection.setups) {
      const project = projectById.get(setup.projectId)
      if (project && setup.repoId.trim()) {
        nextProjectByRepoId.set(setup.repoId, project)
      }
    }
    return nextProjectByRepoId
  }, [model.projectHostSetups, model.projects, model.repos])
  // Pages come from every section, not the search-filtered list, so membership never shifts while typing.
  const pageRows = useMemo(
    () =>
      buildSettingsPageRows(
        navSections.filter((section) => section.group !== 'repositories'),
        t
      ),
    [navSections, t]
  )
  const pageNavGroups = useMemo(() => buildSettingsPageNavGroups(pageRows, t), [pageRows, t])
  const activePageSectionIds = useActivePageSectionIds(model, pageRows)
  const neededSectionIds = useMemo(
    () =>
      deriveNeededSectionIds({
        navSectionIds: navSections.map((section) => section.id),
        mountedSectionIds: model.mountedSectionIds,
        activeSectionIds: activePageSectionIds,
        pendingSectionId: interactions.pendingNavSectionRef.current,
        query: model.settingsSearchQuery,
        visibleSectionIds
      }),
    [
      activePageSectionIds,
      model.mountedSectionIds,
      interactions.pendingNavSectionRef,
      navSections,
      model.settingsSearchQuery,
      visibleSectionIds
    ]
  )

  const projectNavSections = useMemo<SettingsProjectNavSection[]>(() => {
    const projectBySection = new Map(
      model.settingsProjectList.map((project) => [`repo-${project.representativeRepoId}`, project])
    )
    const getHeaderRepo = createSettingsProjectHeaderRepoLookup(model.repos)
    return navSections.flatMap((section) => {
      if (section.group !== 'repositories') {
        return []
      }
      const project = projectBySection.get(section.id)
      if (!project) {
        return []
      }
      const repo = getHeaderRepo(project)
      return [
        {
          ...section,
          badgeColor: repo?.badgeColor,
          repoIcon: repo?.repoIcon,
          upstream: repo?.upstream,
          project
        }
      ]
    })
  }, [model.repos, model.settingsProjectList, navSections])
  const projectTree = useSettingsProjectTree({
    repoSections: projectNavSections,
    repos: model.repos,
    hookSettingsGroups: model.hookSettingsGroups
  })

  return {
    applyTheme,
    displayedGitUsername,
    navSections,
    pageRows,
    pageNavGroups,
    activePageSectionIds,
    projectNavSections,
    projectTree,
    getSectionSearchEntries,
    searchCandidates,
    visibleNavSections,
    visibleSectionIds,
    projectByRepoId,
    neededSectionIds
  }
}

export type SettingsNavigationModel = ReturnType<typeof useSettingsNavigationModel>
