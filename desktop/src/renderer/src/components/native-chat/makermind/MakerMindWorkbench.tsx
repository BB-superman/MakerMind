import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TerminalWorkbenchContainer } from '@/components/terminal/workbench/TerminalWorkbenchContainer'
import { MakerMindDesignWorkspace } from './MakerMindDesignWorkspace'
import {
  DESIGN_DEFAULT_WIDTH,
  DESIGN_MAX_WIDTH,
  DESIGN_MIN_WIDTH,
  clampDesignWidth,
  updateMakerMindWorkbenchLayout,
  useMakerMindWorkbenchLayout
} from '@/lib/makermind-workbench-layout'

export function MakerMindWorkbench({
  chat,
  chatVisible
}: {
  chat: ReactNode
  chatVisible: boolean
}): React.JSX.Element {
  const layout = useMakerMindWorkbenchLayout()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [availableWidth, setAvailableWidth] = useState(0)
  const [designAvailable, setDesignAvailable] = useState(false)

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

  const showDesign = designAvailable && layout.designOpen
  const showChat = layout.chatOpen
  const designWidth = showChat
    ? clampDesignWidth(
        layout.designWidth,
        availableWidth > 0 ? availableWidth : DESIGN_MAX_WIDTH + 360,
        true
      )
    : DESIGN_MAX_WIDTH

  const beginResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = designWidth
    const move = (moveEvent: PointerEvent): void => {
      const next = clampDesignWidth(
        startWidth + (moveEvent.clientX - startX),
        availableWidth || DESIGN_MAX_WIDTH + 360,
        true
      )
      updateMakerMindWorkbenchLayout({ designWidth: next })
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

  const onAvailabilityChange = useCallback((available: boolean): void => {
    setDesignAvailable(available)
  }, [])

  useEffect(() => {
    if (designAvailable && !layout.designOpen && !layout.chatOpen) {
      updateMakerMindWorkbenchLayout({ chatOpen: true })
    }
  }, [designAvailable, layout.chatOpen, layout.designOpen])

  return (
    <div
      ref={rootRef}
      data-maker-mind-workbench=""
      className="relative flex h-full min-h-0 min-w-0 w-full overflow-hidden"
    >
      <div
        className={showDesign ? 'flex min-h-0 min-w-0 shrink-0' : 'hidden'}
        style={showDesign ? { width: showChat ? designWidth : '100%' } : undefined}
      >
        <MakerMindDesignWorkspace
          inspectorHeight={layout.inspectorHeight}
          inspectorOpen={layout.inspectorOpen}
          onInspectorHeightChange={(inspectorHeight) =>
            updateMakerMindWorkbenchLayout({ inspectorHeight })
          }
          onInspectorOpenChange={(inspectorOpen) =>
            updateMakerMindWorkbenchLayout({ inspectorOpen })
          }
          onCollapse={() => updateMakerMindWorkbenchLayout({ designOpen: false })}
          onAvailabilityChange={onAvailabilityChange}
        />
      </div>
      {designAvailable && !layout.designOpen ? (
        <aside className="flex w-8 shrink-0 flex-col items-center border-r border-border bg-sidebar py-2">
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
          aria-label="调整设计工作区宽度"
          aria-valuemin={DESIGN_MIN_WIDTH}
          aria-valuemax={DESIGN_MAX_WIDTH}
          aria-valuenow={designWidth}
          tabIndex={0}
          title="拖动调整宽度，双击恢复默认"
          className="w-1.5 shrink-0 cursor-col-resize border-x border-border/70 bg-muted/30 outline-none hover:bg-accent focus-visible:bg-ring"
          onPointerDown={beginResize}
          onDoubleClick={() =>
            updateMakerMindWorkbenchLayout({ designWidth: DESIGN_DEFAULT_WIDTH })
          }
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              event.preventDefault()
              updateMakerMindWorkbenchLayout({
                designWidth: clampDesignWidth(
                  designWidth - 16,
                  availableWidth || DESIGN_MAX_WIDTH + 360,
                  true
                )
              })
            } else if (event.key === 'ArrowRight') {
              event.preventDefault()
              updateMakerMindWorkbenchLayout({
                designWidth: clampDesignWidth(
                  designWidth + 16,
                  availableWidth || DESIGN_MAX_WIDTH + 360,
                  true
                )
              })
            } else if (event.key === 'Home') {
              event.preventDefault()
              updateMakerMindWorkbenchLayout({ designWidth: DESIGN_DEFAULT_WIDTH })
            }
          }}
        />
      ) : null}

      {!showChat ? (
        <div className="grid min-w-0 flex-1 place-items-center px-6 text-center text-xs text-muted-foreground">
          <div>
            <div className="font-medium text-foreground">AI 对话区域已收起</div>
            <div className="mt-1">点击右侧按钮恢复对话，设计工作区会保留当前状态。</div>
          </div>
        </div>
      ) : null}
      <TerminalWorkbenchContainer isVisible={chatVisible && showChat}>
        {chat}
      </TerminalWorkbenchContainer>

      <aside className="flex w-8 shrink-0 flex-col items-center border-l border-border bg-sidebar py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title={showChat ? '收起 AI 对话' : '展开 AI 对话'}
          aria-label={showChat ? '收起 AI 对话' : '展开 AI 对话'}
          onClick={() => updateMakerMindWorkbenchLayout({ chatOpen: !showChat })}
        >
          {showChat ? (
            <PanelRightClose className="size-3.5" />
          ) : (
            <PanelRightOpen className="size-3.5" />
          )}
        </Button>
      </aside>
    </div>
  )
}
