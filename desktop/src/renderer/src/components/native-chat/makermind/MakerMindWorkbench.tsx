import Landing from '@/components/onboarding/landing/Landing'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import './home.css'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react'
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
  useEffect(() => {
    const reveal = () => updateMakerMindWorkbenchLayout({ designOpen: true, chatOpen: true })
    window.addEventListener('makermind-project-ready', reveal)
    return () => window.removeEventListener('makermind-project-ready', reveal)
  }, [])
  const showDesign = project && (layout.designOpen || !activeTab)
  const showChat = !project || (layout.chatOpen && activeTab)
  const contentAvailable = Math.max(0, availableWidth - (project ? 38 : 0))
  const designWidth = showDesign
    ? showChat
      ? clampDesignWidth(
          layout.designWidth,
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
      const next = clampDesignWidth(startWidth + (moveEvent.clientX - startX), total, true)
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
    <div
      ref={rootRef}
      data-maker-mind-workbench={project ? 'project' : 'chat'}
      className="relative flex h-full min-h-0 min-w-0 w-full overflow-hidden"
    >
      <div
        className={
          showDesign ? `flex min-h-0 min-w-0 ${showChat ? 'shrink-0' : 'flex-1'}` : 'hidden'
        }
        style={showDesign && showChat ? { width: designWidth } : undefined}
      >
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
          onCollapse={() => updateMakerMindWorkbenchLayout({ designOpen: false })}
        />
      </div>
      {project && !showDesign ? (
        <aside className="flex w-8 shrink-0 flex-col items-center border-r border-border bg-sidebar py-2">
          {reserveHeaderSpace ? <div className="h-9 shrink-0" /> : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title="展开设计工作区"
            aria-label="展开设计工作区"
            onClick={() => updateMakerMindWorkbenchLayout({ designOpen: true })}
          >
            <PanelLeftOpen className="size-3.5" />
          </Button>
        </aside>
      ) : null}

      {showDesign && showChat ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整 AI 对话宽度"
          aria-valuemin={DESIGN_MIN_WIDTH}
          aria-valuemax={DESIGN_MAX_WIDTH}
          aria-valuenow={designWidth}
          tabIndex={0}
          title="拖动调整设计与对话宽度，双击恢复默认"
          className="w-1.5 shrink-0 cursor-col-resize border-x border-border/70 bg-muted/30 outline-none hover:bg-accent focus-visible:bg-ring"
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
              updateDesignBoundary(designWidth - 16)
            } else if (event.key === 'ArrowRight') {
              event.preventDefault()
              updateDesignBoundary(designWidth + 16)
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
          className={
            showChat
              ? `relative flex min-h-0 min-w-0 ${showDesign ? 'shrink-0' : 'flex-1'}`
              : 'hidden'
          }
          style={showChat && showDesign ? { width: chatWidth } : undefined}
        >
          {project && showChat ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="absolute right-1 top-1 z-30"
              title="收起 AI 对话"
              aria-label="收起 AI 对话"
              onClick={() => updateMakerMindWorkbenchLayout({ chatOpen: false })}
            >
              <PanelRightClose className="size-3.5" />
            </Button>
          ) : null}
          <div className="relative z-0 flex min-h-0 min-w-0 flex-1" inert={!project && !activeTab}>
            {chat}
          </div>
          {!project && !activeTab && chatVisible && <Landing />}
        </div>
      </TerminalWorkbenchContainer>

      {project && activeTab && (
        <aside className="flex w-8 shrink-0 flex-col items-center border-l border-border bg-sidebar py-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title={showChat ? '收起对话边栏' : '展开 AI 对话'}
            aria-label={showChat ? '收起对话边栏' : '展开 AI 对话'}
            onClick={() => updateMakerMindWorkbenchLayout({ chatOpen: !showChat })}
          >
            {showChat ? (
              <PanelRightClose className="size-3.5" />
            ) : (
              <PanelRightOpen className="size-3.5" />
            )}
          </Button>
        </aside>
      )}
    </div>
  )
}
