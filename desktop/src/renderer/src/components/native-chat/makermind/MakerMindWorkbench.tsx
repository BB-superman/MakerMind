import { startThread } from '@/components/sidebar/threads/start-thread'
import { toast } from 'sonner'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import './home.css'
import { ProductFlow, StageNav, StageWorkspace } from './ProductFlow'
import { DesignProvider } from './DesignActivity'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftRight, PanelLeftOpen, PanelRightOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TerminalWorkbenchContainer } from '@/components/terminal/workbench/TerminalWorkbenchContainer'
import { MakerMindDesignWorkspace } from './MakerMindDesignWorkspace'
import {
  DESIGN_DEFAULT_WIDTH,
  DESIGN_MAX_WIDTH,
  DESIGN_MIN_WIDTH,
  CHAT_DEFAULT_WIDTH,
  CHAT_MIN_WIDTH,
  clampDesignWidth,
  updateMakerMindWorkbenchLayout,
  useMakerMindWorkbenchLayout
} from '@/lib/makermind-workbench-layout'

import { DocumentPreview } from './DocumentPreview'
export function MakerMindWorkbench({
  reserveHeaderSpace = false,
  chat,
  chatVisible
}: {
  reserveHeaderSpace?: boolean
  chat: ReactNode
  chatVisible: boolean
}): React.JSX.Element {
  const workspace = useAppStoreKey('activeWorktreeId')
  // The workspace may seed a blank shell before the user chooses an agent.
  const hasAgentTerminal = useAppStoreKey('tabsByWorktree', (tabs) =>
    Boolean(workspace && tabs[workspace]?.some((tab) => tab.launchAgent))
  )
  const hasChat = useAppStoreKey('unifiedTabsByWorktree', (tabs) =>
    Boolean(
      workspace &&
      tabs[workspace]?.some(
        (tab) => tab.contentType === 'agent-session' || tab.contentType === 'room'
      )
    )
  )
  const activeTab = hasChat || hasAgentTerminal
  const layout = useMakerMindWorkbenchLayout()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [availableWidth, setAvailableWidth] = useState(0)

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const measure = (): void => setAvailableWidth(root.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  const [project, setProject] = useState(false)
  const showDesign = project && layout.designOpen
  const showChat = !project || layout.chatOpen || !showDesign
  const overlay = showDesign && showChat && availableWidth > 0 && availableWidth < 900
  const contentAvailable = Math.max(0, availableWidth - (project && showChat && showDesign ? 6 : 0))
  const designWidth = showDesign
    ? showChat
      ? clampDesignWidth(
          contentAvailable - layout.chatWidth,
          contentAvailable > 0 ? contentAvailable : DESIGN_MAX_WIDTH + CHAT_MIN_WIDTH,
          true
        )
      : Math.max(DESIGN_MIN_WIDTH, contentAvailable)
    : 0
  const chatWidth = showChat ? Math.max(CHAT_MIN_WIDTH, contentAvailable - designWidth) : 0
  const updateDesignBoundary = (desired: number): void => {
    const total = contentAvailable || DESIGN_MAX_WIDTH + CHAT_MIN_WIDTH
    const bounded = clampDesignWidth(desired, total, true)
    updateMakerMindWorkbenchLayout({
      designWidth: bounded,
      chatWidth: Math.max(CHAT_MIN_WIDTH, total - bounded)
    })
  }

  const beginResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = designWidth
    const move = (moveEvent: PointerEvent): void => {
      const total = contentAvailable || DESIGN_MAX_WIDTH + CHAT_MIN_WIDTH
      const maxDesign = Math.min(
        DESIGN_MAX_WIDTH,
        Math.max(DESIGN_MIN_WIDTH, total - CHAT_MIN_WIDTH)
      )
      const next = clampDesignWidth(
        startWidth + (layout.chatOnLeft ? -1 : 1) * (moveEvent.clientX - startX),
        total,
        true
      )
      const bounded = Math.min(maxDesign, next)
      updateMakerMindWorkbenchLayout({
        designWidth: bounded,
        chatWidth: Math.max(CHAT_MIN_WIDTH, total - bounded)
      })
    }
    const stop = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop, { once: true })
    window.addEventListener('pointercancel', stop, { once: true })
  }

  useEffect(() => {
    if (!layout.designOpen && !layout.chatOpen) {
      updateMakerMindWorkbenchLayout({ chatOpen: true })
    }
  }, [layout.chatOpen, layout.designOpen])

  return (
    <DesignProvider narrow={availableWidth > 0 && availableWidth < 900}>
      <ProductFlow project={project}>
      <div
        ref={rootRef}
        data-maker-mind-workbench={project ? 'project' : 'chat'}
        className={`relative flex h-full min-h-0 min-w-0 w-full overflow-hidden ${overlay ? '[&>[data-terminal-workbench-container]]:flex-none' : ''}`}
      >
        {project && (
          <div className="absolute inset-x-0 top-0 z-40 flex h-9 items-center gap-1 border-b bg-background px-2">
            <StageNav />
            {!overlay && showDesign && showChat && (
              <Button
                size="icon-xs"
                variant="ghost"
                title="切换对话与画布位置"
                aria-label="切换对话与画布位置"
                onClick={() => updateMakerMindWorkbenchLayout({ chatOnLeft: !layout.chatOnLeft })}
              >
                <ArrowLeftRight />
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              aria-label={showChat ? '收起 AI 对话' : '展开 AI 对话'}
              aria-pressed={showChat}
              onClick={() =>
                updateMakerMindWorkbenchLayout({ chatOpen: !showChat, designOpen: true })
              }
            >
              <PanelLeftOpen />
              {showChat ? '收起对话' : '展开对话'}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              aria-label={showDesign ? '收起设计工作区' : '展开设计工作区'}
              aria-pressed={showDesign}
              onClick={() =>
                updateMakerMindWorkbenchLayout({ designOpen: !showDesign, chatOpen: true })
              }
            >
              <PanelRightOpen />
              {showDesign ? '收起画布' : '展开画布'}
            </Button>
          </div>
        )}
        <div
          className={
            showDesign
              ? `flex min-h-0 min-w-0 ${showChat && !overlay ? 'shrink-0' : 'flex-1'} ${project && showChat && !overlay && layout.chatOnLeft ? 'order-2' : ''}`
              : 'hidden'
          }
          style={
            showDesign && showChat && !overlay
              ? { width: designWidth, marginTop: project ? 36 : 0 }
              : project
                ? { marginTop: 36 }
                : undefined
          }
        >
          <StageWorkspace>
          <MakerMindDesignWorkspace
            onDesignChange={setProject}
            reserveHeaderSpace={reserveHeaderSpace}
            inspectorHeight={layout.inspectorHeight}
            inspectorOpen={layout.inspectorOpen}
            onInspectorHeightChange={(inspectorHeight) =>
              updateMakerMindWorkbenchLayout({ inspectorHeight })
            }
            onInspectorOpenChange={(inspectorOpen) =>
              updateMakerMindWorkbenchLayout({ inspectorOpen })
            }
            onCollapse={() => updateMakerMindWorkbenchLayout({ designOpen: false, chatOpen: true })}
          />
          </StageWorkspace>
        </div>
        {showDesign && showChat && !overlay ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="调整 AI 对话宽度"
            aria-valuemin={DESIGN_MIN_WIDTH}
            aria-valuemax={DESIGN_MAX_WIDTH}
            aria-valuenow={designWidth}
            tabIndex={0}
            title="拖动调整设计与对话宽度，双击恢复默认"
            className={`w-1.5 shrink-0 cursor-col-resize border-x border-border/70 bg-muted/30 outline-none hover:bg-accent focus-visible:bg-ring ${project && layout.chatOnLeft ? 'order-1' : ''}`}
            onPointerDown={beginResize}
            onDoubleClick={() =>
              updateMakerMindWorkbenchLayout({
                designWidth: DESIGN_DEFAULT_WIDTH,
                chatWidth: CHAT_DEFAULT_WIDTH
              })
            }
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault()
                updateDesignBoundary(designWidth - (layout.chatOnLeft ? -16 : 16))
              } else if (event.key === 'ArrowRight') {
                event.preventDefault()
                updateDesignBoundary(designWidth + (layout.chatOnLeft ? -16 : 16))
              } else if (event.key === 'Home') {
                event.preventDefault()
                updateMakerMindWorkbenchLayout({
                  designWidth: DESIGN_DEFAULT_WIDTH,
                  chatWidth: CHAT_DEFAULT_WIDTH
                })
              }
            }}
          />
        ) : null}

        <TerminalWorkbenchContainer isVisible={chatVisible && showChat}>
          <div
            className={`relative flex min-h-0 min-w-0 ${showChat && showDesign && !overlay ? 'shrink-0' : 'flex-1'} ${project && showDesign && !overlay && layout.chatOnLeft ? 'order-0' : ''} ${showChat ? '' : 'hidden'}`}
            style={
              overlay
                ? {
                    position: 'absolute',
                    inset: layout.chatOnLeft ? '36px auto 0 0' : '36px 0 0 auto',
                    width: 'min(100%, 380px)',
                    zIndex: 35,
                    background: 'var(--background)',
                    borderInlineStart: layout.chatOnLeft ? undefined : '1px solid var(--border)',
                    borderInlineEnd: layout.chatOnLeft ? '1px solid var(--border)' : undefined
                  }
                : showChat && showDesign
                  ? { width: chatWidth, flex: 1, marginTop: project ? 36 : 0 }
                  : project
                    ? { marginTop: 36 }
                    : undefined
            }
          >
            <div className="relative z-0 flex min-h-0 min-w-0 flex-1" inert={!activeTab}>
              {chat}
            </div>
            {!activeTab && chatVisible && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background p-4 text-sm">
                <strong>{project ? '询问当前工程' : '开始一次对话'}</strong>
                <Button
                  onClick={() =>
                    void startThread(
                      workspace ? { id: workspace, hostId: LOCAL_EXECUTION_HOST_ID } : null,
                      () => false,
                      undefined,
                      'pi'
                    ).catch((e) => toast.error(String(e)))
                  }
                >
                  新建对话
                </Button>
                <span className="text-xs text-muted-foreground">也可以从下方的历史对话继续</span>
              </div>
            )}
          </div>
        </TerminalWorkbenchContainer>
      </div>
      <DocumentPreview/>
      </ProductFlow>
    </DesignProvider>
  )
}
