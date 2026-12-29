import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircuitBoard,
  FileText,
  Layers3,
  LocateFixed,
  PanelLeftClose,
  Plus,
  RefreshCw
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import type { MakerMindDesignComponent, MakerMindLiveDesign } from '@/lib/makermind-design'
import {
  INSPECTOR_DEFAULT_HEIGHT,
  INSPECTOR_MIN_HEIGHT,
  clampInspectorHeight
} from '@/lib/makermind-workbench-layout'
import {
  activeMakerMindChatScope,
  makerMindReferenceTarget,
  referenceFromComponent,
  referenceFromNet,
  toggleMakerMindReference,
  updateMakerMindReferencesFromSnapshot,
  useMakerMindChatReferences
} from '@/lib/makermind-chat-references'
import { MakerMindDesignViewport } from './MakerMindDesignViewport'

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

export function MakerMindDesignWorkspace({
  inspectorHeight = INSPECTOR_DEFAULT_HEIGHT,
  inspectorOpen = true,
  onInspectorHeightChange = () => {},
  onInspectorOpenChange = () => {},
  onCollapse = () => {},
  onAvailabilityChange = () => {}
}: {
  inspectorHeight?: number
  inspectorOpen?: boolean
  onInspectorHeightChange?: (height: number) => void
  onInspectorOpenChange?: (open: boolean) => void
  onCollapse?: () => void
  onAvailabilityChange?: (available: boolean) => void
} = {}): React.JSX.Element | null {
  const [snapshot, setSnapshot] = useState<MakerMindLiveDesign | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyTarget, setBusyTarget] = useState('')
  const [inspectorTab, setInspectorTab] = useState<'nets' | 'layers' | 'components' | 'overview'>('nets')
  const [previewMode, setPreviewMode] = useState<'2d' | '3d'>('2d')
  const [selectedNet, setSelectedNet] = useState('')
  const [componentFilter, setComponentFilter] = useState<'all' | 'top' | 'bottom'>('all')
  const [componentQuery, setComponentQuery] = useState('')
  const [layerBusy, setLayerBusy] = useState(false)
  const [layerPreset, setLayerPreset] = useState<'all' | 'top' | 'bottom' | 'copper'>('all')
  const [changedRefs, setChangedRefs] = useState<Set<string>>(() => new Set())
  const rootRef = useRef<HTMLElement | null>(null)
  const activeChatScope = activeMakerMindChatScope()
  const references = useMakerMindChatReferences(activeChatScope)
  const inFlight = useRef(false)
  const previewInFlight = useRef(false)
  const previous = useRef<Map<string, string>>(new Map())
  const flashTimer = useRef<number | null>(null)

  const refresh = useCallback(async (): Promise<boolean> => {
    if (!window.makerMind || inFlight.current) return false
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
      const scope = activeMakerMindChatScope()
      if (scope) updateMakerMindReferencesFromSnapshot(scope, next)
      setError('')
      return true
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
      return false
    } finally {
      inFlight.current = false
    }
  }, [])

  const refreshPreview = useCallback(async (): Promise<void> => {
    if (!window.makerMind || previewInFlight.current) return
    previewInFlight.current = true
    try {
      const next = (await window.makerMind('design-preview', { mode: previewMode })) as {
        projectUuid?: string
        documentId?: string
        preview?: MakerMindLiveDesign['preview']
        updatedAt?: number
      }
      if (!next?.preview) return
      setSnapshot((current) => {
        if (
          !current?.project ||
          current.project.uuid !== next.projectUuid ||
          current.currentDocument?.id !== next.documentId
        ) {
          return current
        }
        return {
          ...current,
          preview: next.preview ?? current.preview,
          updatedAt: next.updatedAt || current.updatedAt
        }
      })
    } catch {
      // The next regular refresh owns visible error reporting.
    } finally {
      previewInFlight.current = false
    }
  }, [previewMode])

  useEffect(() => {
    void refresh()
    return () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current)
    }
  }, [refresh])

  const refreshAll = useCallback(async (attempts = 1): Promise<void> => {
    let ready = false
    for (let attempt = 0; attempt < attempts; attempt++) {
      ready = await refresh()
      if (ready) break
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)))
      }
    }
    if (!ready) return
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
    await refreshPreview()
  }, [refresh, refreshPreview])

  useEffect(
    () =>
      window.makerMindOn?.('mm:wish-progress', (payload: { stage?: string; message?: string }) => {
        if (payload?.stage === 'generated') {
          window.setTimeout(() => void refreshAll(5), 120)
          setNotice('AI 许愿工程已生成，正在读取嘉立创 EDA 实际内容')
        } else if (payload?.stage === 'failed') {
          setNotice(payload.message || 'AI 许愿生成失败，草稿保持不变')
        }
      }) || (() => {}),
    [refreshAll]
  )

  useEffect(() => {
    const onProjectReady = (): void => {
      void refreshAll(5)
    }
    window.addEventListener('makermind-project-ready', onProjectReady)
    return () => window.removeEventListener('makermind-project-ready', onProjectReady)
  }, [refreshAll])

  const changePreviewMode = async (mode: '2d' | '3d'): Promise<void> => {
    if (!window.makerMind || mode === previewMode) return
    setPreviewMode(mode)
    try {
      const next = (await window.makerMind('design-preview', { mode })) as {
        preview?: MakerMindLiveDesign['preview']
        updatedAt?: number
      }
      if (next?.preview) {
        setSnapshot((current) => current ? { ...current, preview: next.preview ?? null, updatedAt: next.updatedAt || current.updatedAt } : current)
      }
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    }
  }

  const applyLayerPreset = async (preset: 'all' | 'top' | 'bottom' | 'copper'): Promise<void> => {
    if (!window.makerMind || layerBusy) return
    const inner = (snapshot?.pcbLayers || []).filter((layer) => layer.id >= 15 && layer.id <= 44).map((layer) => layer.id)
    const ids = preset === 'top' ? [1, 3, 4, 11] : preset === 'bottom' ? [2, 3, 4, 11] : preset === 'copper' ? [1, 2, ...inner] : [1, 2, 3, 4, 11, ...inner]
    setLayerBusy(true)
    try {
      const next = (await window.makerMind('design-layer-view', { layers: ids })) as { preview?: MakerMindLiveDesign['preview']; updatedAt?: number }
      setLayerPreset(preset)
      if (next?.preview) setSnapshot((current) => current ? { ...current, preview: next.preview ?? null, updatedAt: next.updatedAt || current.updatedAt } : current)
      setNotice('')
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setLayerBusy(false)
    }
  }

  const highlightNet = async (name: string): Promise<void> => {
    setSelectedNet(name)
    if (!window.makerMind || !isPcb) return
    try {
      const next = (await window.makerMind('design-net-highlight', { name })) as { preview?: MakerMindLiveDesign['preview']; updatedAt?: number }
      if (next?.preview) setSnapshot((current) => current ? { ...current, preview: next.preview ?? null, updatedAt: next.updatedAt || current.updatedAt } : current)
      setNotice('')
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    }
  }

  useEffect(() => {
    onAvailabilityChange(Boolean(snapshot?.project && snapshot.boards.length > 0))
  }, [onAvailabilityChange, snapshot])

  if (!snapshot?.project || snapshot.boards.length === 0) return null

  const current = snapshot.currentDocument
  const isPcb = current?.type === 3
  const activeBoard =
    snapshot.boards.find(
      (board) =>
        board.pcb?.id === current?.id ||
        board.schematic?.pages.some((page) => page.id === current?.id)
    ) || snapshot.boards[0]
  const visibleComponents = snapshot.components.filter((component) => {
    if (componentFilter === 'top' && component.layer !== 1) return false
    if (componentFilter === 'bottom' && component.layer !== 2) return false
    const query = componentQuery.trim().toLowerCase()
    return !query || component.ref.toLowerCase().includes(query) || (component.name || '').toLowerCase().includes(query) || (component.manufacturerId || '').toLowerCase().includes(query)
  })

  const resizeInspectorTo = (value: number): void => {
    const available = rootRef.current?.clientHeight || 0
    if (available > 0) onInspectorHeightChange(clampInspectorHeight(value, available))
  }

  const beginInspectorDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    const startY = event.clientY
    const startHeight = inspectorHeight
    const move = (moveEvent: PointerEvent): void => {
      resizeInspectorTo(startHeight + (startY - moveEvent.clientY))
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

  const addReference = (
    reference: ReturnType<typeof referenceFromComponent> | ReturnType<typeof referenceFromNet>
  ): void => {
    const result = toggleMakerMindReference(activeChatScope, reference)
    if (result === 'limit') setNotice('最多同时引用 12 个工程对象，请先移除一个标签')
    else if (result === 'unavailable') setNotice('请先打开 MakerMind 对话输入框')
    else setNotice('')
  }

  const focusReference = async (
    reference: ReturnType<typeof referenceFromComponent> | ReturnType<typeof referenceFromNet>
  ): Promise<void> => {
    const target = makerMindReferenceTarget(reference)
    if (!target || !window.makerMind || busyTarget) return
    setBusyTarget(reference.key)
    setError('')
    setNotice('')
    try {
      const result = (await window.makerMind('eda-focus-object', { target })) as {
        selected?: boolean
        zoomed?: boolean
        crossProbed?: boolean
        activated?: boolean
        warning?: string
      }
      if (result?.warning) setNotice(result.warning)
      else if (result && result.activated === false)
        setNotice('对象已定位，但未能自动切换到嘉立创 EDA 窗口')
      requestAnimationFrame(() => void refresh())
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusyTarget('')
    }
  }

  const focusCurrentDocument = async (): Promise<void> => {
    if (!current || !window.makerMind || busyTarget) return
    const target = {
      kind: 'document',
      projectUuid: snapshot.project!.uuid,
      boardId: activeBoard!.id,
      documentId: current.id
    }
    setBusyTarget(`document:${current.id}`)
    setError('')
    setNotice('')
    try {
      const result = (await window.makerMind('eda-focus-object', { target })) as {
        activated?: boolean
      }
      if (result?.activated === false) setNotice('文档已打开，但未能自动切换到嘉立创 EDA 窗口')
      requestAnimationFrame(() => void refresh())
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusyTarget('')
    }
  }

  return (
    <aside
      ref={rootRef}
      aria-label="嘉立创工程设计工作区"
      data-testid="makermind-design-workspace"
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background"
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
        {isPcb ? (
          <span className="inline-flex overflow-hidden rounded border border-border">
            {(['2d', '3d'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={cn('px-1.5 py-0.5 text-2xs', previewMode === mode ? 'bg-accent text-foreground' : 'text-muted-foreground')}
                onClick={() => void changePreviewMode(mode)}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </span>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title="在嘉立创 EDA 中编辑当前文档"
          aria-label="在嘉立创 EDA 中编辑当前文档"
          disabled={!current || Boolean(busyTarget)}
          onClick={() => void focusCurrentDocument()}
        >
          <LocateFixed className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title="刷新实时画面"
          aria-label="刷新实时画面"
          onClick={() => void refreshAll()}
        >
          <RefreshCw className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title="收起设计工作区"
          aria-label="收起设计工作区"
          onClick={onCollapse}
        >
          <PanelLeftClose className="size-3.5" />
        </Button>
      </header>

      <div className="flex min-h-[180px] flex-1 flex-col bg-[#0b0d10]">
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <MakerMindDesignViewport
            src={
              snapshot.preview?.base64
                ? `data:${snapshot.preview.mime};base64,${snapshot.preview.base64}`
                : null
            }
            alt={`${current?.name || '当前文档'} 实时画面`}
            documentId={current?.id || ''}
            onRefresh={refreshAll}
          />
          {current ? (
            <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1.5 rounded border border-white/10 bg-black/65 px-2 py-1 text-2xs text-white/85 backdrop-blur-sm">
              {documentIcon(current.type)}
              <span className="max-w-48 truncate">{current.name}</span>
              <span className="text-white/45">可缩放 · 只读预览</span>
            </div>
          ) : null}
        </div>
      </div>

      {inspectorOpen ? (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="调整实时画面与检查区高度"
          aria-valuemin={INSPECTOR_MIN_HEIGHT}
          aria-valuenow={inspectorHeight}
          tabIndex={0}
          title="拖动调整高度，双击恢复默认"
          className="h-1.5 shrink-0 cursor-row-resize border-t border-border bg-muted/35 outline-none hover:bg-accent focus-visible:bg-ring"
          onPointerDown={beginInspectorDrag}
          onDoubleClick={() => resizeInspectorTo(INSPECTOR_DEFAULT_HEIGHT)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault()
              resizeInspectorTo(inspectorHeight + 16)
            } else if (event.key === 'ArrowDown') {
              event.preventDefault()
              resizeInspectorTo(inspectorHeight - 16)
            } else if (event.key === 'Home') {
              event.preventDefault()
              resizeInspectorTo(INSPECTOR_DEFAULT_HEIGHT)
            }
          }}
        />
      ) : null}

      <section
        className={cn(
          'flex shrink-0 flex-col border-t border-border bg-background',
          inspectorOpen && 'min-h-[140px] max-h-[70%]'
        )}
        style={inspectorOpen ? { height: inspectorHeight } : undefined}
      >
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
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title={inspectorOpen ? '收起检查区' : '展开检查区'}
            aria-label={inspectorOpen ? '收起检查区' : '展开检查区'}
            onClick={() => onInspectorOpenChange(!inspectorOpen)}
          >
            {inspectorOpen ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronUp className="size-3.5" />
            )}
          </Button>
        </div>
        <div role="tablist" className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
          {([
            ['nets', '网络'],
            ...(isPcb ? [['layers', '图层']] : []),
            ['components', '器件'],
            ['overview', isPcb ? '概览' : '页信息']
          ] as Array<[typeof inspectorTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={inspectorTab === id}
              className={cn('rounded px-2 py-1 text-2xs', inspectorTab === id ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-accent/50')}
              onClick={() => {
                setInspectorTab(id)
                if (id === 'components' && !isPcb) setComponentFilter('all')
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {inspectorOpen && inspectorTab === 'nets' ? (
          <div className="min-h-0 flex-1 overflow-auto p-2">
            <div className="mb-2 text-2xs text-muted-foreground">
              {selectedNet ? `当前网络：${selectedNet}` : '选择网络以高亮对应焊盘和走线'}
            </div>
            {isPcb && snapshot.nets.length > 0 ? (
          <div className="flex max-h-16 shrink-0 flex-wrap gap-1 overflow-y-auto border-b border-border px-2.5 py-1.5">
            {snapshot.nets.map((net) => {
              const reference = referenceFromNet(snapshot, activeBoard!.id, net)
              const referenced = references.some((item) => item.key === reference.key)
              return (
                <button
                  key={net}
                  type="button"
                  title="单击加入或移除聊天引用，双击在嘉立创 EDA 中定位网络"
                  disabled={Boolean(busyTarget)}
                  aria-pressed={referenced}
                  className={cn(
                    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs transition-colors',
                    selectedNet === net || referenced
                      ? 'border-primary/55 bg-primary/10 text-foreground'
                      : 'border-border bg-muted/35 text-muted-foreground hover:bg-accent'
                  )}
                  onClick={(event) => {
                    if (event.detail <= 1) {
                      addReference(reference)
                      void highlightNet(net)
                    }
                  }}
                  onDoubleClick={() => void focusReference(reference)}
                >
                  {referenced ? <Check className="size-2.5" /> : null}
                  {net}
                </button>
              )
            })}
          </div>
            ) : <div className="text-2xs text-muted-foreground">当前文档没有网络数据</div>}
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'layers' && isPcb ? (
          <div className="min-h-0 flex-1 overflow-auto p-2.5 text-2xs">
            <div className="mb-2 flex flex-wrap gap-1">
              {([['all','全部重要图层'],['top','顶层'],['bottom','底层'],['copper','仅铜层']] as const).map(([id,label]) => (
                <button key={id} type="button" disabled={layerBusy} className={cn('rounded border px-1.5 py-1', layerPreset === id ? 'border-primary/55 bg-primary/10' : 'border-border text-muted-foreground')} onClick={() => void applyLayerPreset(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="grid gap-1 text-muted-foreground">
              <div>顶层铜 · 底层铜 · 丝印 · 板框与尺寸</div>
              {(snapshot.pcbLayers || []).some((layer) => layer.id >= 15 && layer.id <= 44) ? <details><summary className="cursor-pointer">内层铜（{ (snapshot.pcbLayers || []).filter((layer) => layer.id >= 15 && layer.id <= 44).length } 层）</summary><div className="mt-1 pl-3">{(snapshot.pcbLayers || []).filter((layer) => layer.id >= 15 && layer.id <= 44).map((layer) => layer.name).join('、')}</div></details> : null}
            </div>
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'overview' ? (
          <div className="min-h-0 flex-1 overflow-auto p-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>文档：{current?.name || '—'}</div>
              <div>器件：{snapshot.components.length}</div>
              <div>{isPcb ? '网络' : '图页'}：{isPcb ? snapshot.nets.length : snapshot.boards.reduce((total, board) => total + (board.schematic?.pages.length || 0), 0)}</div>
              <div>铜层：{isPcb ? (snapshot.pcbLayers || []).filter((layer) => layer.type === 'SIGNAL').length : '—'}</div>
            </div>
            <div className="mt-3 text-2xs text-muted-foreground">最近刷新：{new Date(snapshot.updatedAt).toLocaleTimeString('zh-CN', { hour12: false })}</div>
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'components' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {isPcb ? (
              <div className="flex shrink-0 items-center gap-1 border-b border-border p-1.5">
                <input value={componentQuery} onChange={(event) => setComponentQuery(event.target.value)} placeholder="搜索位号或型号" className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-2 text-2xs outline-none" />
                {([['all','全部'],['top','顶层'],['bottom','底层']] as const).map(([id,label]) => (
                  <button key={id} type="button" className={cn('rounded px-1.5 py-1 text-2xs', componentFilter === id ? 'bg-accent text-foreground' : 'text-muted-foreground')} onClick={() => setComponentFilter(id)}>{label}</button>
                ))}
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-auto">
            {visibleComponents.length > 0 ? (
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
                    <th className="px-2 py-1.5 text-right font-medium">对话 / EDA</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleComponents.map((component) => {
                    const reference = referenceFromComponent(snapshot, activeBoard!.id, component)
                    const referenced = references.some((item) => item.key === reference.key)
                    const edaSelected =
                      snapshot.selection?.documentId === current?.id &&
                      snapshot.selection?.componentRefs.includes(component.ref)
                    const busy = busyTarget === reference.key
                    return (
                      <tr
                        key={component.ref}
                        tabIndex={0}
                        aria-selected={referenced}
                        title="单击加入或移除聊天引用，双击在嘉立创 EDA 中定位并编辑"
                        className={cn(
                          'cursor-pointer border-b border-border/60 outline-none transition-colors duration-700 hover:bg-accent/45 focus-visible:bg-accent/55',
                          changedRefs.has(component.ref) && 'bg-accent',
                          edaSelected && 'bg-sky-500/10',
                          referenced && 'bg-primary/10'
                        )}
                        onClick={(event) => {
                          if (event.detail <= 1) addReference(reference)
                        }}
                        onDoubleClick={() => void focusReference(reference)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            addReference(reference)
                          }
                        }}
                      >
                        <td className="px-2.5 py-1.5 font-medium">
                          <span className="inline-flex items-center gap-1">
                            {component.ref}
                            {edaSelected ? (
                              <span
                                title="当前在嘉立创 EDA 中选中"
                                className="inline-flex items-center rounded bg-sky-500/15 px-1 text-[10px] text-sky-500"
                              >
                                EDA
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="max-w-44 truncate px-2 py-1.5" title={component.name}>
                          {component.name || component.manufacturerId || '—'}
                        </td>
                        {isPcb ? (
                          <>
                            <td
                              className="max-w-36 truncate px-2 py-1.5"
                              title={component.footprint}
                            >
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
                            <td
                              className="max-w-32 truncate px-2 py-1.5"
                              title={component.footprint}
                            >
                              {component.footprint || '—'}
                            </td>
                          </>
                        )}
                        <td className="px-2 py-1 text-right">
                          <span className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              title={referenced ? '从聊天引用移除' : '加入聊天引用'}
                              aria-label={
                                referenced ? `移除 ${component.ref} 引用` : `引用 ${component.ref}`
                              }
                              className={cn(
                                'grid size-6 place-items-center rounded hover:bg-accent',
                                referenced ? 'text-primary' : 'text-muted-foreground'
                              )}
                              onClick={(event) => {
                                event.stopPropagation()
                                addReference(reference)
                              }}
                            >
                              {referenced ? (
                                <Check className="size-3" />
                              ) : (
                                <Plus className="size-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              title="在嘉立创 EDA 中定位并编辑"
                              aria-label={`在嘉立创 EDA 中编辑 ${component.ref}`}
                              disabled={Boolean(busyTarget)}
                              className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                              onClick={(event) => {
                                event.stopPropagation()
                                void focusReference(reference)
                              }}
                            >
                              <LocateFixed className={cn('size-3', busy && 'animate-pulse')} />
                            </button>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <div className="grid h-full min-h-24 place-items-center text-2xs text-muted-foreground">
                {current ? '当前文档没有读取到器件' : '暂无活动文档'}
              </div>
            )}
            </div>
          </div>
        ) : null}
      </section>

      {error ? (
        <div
          role="alert"
          className="shrink-0 border-t border-destructive/30 px-2.5 py-1 text-2xs text-destructive"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          className="shrink-0 border-t border-status-warning-text/25 px-2.5 py-1 text-2xs text-status-warning-text"
        >
          {notice}
        </div>
      ) : null}
    </aside>
  )
}
