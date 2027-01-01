import { readQuickAgent, type QuickAgent } from '@/lib/makermind-quick-agent'
import { confirmDraftTransfer } from '../../onboarding/landing/confirm-draft-transfer'
import { prepareMakerMindMessage, stageContext } from '@/lib/makermind-prepare-message'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { getRuntimeEnvironmentRegistration } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import { toast } from 'sonner'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { translate } from '@/i18n/i18n'
import { getDetectionTargetIdentityForWorktree } from '@/lib/agent-session/launch/inventory/agent-detection-target-inventory'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { resolveDefaultAgentForWorktreeNewTab } from '@/lib/agent-session/launch/shortcuts/agent-tab-shortcuts'
import { activateAndRevealWorkspaceWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { reportAgentWorkspaceActivation } from '@/lib/workspace/activation/worktree-activation-outcome'
import { getResolvedExecutionHostIdForWorktree } from '@/lib/workspace/ownership/resolved-worktree-execution-host'
import {
  type ExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  parseRoutableExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { normalizeDefaultWorktreeHostId } from '../../../../../shared/execution-host/default-worktree-host'
import { THREAD_HOME_REQUEST } from '../../../../../shared/folder-workspaces/thread-home'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'

export type ThreadDestination = { id: string; hostId: ExecutionHostId } | null

export function createThreadOwnerChangeCheck(hostId: ExecutionHostId) {
  const host = parseRoutableExecutionHostId(hostId)
  const profile = useAppStore.getState().activeOrcaProfileId
  const registration = () =>
    host?.kind === 'runtime' ? getRuntimeEnvironmentRegistration(host.environmentId) : undefined
  const owner = registration()
  return () =>
    !host || owner !== registration() || useAppStore.getState().activeOrcaProfileId !== profile
}

export async function startThread(
  destination: ThreadDestination,
  cancelled: () => boolean,
  initialDraft?: string,
  requestedAgent?: QuickAgent,
  surface: 'chat' | 'terminal' = 'chat',
  chatSessionOptions?: Readonly<Record<string,string>>
) {
  const initial = useAppStore.getState()
  const { settings, activeWorktreeId } = initial
  if (!settings) {
    throw new Error(translate('threads.loading', 'Wait for settings to load and try again.'))
  }
  const localAgent = requestedAgent ?? (window.makerMind ? readQuickAgent() : undefined)
  if (
    localAgent &&
    settings.disabledTuiAgents?.includes(localAgent) &&
    (!destination || destination.hostId === LOCAL_EXECUTION_HOST_ID)
  )
    throw Error('该智能体已停用，请重新选择或在设置中启用。')
  const hostId =
    destination?.hostId ??
    (requestedAgent || (localAgent && localAgent !== 'pi') ? LOCAL_EXECUTION_HOST_ID : undefined) ??
    normalizeDefaultWorktreeHostId(settings.defaultWorktreeHostId) ??
    initial.activeWorkspaceExecutionHostId ??
    getResolvedExecutionHostIdForWorktree(initial, activeWorktreeId) ??
    LOCAL_EXECUTION_HOST_ID
  const host = parseRoutableExecutionHostId(hostId)
  if (!host || (!destination && host.kind === 'ssh')) {
    throw new Error(
      translate(
        'threads.host',
        'Home is unavailable on this host. Start in an open workspace instead.'
      )
    )
  }
  const stale = createThreadOwnerChangeCheck(host.id)
  const superseded = () => {
    const state = useAppStore.getState()
    return (
      cancelled() ||
      stale() ||
      state.activeWorktreeId !== activeWorktreeId ||
      state.activeWorkspaceExecutionHostId !== initial.activeWorkspaceExecutionHostId ||
      selectFrontTab(state)?.id !== selectFrontTab(initial)?.id ||
      state.activeTabId !== initial.activeTabId ||
      state.activeView !== initial.activeView
    )
  }
  let worktreeId = destination?.id
  if (!destination) {
    const home = await appStoreActions.createFolderWorkspace(
      { projectGroupId: THREAD_HOME_REQUEST, agentLaunchMode: 'structured' },
      { runtimeEnvironmentId: host.kind === 'runtime' ? host.environmentId : null }
    )
    if (superseded()) {
      if (requestedAgent) throw Error('工作区已切换，请重新选择智能体。')
      if (initialDraft) throw Error('工作区已切换，想法已保留，请重新发送。')
      return
    }
    if (!home) {
      throw new Error(translate('threads.homeError', 'Could not open Home.'))
    }
    worktreeId = folderWorkspaceKey(home.folderWorkspace.id)
  }
  if (cancelled() || !worktreeId) {
    if (requestedAgent) throw Error('工作区已切换，请重新选择智能体。')
    if (initialDraft) throw Error('工作区已切换，想法已保留，请重新发送。')
    return
  }
  // Resolve inventory for the selected copy before changing the user's actual selection.
  const destinationId = worktreeId
  const launchState = () => ({
    ...useAppStore.getState(),
    activeWorktreeId: destinationId,
    activeWorkspaceExecutionHostId: host.id
  })
  const selected = useAppStore.getState().getKnownWorktreeById(worktreeId, host.id)
  if (
    !selected ||
    selected.isArchived ||
    selected.isBare ||
    selected.botOwner ||
    selected.orchestrationProvenance ||
    getResolvedExecutionHostIdForWorktree(launchState(), worktreeId) !== host.id
  ) {
    throw new Error(
      translate('threads.unavailable', 'That workspace is unavailable. Choose another workspace.')
    )
  }
  const target = getDetectionTargetIdentityForWorktree(launchState(), worktreeId)
  const agent =
    host.id === LOCAL_EXECUTION_HOST_ID && localAgent
      ? localAgent
      : await resolveDefaultAgentForWorktreeNewTab(launchState, worktreeId)
  if (superseded()) {
    if (requestedAgent) throw Error('工作区已切换，请重新选择智能体。')
    if (initialDraft) throw Error('工作区已切换，想法已保留，请重新发送。')
    return
  }
  if (!agent) {
    if (initialDraft) throw Error('未找到可用的默认助手，请检查模型设置。想法已保留。')
    toast.error(
      translate(
        'threads.noAgent',
        'Choose an available default agent in Settings to start a thread.'
      )
    )
    return
  }
  let opening = false
  const result = launchAgentInNewTabWithOutcome({
    ...(window.makerMind ? { requestedSurface: surface } : {}),
    ...(surface==='chat' && chatSessionOptions ? {chatSessionOptions}:{}),
    ...(initialDraft
      ? {
          prompt: initialDraft,
          promptDelivery: 'submit-after-ready' as const,
          preparePrompt: async (sessionId: string) => {
            const scope = structuredAgentSessionDraftScopeKey(sessionId)
            await window.makerMind?.('chat-session', { scope, action: 'home' })
            if (agent !== 'pi') {
              const instruction = await stageContext(scope,initialDraft)
              await window.makerMind?.('chat-session', { scope, action:'recognize-product', text:initialDraft })
              return { text: initialDraft + instruction }
            }
            const tag = await prepareMakerMindMessage(scope, initialDraft)
            return { text: initialDraft + tag }
          }
        }
      : {}),
    requestId: createNonSecureContextUuid(),
    agent,
    worktreeId: destinationId,
    workspaceExecutionHostId: host.id,
    // The launcher may still be waiting for the host to choose chat or terminal.
    beforeSurfaceOpen: () => {
      if (superseded()) {
        return false
      }
      const state = launchState()
      const current = state.getKnownWorktreeById(destinationId, host.id)
      if (
        !current ||
        current.isArchived ||
        current.isBare ||
        current.botOwner ||
        current.orchestrationProvenance ||
        current.path !== selected.path ||
        target !== getDetectionTargetIdentityForWorktree(state, destinationId) ||
        getResolvedExecutionHostIdForWorktree(state, destinationId) !== host.id
      ) {
        toast.error(translate('threads.moved', 'Workspace host changed. Try again.'))
        return false
      }
      const outcome = activateAndRevealWorkspaceWithOutcome(destinationId, {
        executionHostId: host.id,
        providesInitialSurface: true,
        revealInSidebar: false,
        clearSidebarFilters: false
      })
      opening = reportAgentWorkspaceActivation(outcome, agent)
      return opening
    }
  })
  if (surface === 'terminal') {
    if (!result || 'refused' in result) throw Error('终端未启动，请检查本机命令和工作区。')
    return
  }
  if (
    requestedAgent &&
    (!result ||
      !('structuredSettlement' in result) ||
      (await result.structuredSettlement)?.kind !== 'structured')
  ) {
    throw Error('无法启动智能体，请检查本机安装和登录状态。')
  }
  if (initialDraft && (!result || 'refused' in result))
    throw Error('无法打开原生聊天，请检查模型设置后重试。输入内容已保留。')
  if (initialDraft && result && 'structuredSettlement' in result) {
    await confirmDraftTransfer(await result.structuredSettlement)
  } else if (!opening && result && 'structuredSettlement' in result) {
    await result.structuredSettlement
  }
  if (initialDraft && !opening) throw Error('聊天工作区已切换，请重新发送。')
}
