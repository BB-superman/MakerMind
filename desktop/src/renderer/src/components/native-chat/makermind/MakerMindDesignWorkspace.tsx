import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CircuitBoard,
  FileText,
  Layers3,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import {
  MAKERMIND_DESIGN_REFRESH_EVENT,
  type MakerMindDesignComponent,
  type MakerMindLiveDesign
} from '@/lib/makermind-design'

function componentSignature(component: MakerMindDesignComponent): string {
  return [
    component.name,
    component.manufacturerId,
    component.footprint,
    component.x,
    component.y,
    component.rotation
  ].join('|')
}

function documentIcon(type: number): React.JSX.Element {
  return type === 3 ? (
    <Layers3 className="size-3.5 text-status-success" />
  ) : (
    <FileText className="size-3.5 text-sky-500" />
  )
}

export function MakerMindDesignWorkspace(): React.JSX.Element | null {
  const [snapshot, setSnapshot] = useState<MakerMindLiveDesign | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [error, setError] = useState('')
  const [changedRefs, setChangedRefs] = useState<Set<string>>(() => new Set())
  const inFlight = useRef(false)
  const previous = useRef<Map<string, string>>(new Map())
  const flashTimer = useRef<number | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    if (!window.makerMind || inFlight.current) return
    inFlight.current = true
    try {
      const next = (await window.makerMind('design-live')) as MakerMindLiveDesign
      if (next?.project) {
        const nextMap = new Map(
          next.components.map((component) => [component.ref, componentSignature(component)])
        )
        const changed = new Set<string>()
        if (previous.current.size > 0) {
          for (const [ref, signature] of nextMap) {
            if (previous.current.has(ref) && previous.current.get(ref) !== signature) {
              changed.add(ref)
            }
          }
        }
        previous.current = nextMap
        if (changed.size > 0) {
          setChangedRefs(changed)
          if (flashTimer.current !== null) window.clearTimeout(flashTimer.current)
          flashTimer.current = window.setTimeout(() => setChangedRefs(new Set()), 1800)
        }
      } else {
        previous.current = new Map()
        setChangedRefs(new Set())
      }
      setSnapshot(next)
      setError('')
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      inFlight.current = false
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), 2200)
    const onRefresh = (): void => void refresh()
    window.addEventListener(MAKERMIND_DESIGN_REFRESH_EVENT, onRefresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(MAKERMIND_DESIGN_REFRESH_EVENT, onRefresh)
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current)
    }
  }, [refresh])

  if (!snapshot?.project || snapshot.boards.length === 0) return null

  if (collapsed) {
    return (
      <aside className="flex w-9 shrink-0 flex-col items-center border-r border-border bg-sidebar py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title="展开设计工作区"
          aria-label="展开设计工作区"
          onClick={() => setCollapsed(false)}
        >
          <PanelLeftOpen className="size-3.5" />
        </Button>
      </aside>
    )
  }

  const current = snapshot.currentDocument
  const isPcb = current?.type === 3
  const activeBoard =
    snapshot.boards.find(
      (board) =>
        board.pcb?.id === current?.id ||
        board.schematic?.pages.some((page) => page.id === current?.id)
    ) || snapshot.boards[0]

  return (
    <aside
      aria-label="嘉立创工程设计工作区"
      data-testid="makermind-design-workspace"
      className="flex h-full min-h-0 w-[clamp(340px,40%,620px)] min-w-[340px] max-w-[620px] shrink-0 flex-col border-r border-border bg-background"
    >
      <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-2.5">
        <CircuitBoard className="size-3.5 shrink-0 text-status-success" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">设计工作区</div>
          <div className="truncate text-2xs text-muted-foreground">
            {snapshot.project.name}
            {activeBoard ? ` · ${activeBoard.name}` : ''}
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
          <span className="size-1.5 rounded-full bg-status-success motion-safe:animate-pulse" />
          实时
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title="刷新实时画面"
          aria-label="刷新实时画面"
          onClick={() => void refresh()}
        >
          <RefreshCw className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title="收起设计工作区"
          aria-label="收起设计工作区"
          onClick={() => setCollapsed(true)}
        >
          <PanelLeftClose className="size-3.5" />
        </Button>
      </header>

      <div className="flex min-h-[180px] flex-1 flex-col bg-[#0b0d10]">
        <div className="relative min-h-0 flex-1 overflow-hidden">
          {snapshot.preview?.base64 ? (
            <img
              src={`data:${snapshot.preview.mime};base64,${snapshot.preview.base64}`}
              alt={`${current?.name || '当前文档'} 实时画面`}
              className="h-full w-full object-contain"
              draggable={false}
            />
          ) : (
            <div className="grid h-full place-items-center px-6 text-center text-xs text-muted-foreground">
              {current ? '正在等待嘉立创 EDA 返回实时画面…' : '请在左侧工程树中选择原理图页或 PCB'}
            </div>
          )}
          {current ? (
            <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1.5 rounded border border-white/10 bg-black/65 px-2 py-1 text-2xs text-white/85 backdrop-blur-sm">
              {documentIcon(current.type)}
              <span className="max-w-48 truncate">{current.name}</span>
              <span className="text-white/45">只读实时预览</span>
            </div>
          ) : null}
        </div>
      </div>

      <section className="flex max-h-[46%] min-h-[170px] shrink-0 flex-col border-t border-border bg-background">
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-2.5">
          {current ? (
            documentIcon(current.type)
          ) : (
            <CircuitBoard className="size-3.5 text-muted-foreground" />
          )}
          <span className="min-w-0 flex-1 truncate text-xs font-medium">
            {current ? current.name : '工程概览'}
          </span>
          <span className="text-2xs text-muted-foreground">
            {snapshot.components.length} 个器件
            {isPcb ? ` · ${snapshot.nets.length} 个网络` : ''}
          </span>
          <span className="text-2xs text-muted-foreground">
            {new Date(snapshot.updatedAt).toLocaleTimeString('zh-CN', {
              hour12: false,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit'
            })}
          </span>
        </div>

        {isPcb && snapshot.nets.length > 0 ? (
          <div className="flex max-h-16 shrink-0 flex-wrap gap-1 overflow-y-auto border-b border-border px-2.5 py-1.5">
            {snapshot.nets.map((net) => (
              <span
                key={net}
                className="rounded border border-border bg-muted/35 px-1.5 py-0.5 text-2xs text-muted-foreground"
              >
                {net}
              </span>
            ))}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto">
          {snapshot.components.length > 0 ? (
            <table className="w-full border-collapse text-left text-2xs">
              <thead className="sticky top-0 z-[1] bg-background text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-2.5 py-1.5 font-medium">位号</th>
                  <th className="px-2 py-1.5 font-medium">值/型号</th>
                  {isPcb ? (
                    <>
                      <th className="px-2 py-1.5 font-medium">封装</th>
                      <th className="px-2 py-1.5 font-medium">X</th>
                      <th className="px-2 py-1.5 font-medium">Y</th>
                      <th className="px-2 py-1.5 font-medium">角度</th>
                    </>
                  ) : (
                    <>
                      <th className="px-2 py-1.5 font-medium">制造商料号</th>
                      <th className="px-2 py-1.5 font-medium">封装</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {snapshot.components.map((component) => (
                  <tr
                    key={component.ref}
                    className={cn(
                      'border-b border-border/60 transition-colors duration-700',
                      changedRefs.has(component.ref) && 'bg-accent'
                    )}
                  >
                    <td className="px-2.5 py-1.5 font-medium">{component.ref}</td>
                    <td className="max-w-44 truncate px-2 py-1.5" title={component.name}>
                      {component.name || component.manufacturerId || '—'}
                    </td>
                    {isPcb ? (
                      <>
                        <td className="max-w-36 truncate px-2 py-1.5" title={component.footprint}>
                          {component.footprint || '—'}
                        </td>
                        <td className="px-2 py-1.5 tabular-nums">
                          {typeof component.x === 'number' ? component.x.toFixed(2) : '—'}
                        </td>
                        <td className="px-2 py-1.5 tabular-nums">
                          {typeof component.y === 'number' ? component.y.toFixed(2) : '—'}
                        </td>
                        <td className="px-2 py-1.5 tabular-nums">{component.rotation ?? 0}°</td>
                      </>
                    ) : (
                      <>
                        <td
                          className="max-w-36 truncate px-2 py-1.5"
                          title={component.manufacturerId}
                        >
                          {component.manufacturerId || '—'}
                        </td>
                        <td className="max-w-32 truncate px-2 py-1.5" title={component.footprint}>
                          {component.footprint || '—'}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="grid h-full min-h-24 place-items-center text-2xs text-muted-foreground">
              {current ? '当前文档没有读取到器件' : '暂无活动文档'}
            </div>
          )}
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="shrink-0 border-t border-destructive/30 px-2.5 py-1 text-2xs text-destructive"
        >
          {error}
        </div>
      ) : null}
    </aside>
  )
}
