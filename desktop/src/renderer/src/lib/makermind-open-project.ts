import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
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
  return left.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() ===
    right.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
}

export async function bindMakerMindProject(
  result: MakerMindOpenProjectResult | undefined
): Promise<MakerMindOpenProjectResult | undefined> {
  const resolvedPath = result?.workspacePath || result?.path
  if (!resolvedPath) {
    return result
  }

  const state = useAppStore.getState()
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
      ) ??
      (await appStoreActions.createProjectGroup('嘉立创工程', LOCAL_EXECUTION_HOST_ID))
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
    () => false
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
