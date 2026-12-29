import { structuredAgentSessionIdOfDraftScope } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { openAiVaultSessionLazily } from '@/lib/agent-session/open/open-ai-vault-session-lazily'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { startThread } from '@/components/sidebar/threads/start-thread'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store'

export type MakerMindOpenProjectResult = {
  project?: string
  path?: string
  workspacePath?: string
  [key: string]: unknown
}

function sameFolderPath(left: string | undefined, right: string): boolean {
  if (!left) {
    return false
  }
  return (
    left.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() ===
    right.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
  )
}

const chatKey = (path: string) =>
  'makermind.last-chat.' + path.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()

let bindingSequence = 0

export function rememberProjectChat(
  path: string,
  tabId: string,
  workspaceId?: string | null,
  scope?: string
) {
  try {
    const key = chatKey(path)
    localStorage.setItem(key, tabId)
    const sessionId = scope && structuredAgentSessionIdOfDraftScope(scope)
    if (workspaceId && sessionId) {
      localStorage.setItem(key + '.history', JSON.stringify({ tabId, workspaceId, sessionId }))
    }
  } catch {
    /* Native history remains available. */
  }
}

export async function bindMakerMindProject(
  result: MakerMindOpenProjectResult | undefined
): Promise<MakerMindOpenProjectResult | undefined> {
  const resolvedPath = result?.workspacePath || result?.path
  if (!resolvedPath) {
    return result
  }

  const sequence = ++bindingSequence
  window.dispatchEvent(new CustomEvent('makermind-project-ready', { detail: result }))
  const state = useAppStore.getState()
  let remembered: string | null = null
  try {
    if (typeof result?.previousPath === 'string' && result.previousPath) {
      for (const suffix of ['', '.history']) {
        const saved = localStorage.getItem(chatKey(result.previousPath) + suffix)
        if (saved) localStorage.setItem(chatKey(resolvedPath) + suffix, saved)
      }
    }
    remembered = localStorage.getItem(chatKey(resolvedPath))
  } catch {
    /* storage disabled */
  }
  if (remembered) {
    const folder = state.folderWorkspaces.find((item) =>
      state.tabsByWorktree[folderWorkspaceKey(item.id)]?.some(
        (tab) => tab.id === remembered && tab.viewMode === 'chat'
      )
    )
    if (folder) {
      const key = folderWorkspaceKey(folder.id)
      activateAndRevealWorkspace(key, {
        executionHostId: LOCAL_EXECUTION_HOST_ID,
        providesInitialSurface: true
      })
      if (useAppStore.getState().activeWorktreeId === key) {
        useAppStore.getState().setActiveTab(remembered)
        return result
      }
    }
  }
  if (remembered) {
    let history
    try {
      history = JSON.parse(localStorage.getItem(chatKey(resolvedPath) + '.history') || 'null')
    } catch {
      // A legacy or damaged bookmark should not prevent opening the project.
    }
    if (
      history?.tabId === remembered &&
      typeof history.sessionId === 'string' &&
      state.folderWorkspaces.some((item) => folderWorkspaceKey(item.id) === history.workspaceId)
    ) {
      let superseded = false
      const current = () => sequence === bindingSequence
      const reopen = (): Promise<boolean> =>
        openAiVaultSessionLazily(
          {
            structuredSession: { sessionId: history.sessionId, workspaceId: history.workspaceId },
            executionHostId: LOCAL_EXECUTION_HOST_ID
          },
          {
            current,
            retry: reopen,
            onSuperseded: () => {
              superseded = true
            }
          }
        )
      if ((await reopen()) || superseded || !current()) return result
    }
  }
  const existing = state.folderWorkspaces.find((workspace) =>
    sameFolderPath(workspace.folderPath, resolvedPath)
  )
  let folderWorkspace = existing
  if (!folderWorkspace) {
    const group =
      state.projectGroups.find(
        (entry) =>
          !entry.connectionId &&
          (!entry.executionHostId || entry.executionHostId === LOCAL_EXECUTION_HOST_ID)
      ) ?? (await appStoreActions.createProjectGroup('嘉立创工程', LOCAL_EXECUTION_HOST_ID))
    if (!group) {
      throw new Error('工程已在嘉立创 EDA 中打开，但无法创建 MakerMind 工程目录')
    }
    const created = await appStoreActions.createFolderWorkspace(
      {
        projectGroupId: group.id,
        name: result.project || '嘉立创工程',
        folderPath: resolvedPath,
        agentLaunchMode: 'structured',
        setupDecision: 'skip'
      },
      { runtimeEnvironmentId: null }
    )
    folderWorkspace = created?.folderWorkspace
  }
  if (!folderWorkspace) {
    throw new Error('工程已在嘉立创 EDA 中打开，但无法建立聊天工作区')
  }

  await startThread(
    {
      id: folderWorkspaceKey(folderWorkspace.id),
      hostId: LOCAL_EXECUTION_HOST_ID
    },
    () => sequence !== bindingSequence
  )
  return result
}

export async function openMakerMindProject(
  projectPath?: string
): Promise<MakerMindOpenProjectResult | undefined> {
  if (!window.makerMind) {
    throw new Error('MakerMind 本地服务不可用，请重启应用')
  }
  const result = (await window.makerMind(
    'open-project',
    projectPath ? { path: projectPath } : undefined
  )) as MakerMindOpenProjectResult | undefined
  return bindMakerMindProject(result)
}
