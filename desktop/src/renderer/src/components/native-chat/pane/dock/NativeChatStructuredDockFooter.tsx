import { visibleRequest } from '@/lib/makermind-prepare-message'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { folderWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import { toast } from 'sonner'
import { HomeHeading, ProjectActions } from '@/components/onboarding/landing/Landing'
import { ConversationCard } from '../../makermind/ConversationCard'
import { useEffect, type RefObject } from 'react'
import { BotServerOutageCard } from '@/components/bots/BotServerOutageCard'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { NativeChatComposer } from '../../composer/NativeChatComposer'
import type { NativeChatComposerHandle } from '../../composer/native-chat-composer-types'
import { NativeChatInstallSlot } from '../../host-access/NativeChatInstallSlot'
import type { NativeChatStructuredViewProps } from '../../native-chat-view-types'
import { NativeChatDockStandaloneJoinedCardSlot } from './native-chat-dock-joined-card'
import { isMakerMindDesktop } from '@/lib/makermind-product-policy'
import { setMakerMindVisibleChatScope } from '@/lib/makermind-chat-references'

type ComposerProps = Parameters<typeof NativeChatComposer>[0]

/** Bottom of a structured chat's dock: standalone joined card (when no joinable surface is shown),
 *  bot server outage recovery, agent install slot, and the chat composer. */
export function NativeChatStructuredDockFooter({
  welcome,
  pane,
  paneKey,
  composerRef,
  composerShown,
  botServerDown,
  hostOutage,
  install,
  setupFailedInCard,
  composerStopControls,
  steerHead,
  transport,
  notices,
  messages
}: {
  welcome?: boolean
  pane: Omit<NativeChatStructuredViewProps, 'mode'>
  paneKey: string
  composerRef: RefObject<NativeChatComposerHandle | null>
  composerShown: boolean
  botServerDown: boolean
  hostOutage: Parameters<typeof BotServerOutageCard>[0]['outage'] | null
  install: Parameters<typeof NativeChatInstallSlot>[0]['install'] & {
    unavailableHint?: string
  }
  setupFailedInCard: boolean
  composerStopControls: Partial<ComposerProps>
  steerHead: ComposerProps['steerHead']
  transport: ComposerProps['structuredTransport']
  notices: ComposerProps['notices']
  messages: NonNullable<ComposerProps['recallSource']>['messages']
}): React.JSX.Element {
  const draftScopeKey = structuredAgentSessionDraftScopeKey(pane.sessionId)
  const path = useAppStoreKey('folderWorkspaces', folders =>
    folders.find(folder => folderWorkspaceKey(folder.id) === transport?.worktreeId)?.folderPath)
  const managed = Boolean(path && isMakerMindDesktop())
  useEffect(() => {
    if (!managed || !window.makerMind || !path || !messages.length) return
    const save = () => {
      void window.makerMind?.('project-chat', {
        action:'transcript', path, tabId:pane.tabId, sessionId:pane.sessionId, workspaceId:transport?.worktreeId,
        messages:messages.map(({id,role,timestamp,blocks}) => ({
          id,role,timestamp,text:visibleRequest(blocks.filter(block => block.type === 'text').map(block => block.text).join('\n'))
        }))
      }).catch(error => toast.error(String(error)))
    }
    const timer = window.setTimeout(save, 300)
    window.addEventListener('pagehide',save)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pagehide',save)
    }
  }, [managed,messages,path,pane.sessionId,pane.tabId,transport?.worktreeId])
  useEffect(() => {
    if (!isMakerMindDesktop()) return
    setMakerMindVisibleChatScope(draftScopeKey, pane.isVisible)
    return () => setMakerMindVisibleChatScope(draftScopeKey, false)
  }, [draftScopeKey, pane.isVisible])
  return (
    <>
      <NativeChatDockStandaloneJoinedCardSlot />
      {welcome && (
        <div data-mm-home-only="" className="mb-4 shrink-0">
          <HomeHeading chat />
        </div>
      )}
      {composerShown && pane.isVisible && isMakerMindDesktop() && (
        <ConversationCard
          productOnly={pane.agent !== 'pi'}
          key={draftScopeKey}
          tabId={pane.tabId}
          scope={draftScopeKey}
          worktreeId={transport?.worktreeId}
        />
      )}
      {botServerDown && hostOutage ? (
        <BotServerOutageCard key={hostOutage.environmentId} outage={hostOutage} />
      ) : null}
      {composerShown && <NativeChatInstallSlot install={install} inCard={setupFailedInCard} />}
      {composerShown ? (
        <NativeChatComposer
          ref={composerRef}
          terminalTabId={pane.tabId}
          paneKey={paneKey}
          draftScopeKey={draftScopeKey}
          targetPtyId={null}
          agent={pane.agent}
          {...composerStopControls}
          unavailableHint={install.unavailableHint}
          steerHead={steerHead}
          structuredTransport={transport}
          notices={notices}
          recallSource={{ messages, withoutImageMarkers: true }}
        />
      ) : null}
      {welcome && (
        <div data-mm-home-only="" className="mt-3 flex shrink-0 flex-col items-center gap-5">
          <ProjectActions />
        </div>
      )}
    </>
  )
}
