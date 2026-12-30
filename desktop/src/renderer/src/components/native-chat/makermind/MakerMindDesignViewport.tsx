import { MakerMindLogo } from '@/components/brand/MakerMindLogo'
import { useEffect, useRef, useState } from 'react'
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 8
const ZOOM_STEP = 1.25

type ViewState = {
  zoom: number
  pan: { x: number; y: number }
}

const INITIAL_VIEW: ViewState = { zoom: 1, pan: { x: 0, y: 0 } }

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))
}

export function zoomViewportAt(
  zoom: number,
  pan: { x: number; y: number },
  clientX: number,
  clientY: number,
  nextZoomInput: number
): { zoom: number; pan: { x: number; y: number } } {
  const nextZoom = clampZoom(nextZoomInput)
  const ratio = nextZoom / zoom
  return {
    zoom: nextZoom,
    pan: {
      x: clientX - (clientX - pan.x) * ratio,
      y: clientY - (clientY - pan.y) * ratio
    }
  }
}

export function MakerMindDesignViewport({
  src,
  alt,
  documentId,
  showWaitingMark = true,
  onRefresh = () => {}
}: {
  src: string | null
  alt: string
  documentId: string
  showWaitingMark?: boolean
  onRefresh?: () => void
}): React.JSX.Element {
  const [view, setView] = useState<ViewState>(INITIAL_VIEW)
  const [dragging, setDragging] = useState(false)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const movedRef = useRef(false)
  const { zoom, pan } = view
  const hasImage = Boolean(src)

  useEffect(() => {
    setView(INITIAL_VIEW)
    dragRef.current = null
    setDragging(false)
  }, [documentId])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport || !hasImage) return
    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = viewport.getBoundingClientRect()
      const cursorX = event.clientX - (rect.left + rect.width / 2)
      const cursorY = event.clientY - (rect.top + rect.height / 2)
      const factor = Math.exp(-event.deltaY * 0.0015)
      setView((current) =>
        zoomViewportAt(current.zoom, current.pan, cursorX, cursorY, current.zoom * factor)
      )
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [hasImage])

  const zoomBy = (factor: number, clientX = 0, clientY = 0): void => {
    setView((current) =>
      zoomViewportAt(current.zoom, current.pan, clientX, clientY, current.zoom * factor)
    )
  }

  const reset = (): void => {
    setView(INITIAL_VIEW)
  }

  return (
    <div
      ref={viewportRef}
      role="region"
      aria-label="实时画面缩放与平移"
      tabIndex={0}
      title={src ? '单击刷新画面，滚轮缩放，按住左键拖动，双击复位' : undefined}
      className={cn(
        'relative h-full w-full touch-none overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        src && (dragging ? 'cursor-grabbing' : 'cursor-grab')
      )}
      onPointerDown={(event) => {
        if (!src || event.button !== 0 || (event.target as HTMLElement).closest('button')) return
        event.preventDefault()
        event.currentTarget.setPointerCapture?.(event.pointerId)
        movedRef.current = false
        dragRef.current = {
          x: event.clientX,
          y: event.clientY,
          panX: pan.x,
          panY: pan.y
        }
        setDragging(true)
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current
        if (!drag) return
        if (Math.abs(event.clientX - drag.x) > 4 || Math.abs(event.clientY - drag.y) > 4) {
          movedRef.current = true
        }
        setView((current) => ({
          ...current,
          pan: {
            x: drag.panX + event.clientX - drag.x,
            y: drag.panY + event.clientY - drag.y
          }
        }))
      }}
      onPointerUp={(event) => {
        if (!dragRef.current) return
        dragRef.current = null
        setDragging(false)
        event.currentTarget.releasePointerCapture?.(event.pointerId)
      }}
      onPointerCancel={() => {
        dragRef.current = null
        setDragging(false)
      }}
      onLostPointerCapture={() => {
        dragRef.current = null
        setDragging(false)
      }}
      onDoubleClick={(event) => {
        if (!(event.target as HTMLElement).closest('button')) reset()
      }}
      onClick={(event) => {
        if (!src || movedRef.current || (event.target as HTMLElement).closest('button')) return
        onRefresh()
      }}
      onKeyDown={(event) => {
        if (!src) return
        if (event.key === '+' || event.key === '=') {
          event.preventDefault()
          zoomBy(ZOOM_STEP)
        } else if (event.key === '-') {
          event.preventDefault()
          zoomBy(1 / ZOOM_STEP)
        } else if (event.key === '0') {
          event.preventDefault()
          reset()
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault()
          setView((current) => ({
            ...current,
            pan: { ...current.pan, x: current.pan.x - 24 }
          }))
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          setView((current) => ({
            ...current,
            pan: { ...current.pan, x: current.pan.x + 24 }
          }))
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          setView((current) => ({
            ...current,
            pan: { ...current.pan, y: current.pan.y - 24 }
          }))
        } else if (event.key === 'ArrowDown') {
          event.preventDefault()
          setView((current) => ({
            ...current,
            pan: { ...current.pan, y: current.pan.y + 24 }
          }))
        }
      }}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          className="pointer-events-none h-full w-full max-w-none select-none object-contain"
          draggable={false}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            imageRendering: 'auto'
          }}
        />
      ) : (
        <div className="grid h-full place-items-center px-6 text-center text-xs text-muted-foreground">
          <div>
            {showWaitingMark && <MakerMindLogo width={52} className="mx-auto mb-3" />}
            正在等待嘉立创 EDA 返回实时画面…
          </div>
        </div>
      )}

      {src ? (
        <div
          className="absolute bottom-2 right-2 flex items-center gap-0.5 rounded-md border border-white/10 bg-black/65 p-0.5 text-white/85 shadow-sm backdrop-blur-sm"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title="缩小画面"
            aria-label="缩小画面"
            className="text-white/80 hover:bg-white/15 hover:text-white"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span
            className="min-w-11 text-center text-2xs tabular-nums"
            aria-label={`当前缩放 ${Math.round(zoom * 100)}%`}
          >
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title="放大画面"
            aria-label="放大画面"
            className="text-white/80 hover:bg-white/15 hover:text-white"
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title="复位画面"
            aria-label="复位画面"
            className="text-white/80 hover:bg-white/15 hover:text-white"
            onClick={reset}
          >
            <Maximize2 className="size-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  )
}
