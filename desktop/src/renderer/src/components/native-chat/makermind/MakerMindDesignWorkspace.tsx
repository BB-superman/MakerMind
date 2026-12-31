import { useCanvasPublisher } from './DesignActivity'
import { selectProjectLayout } from '@/lib/makermind-workbench-layout'
import { MakerMindLogo } from '@/components/brand/MakerMindLogo'
import { CollapsedSidebarHeaderSpacer } from '@/app-shell/chrome/CollapsedSidebarHeaderSpacer'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircuitBoard,
  FileText,
  Layers3,
  LoaderCircle,
  LocateFixed,
  PanelLeftClose,
  Plus,
  RefreshCw,
  ShieldCheck,
  TriangleAlert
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

type DesignOperation = {
  state: 'opening' | 'switching'
  progress: number
  message: string
  name?: string
  cached?: boolean
}

type ReviewObject = {
  kind?: string
  id?: string
  ref?: string
  pin?: string
  net?: string
  name?: string
  pageId?: string
  pageName?: string
  boardId?: string
}

type ReviewFinding = {
  id: string
  ruleId: string
  category?: string
  severity: 'error' | 'warning' | 'info'
  title: string
  message: string
  objects?: ReviewObject[]
  evidence?: Record<string, unknown>
  suggestion?: string
  recommendation?: string
  confidence?: string
  evidenceSource?: string
}

type ReviewReport = {
  id: string
  generatedAt: number
  trigger?: string
  project?: { uuid?: string; name?: string; path?: string }
  summary?: {
    status?: 'failed' | 'passed_with_warnings' | 'passed'
    passed?: boolean
    errors?: number
    warnings?: number
    info?: number
    total?: number
  }
  stats?: {
    boards?: number
    pages?: number
    components?: number
    nets?: number
    pcbComponents?: number
    pcbNets?: number
  }
  findings?: ReviewFinding[]
  officialChecks?: { schematicDrcRuns?: number; pcbDrcRuns?: number }
  sources?: Record<string, unknown>
  persistenceError?: string
}

type BomQuality = {
  status: 'verified' | 'low-quality' | 'unknown'
  score: number | null
  trusted: boolean
  issues?: string[]
}

type BomRow = {
  key: string
  refs: string[]
  quantity: number
  fittedQuantity: number
  dnp: boolean
  value: string
  footprint: string
  mpn: string
  manufacturer: string
  missingMpn: boolean
  issues: string[]
  price: { status: string; amount: number | null; currency: string | null }
  lifecycle?: { status?: string }
  package?: { code?: string | null; pinCount?: number | null; source?: string }
  pinCount?: number | null
  quality: BomQuality
  evidenceSource?: { kind?: string; version?: string; importedAt?: number | null }
  alternates?: Array<{ mpn?: string; manufacturer?: string; reason?: string }>
}

type BomView = {
  schemaVersion: number
  generatedAt: number
  project?: { uuid?: string; name?: string }
  rows?: BomRow[]
  excluded?: Array<{ ref: string; reason: string; value?: string; footprint?: string }>
  summary?: {
    bomComponents?: number
    fittedQuantity?: number
    lineCount?: number
    dnpComponents?: number
    missingMpnLines?: number
    unknownEvidenceLines?: number
    trustedEvidenceLines?: number
    lowQualityLines?: number
    priceStatus?: string
  }
}

type PipelineCheck = {
  id: string
  label: string
  status: 'passed' | 'failed' | 'warning' | 'not-run' | 'api-limited'
  reason?: string
}

type PipelineReviewItem = {
  id: string
  ruleId: string
  severity: 'error' | 'warning' | 'info'
  title: string
  message: string
  status: 'open' | 'fixed' | 'false-positive' | 'waived' | 'accepted-risk'
  comment: string
  active: boolean
}

type PipelineSignoff = {
  projectUuid: string
  pipelineId: string
  items: Array<{
    id: string
    label: string
    required: boolean
    status: 'pending' | 'signed'
    comment: string
  }>
}

type PipelineReport = {
  id: string
  generatedAt: number
  project?: { uuid?: string; name?: string }
  profile?: { id?: string; name?: string }
  trigger?: string
  checks?: PipelineCheck[]
  summary?: Record<string, unknown>
  reviewItems?: PipelineReviewItem[]
  signoff?: PipelineSignoff
}

type ReleaseManifest = {
  id: string
  directory: string
  createdAt: number
  gate: {
    status: 'blocked' | 'incomplete' | 'ready-for-production'
    productionReady: boolean
    failedChecks: string[]
    incompleteChecks: string[]
    openErrorItems: string[]
    pendingSignoffs: string[]
  }
  artifacts?: Array<{ path: string; type: string; size: number; sha256: string }>
  exclusions?: Array<{ type: string; status: string; reason: string }>
}

type SimulationReport = {
  id: string
  generatedAt: number
  status: 'passed' | 'failed' | 'unverified' | 'engine-unavailable'
  request: { analysis: string; [key: string]: string | number }
  engine?: { name?: string; version?: string; status?: string; engineVersion?: string }
  measured?: Record<string, number> | null
  handCalculation?: Record<string, number>
  comparison?: {
    status?: string
    absoluteError?: number
    magnitudeError?: number
    phaseErrorDegrees?: number
  } | null
  error?: { code: string; message: string }
  verified?: boolean
}

type CrossDomainCheck = {
  id: string
  status: string
}

type CrossDomainFinding = {
  id: string
  code: string
  severity?: string
  message: string
  suggestion?: string
  evidence?: Record<string, unknown>
}

type CrossDomainReport = {
  id: string
  generatedAt: number
  versionId: string
  parentVersionId?: string
  project?: { uuid?: string; name?: string }
  version?: { id?: string; label?: string; fingerprint?: string }
  status: 'passed' | 'failed'
  verified?: boolean
  checks?: CrossDomainCheck[]
  findings?: CrossDomainFinding[]
  enclosure?: {
    status?: string
    artifacts?: Array<{ name: string; size: number; sha256: string }>
    parameters?: {
      wallMm?: number
      standoffs?: Array<{
        ref?: string
        xMm?: number
        yMm?: number
        outerDiameterMm?: number
        holeDiameterMm?: number
      }>
      cutouts?: Array<{
        id?: string
        targetRef?: string
        xMm?: number
        yMm?: number
        diameterMm?: number
      }>
    }
    result?: {
      dimensions?: {
        outerWidthMm?: number
        outerDepthMm?: number
        wallMm?: number
      }
      openings?: Array<{
        id: string
        targetRef?: string
        matched?: boolean
        inToleranceMm?: number
        expected?: { xMm?: number; yMm?: number; diameterMm?: number }
        measured?: { xMm?: number; yMm?: number; distanceMm?: number } | null
      }>
    }
  }
  firmware?: {
    status?: string
    projectStatus?: string
    onDevice?: string
    project?: { directory?: string; environment?: string; board?: string }
    compile?: { status?: string; elapsedMs?: number; error?: string } | null
  }
}

function reviewObjectLabel(object: ReviewObject): string {
  const local =
    object.kind === 'pin' && object.ref && object.pin
      ? `${object.ref}.${object.pin}`
      : object.ref || object.net || object.name || object.id || ''
  return [local, object.pageName].filter(Boolean).join(' · ')
}

function workflowStatusLabel(status: string): string {
  return (
    {
      passed: '通过',
      failed: '失败',
      warning: '警告',
      'not-run': '未运行',
      'api-limited': '接口受限',
      blocked: '已阻止',
      incomplete: '未完成',
      'ready-for-production': '可进入生产评审',
      unverified: '未验证',
      'engine-unavailable': '引擎不可用'
    }[status] || status
  )
}

function workflowStatusClass(status: string): string {
  if (status === 'passed' || status === 'ready-for-production') return 'text-status-success'
  if (status === 'failed' || status === 'blocked') return 'text-destructive'
  if (status === 'warning' || status === 'incomplete') return 'text-status-warning-text'
  return 'text-muted-foreground'
}

function DesignOperationPanel({ operation }: { operation: DesignOperation }): React.JSX.Element {
  const progress = Math.min(100, Math.max(0, Math.round(operation.progress)))
  return (
    <div className="w-64 rounded-lg border border-border bg-background/95 px-4 py-3 shadow-xl">
      <MakerMindLogo variant="layers" width={60} delay={200} className="mx-auto mb-3" />
      <div className="flex items-center gap-2 text-xs font-medium">
        <span className="min-w-0 flex-1 truncate">{operation.message}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{progress}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="relative h-full overflow-hidden rounded-full bg-foreground/80 transition-[width] duration-500 ease-out"
          style={{ width: `${progress}%` }}
        >
          <span className="absolute inset-y-0 right-0 w-8 rounded-full bg-white/25 blur-[2px] motion-safe:animate-pulse" />
        </div>
      </div>
      {operation.name ? (
        <div className="mt-2 truncate text-2xs text-muted-foreground">{operation.name}</div>
      ) : null}
    </div>
  )
}

function CrossDomainShellPreview({ report }: { report: CrossDomainReport }): React.JSX.Element | null {
  const dimensions = report.enclosure?.result?.dimensions
  const outerWidth = Number(dimensions?.outerWidthMm)
  const outerDepth = Number(dimensions?.outerDepthMm)
  if (!Number.isFinite(outerWidth) || !Number.isFinite(outerDepth) || outerWidth <= 0 || outerDepth <= 0) {
    return null
  }
  const wall = Number(report.enclosure?.parameters?.wallMm ?? dimensions?.wallMm ?? 2.4)
  const padding = 18
  const scale = Math.min((420 - padding * 2) / outerWidth, (220 - padding * 2) / outerDepth)
  const centerX = 210
  const centerY = 110
  const xFor = (value: number): number => centerX + value * scale
  const yFor = (value: number): number => centerY - value * scale
  const standoffs = report.enclosure?.parameters?.standoffs || []
  const openings = report.enclosure?.result?.openings || []
  const cutouts = report.enclosure?.parameters?.cutouts || []
  return (
    <div className="overflow-hidden rounded border border-border bg-[#0b1016]">
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/15 px-2 py-1">
        <span className="font-medium">外壳俯视预览</span>
        <span className="text-muted-foreground">参数驱动 · STEP 已回读</span>
      </div>
      <svg
        role="img"
        aria-label="外壳俯视预览"
        viewBox="0 0 420 220"
        className="h-auto w-full"
      >
        <defs>
          <pattern id="mm-shell-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M 16 0 L 0 0 0 16" fill="none" stroke="rgba(148,163,184,0.10)" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="420" height="220" fill="#0b1016" />
        <rect x="0" y="0" width="420" height="220" fill="url(#mm-shell-grid)" />
        <rect
          x={xFor(-outerWidth / 2)}
          y={yFor(outerDepth / 2)}
          width={outerWidth * scale}
          height={outerDepth * scale}
          rx={Math.min(8, 3 + wall * scale * 0.4)}
          fill="#111b25"
          stroke="#60788f"
          strokeWidth="1.6"
        />
        <rect
          x={xFor(-(outerWidth - wall * 2) / 2)}
          y={yFor((outerDepth - wall * 2) / 2)}
          width={(outerWidth - wall * 2) * scale}
          height={(outerDepth - wall * 2) * scale}
          rx="4"
          fill="#0d141b"
          stroke="#314456"
          strokeDasharray="4 3"
        />
        {standoffs.map((standoff, index) => {
          const x = Number(standoff.xMm)
          const y = Number(standoff.yMm)
          const outerDiameter = Number(standoff.outerDiameterMm)
          const holeDiameter = Number(standoff.holeDiameterMm)
          if (![x, y, outerDiameter, holeDiameter].every(Number.isFinite)) return null
          return (
            <g key={`${standoff.ref || 'standoff'}-${index}`}>
              <circle
                cx={xFor(x)}
                cy={yFor(y)}
                r={(outerDiameter / 2) * scale}
                fill="#263a4d"
                stroke="#89a8c4"
                strokeWidth="1"
              />
              <circle
                cx={xFor(x)}
                cy={yFor(y)}
                r={(holeDiameter / 2) * scale}
                fill="#070b0f"
                stroke="#b4c6d8"
                strokeWidth="0.7"
              />
              {standoff.ref ? (
                <text
                  x={xFor(x)}
                  y={yFor(y) - (outerDiameter / 2) * scale - 3}
                  textAnchor="middle"
                  fill="#8fa6bc"
                  fontSize="8"
                >
                  {standoff.ref}
                </text>
              ) : null}
            </g>
          )
        })}
        {openings.map((opening, index) => {
          const parameter = cutouts.find((item) => item.id === opening.id)
          const x = Number(opening.measured?.xMm ?? opening.expected?.xMm ?? parameter?.xMm)
          const y = Number(opening.measured?.yMm ?? opening.expected?.yMm ?? parameter?.yMm)
          const diameter = Number(opening.expected?.diameterMm ?? parameter?.diameterMm)
          if (![x, y, diameter].every(Number.isFinite)) return null
          const label = opening.targetRef || parameter?.targetRef || opening.id
          const matchColor = opening.matched ? '#5dd4ff' : '#f0ba68'
          return (
            <g key={`${opening.id}-${index}`}>
              <circle
                cx={xFor(x)}
                cy={yFor(y)}
                r={(diameter / 2) * scale}
                fill="rgba(93,212,255,0.22)"
                stroke={matchColor}
                strokeWidth="1.4"
              />
              <line
                x1={xFor(x) - 4}
                x2={xFor(x) + 4}
                y1={yFor(y)}
                y2={yFor(y)}
                stroke={matchColor}
                strokeWidth="0.8"
              />
              <line
                x1={xFor(x)}
                x2={xFor(x)}
                y1={yFor(y) - 4}
                y2={yFor(y) + 4}
                stroke={matchColor}
                strokeWidth="0.8"
              />
              <text
                x={xFor(x)}
                y={yFor(y) + (diameter / 2) * scale + 11}
                textAnchor="middle"
                fill={matchColor}
                fontSize="8.5"
              >
                {label} · Ø{diameter}
              </text>
            </g>
          )
        })}
        <text x="10" y="14" fill="#70869b" fontSize="9">
          {outerWidth.toFixed(2)} × {outerDepth.toFixed(2)} mm
        </text>
      </svg>
    </div>
  )
}

export function MakerMindDesignWorkspace({
  onDesignChange,
  reserveHeaderSpace = false,
  inspectorHeight = INSPECTOR_DEFAULT_HEIGHT,
  inspectorOpen = true,
  onInspectorHeightChange = () => {},
  onInspectorOpenChange = () => {},
  onCollapse = () => {}
}: {
  onDesignChange?: (active: boolean) => void
  reserveHeaderSpace?: boolean
  inspectorHeight?: number
  inspectorOpen?: boolean
  onInspectorHeightChange?: (height: number) => void
  onInspectorOpenChange?: (open: boolean) => void
  onCollapse?: () => void
} = {}): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<MakerMindLiveDesign | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [operation, setOperation] = useState<DesignOperation | null>(null)
  const activeDesign = Boolean(snapshot?.project || operation)
  useEffect(() => onDesignChange?.(activeDesign), [activeDesign, onDesignChange])
  const [busyTarget, setBusyTarget] = useState('')
  useEffect(()=>{
  const select=(event:Event)=>{
    const tab=(event as CustomEvent).detail
    if(['review','bom','simulation','collab','release','nets','components','overview'].includes(tab))setInspectorTab(tab)
  }
  window.addEventListener('mm:inspect',select)
  return ()=>window.removeEventListener('mm:inspect',select)
  },[])
  const [selectedRef,selectRef]=useState('')
  const [inspectorTab, setInspectorTab] = useState<'nets' | 'layers' | 'components' | 'overview' | 'bom' | 'review' | 'simulation' | 'collab' | 'release'>('nets')
  const [previewMode, setPreviewMode] = useState<'2d' | '3d'>('2d')
  const [selectedNet, setSelectedNet] = useState('')
  const [componentFilter, setComponentFilter] = useState<'all' | 'top' | 'bottom'>('all')
  const [componentQuery, setComponentQuery] = useState('')
  const [layerBusy, setLayerBusy] = useState(false)
  const [layerPreset, setLayerPreset] = useState<'all' | 'top' | 'bottom' | 'copper'>('all')
  const [reviewReport, setReviewReport] = useState<ReviewReport | null>(null)
  const [reviewBusy, setReviewBusy] = useState(false)
  const [bomView, setBomView] = useState<BomView | null>(null)
  const [bomBusy, setBomBusy] = useState(false)
  const [bomHighlightBusy, setBomHighlightBusy] = useState(false)
  const [pipelineReport, setPipelineReport] = useState<PipelineReport | null>(null)
  const [workflowBusy, setWorkflowBusy] = useState(false)
  const [releaseManifest, setReleaseManifest] = useState<ReleaseManifest | null>(null)
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({})
  const [simulation, setSimulation] = useState<{uuid:string;report:SimulationReport}>()
  const simulationReport = simulation && simulation.uuid === snapshot?.project?.uuid ? simulation.report : null
  const publishCanvas = useCanvasPublisher()
  const uuid = snapshot?.project?.uuid
  const projectPath = snapshot?.project?.path
  const draft = snapshot?.project?.draft
  const schematic = snapshot?.boards.some(board => Boolean(board.schematic?.pages.length))
  const pcb = snapshot?.boards.some(board => Boolean(board.pcb))
  const review = uuid && reviewReport?.project?.uuid === uuid ? reviewReport.summary?.status : undefined
  const pipeline = uuid && pipelineReport?.project?.uuid === uuid ? String(pipelineReport.summary?.status ?? 'unknown') : undefined
  const delivery = pipeline ? releaseManifest?.gate?.status : undefined
  const bom = Boolean(uuid && bomView?.project?.uuid === uuid)
  useEffect(() => {
    if (uuid || projectPath) selectProjectLayout({ uuid, path:projectPath })
  }, [uuid, projectPath])
  useEffect(() => {
    publishCanvas({ uuid,path:projectPath,draft,schematic,pcb,review,pipeline,delivery,bom,simulation:simulationReport?.status })
  }, [publishCanvas,uuid,projectPath,draft,schematic,pcb,review,pipeline,delivery,bom,simulationReport?.status])
  const [simulationBusy, setSimulationBusy] = useState(false)
  const [simulationCapabilities, setSimulationCapabilities] = useState<{
    local?: { available?: boolean; name?: string; version?: string; status?: string }
    official?: { available?: boolean; status?: string; reason?: string; error?: string }
  } | null>(null)
  const [simulationInputs, setSimulationInputs] = useState({
    vin: '10',
    r1: '10k',
    r2: '10k',
    r: '1k',
    c: '100n',
    frequency: '100Hz',
    time: '100us'
  })
  const [crossDomainBusy, setCrossDomainBusy] = useState(false)
  const [crossDomainConfig, setCrossDomainConfig] = useState('')
  const [crossDomainVersions, setCrossDomainVersions] = useState<
    Array<{ id: string; label: string; status: string; parentId?: string }>
  >([])
  const [crossDomainReport, setCrossDomainReport] = useState<CrossDomainReport | null>(null)
  const [crossDomainMessage, setCrossDomainMessage] = useState('')
  const [changedRefs, setChangedRefs] = useState<Set<string>>(() => new Set())
  const rootRef = useRef<HTMLElement | null>(null)
  const activeChatScope = activeMakerMindChatScope()
  const references = useMakerMindChatReferences(activeChatScope)
  const refreshRun = useRef<Promise<boolean> | null>(null)
  const previewTasks = useRef<Map<string, Promise<boolean>>>(new Map())
  const previewCache = useRef<
    Map<
      string,
      {
        preview: MakerMindLiveDesign['preview']
        quality: 'fast' | 'high'
        updatedAt: number
      }
    >
  >(new Map())
  const previewModeRef = useRef<'2d' | '3d'>('2d')
  const previous = useRef<Map<string, string>>(new Map())
  const snapshotCache = useRef<Map<string, MakerMindLiveDesign>>(new Map())
  const lastContext = useRef('')
  const flashTimer = useRef<number | null>(null)

  const refresh = useCallback(async (fresh = false): Promise<boolean> => {
    const makerMind = window.makerMind
    if (!makerMind) return false
    if (refreshRun.current) {
      if (!fresh) return refreshRun.current.catch(() => false)
      await refreshRun.current.catch(() => false)
    }
    const run = (async (): Promise<boolean> => {
      setRefreshing(true)
      try {
        const next = (await makerMind(
          'design-live',
          { quality: 'fast', ...(fresh ? { fresh: true } : {}) }
        )) as MakerMindLiveDesign | undefined
        if (!next?.project || !Array.isArray(next.boards) || next.boards.length === 0) {
          previous.current = new Map()
          setChangedRefs(new Set())
          setSnapshot(next?.project ? next : null)
          setError('')
          return false
        }
        const contextKey = `${next.project.uuid}|${next.currentDocument?.id || ''}`
        const contextChanged = Boolean(lastContext.current && lastContext.current !== contextKey)
        if (!lastContext.current) {
          setInspectorTab(next.currentDocument?.type === 1 ? 'components' : 'nets')
        } else if (contextChanged) {
          setSelectedNet('')
          setComponentQuery('')
          setComponentFilter('all')
          setLayerPreset('all')
          if (lastContext.current.split('|')[0] !== next.project.uuid) {
          setReviewReport(null)
          setBomView(null)
          setPipelineReport(null)
          setReleaseManifest(null)
          setReviewComments({})
          setCrossDomainReport(null)
          setCrossDomainMessage('')
          }
        }
        lastContext.current = contextKey
        const nextMap = new Map(
          next.components.map((component) => [component.ref, componentSignature(component)])
        )
        const changed = new Set<string>()
        if (!contextChanged && previous.current.size > 0) {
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
        } else {
          setChangedRefs(new Set())
        }
        let currentSnapshot = next
        if (next.preview) {
          const previewKey = `${contextKey}|2d`
          const existing = previewCache.current.get(previewKey)
          const quality = next.previewQuality === 'high' ? 'high' : 'fast'
          if (!fresh && existing?.quality === 'high' && quality === 'fast') {
            currentSnapshot = {
              ...next,
              preview: existing.preview,
              previewQuality: 'high',
              updatedAt: Math.max(next.updatedAt, existing.updatedAt)
            }
          } else {
            previewCache.current.set(previewKey, {
              preview: next.preview,
              quality,
              updatedAt: next.updatedAt
            })
            currentSnapshot = { ...next, previewQuality: quality }
          }
        }
        snapshotCache.current.set(contextKey, currentSnapshot)
        setSnapshot(currentSnapshot)
        const scope = activeMakerMindChatScope()
        if (scope) updateMakerMindReferencesFromSnapshot(scope, currentSnapshot)
        setError('')
        return true
      } catch (cause) {
        previous.current = new Map()
        setChangedRefs(new Set())
        setSnapshot(null)
        setError(String(cause).replace(/^.*Error: /, ''))
        return false
      } finally {
        setRefreshing(false)
      }
    })()
    refreshRun.current = run
    try {
      return await run
    } finally {
      if (refreshRun.current === run) refreshRun.current = null
    }
  }, [])

  const refreshPreview = useCallback(
    async (
      fresh = false,
      quality: 'fast' | 'high' = 'high',
      mode: '2d' | '3d' = previewModeRef.current,
      background = false
    ): Promise<boolean> => {
      const makerMind = window.makerMind
      if (!makerMind) return false
      const [projectUuid = '', documentId = ''] = lastContext.current.split('|')
      const taskKey = `${projectUuid}|${documentId}|${mode}|${quality}|${fresh ? 'fresh' : 'cache'}`
      const existing = previewTasks.current.get(taskKey)
      if (existing) return existing
      setPreviewBusy(true)
      const task = (async (): Promise<boolean> => {
        try {
          const next = (await makerMind('design-preview', {
            mode,
            quality,
            ...(background ? { background: true } : {}),
            ...(fresh ? { fresh: true } : {})
          })) as {
            projectUuid?: string
            documentId?: string
            preview?: MakerMindLiveDesign['preview']
            previewQuality?: 'fast' | 'high'
            updatedAt?: number
          }
          if (!next?.preview) return false
          const nextProject = next.projectUuid || projectUuid
          const nextDocument = next.documentId || documentId
          const nextQuality = next.previewQuality === 'fast' ? 'fast' : 'high'
          const updatedAt = next.updatedAt || Date.now()
          previewCache.current.set(`${nextProject}|${nextDocument}|${mode}`, {
            preview: next.preview,
            quality: nextQuality,
            updatedAt
          })
          if (mode === '2d') {
            const baseKey = `${nextProject}|${nextDocument}`
            const cached = snapshotCache.current.get(baseKey)
            if (cached) {
              snapshotCache.current.set(baseKey, {
                ...cached,
                preview: next.preview,
                previewQuality: nextQuality,
                updatedAt
              })
            }
          }
          setSnapshot((current) => {
            if (
              !current?.project ||
              current.project.uuid !== nextProject ||
              current.currentDocument?.id !== nextDocument ||
              previewModeRef.current !== mode
            ) {
              return current
            }
            return {
              ...current,
              preview: next.preview ?? current.preview,
              previewQuality: nextQuality,
              updatedAt
            }
          })
          return true
        } catch {
          return false
        } finally {
          previewTasks.current.delete(taskKey)
          if (previewTasks.current.size === 0) setPreviewBusy(false)
        }
      })()
      previewTasks.current.set(taskKey, task)
      return task
    },
    []
  )

  useEffect(() => {
    void refresh(false)
    return () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current)
    }
  }, [refresh])

  const refreshAll = useCallback(async (attempts = 1, fresh = false): Promise<void> => {
    let ready = false
    for (let attempt = 0; attempt < attempts; attempt++) {
      ready = await refresh(fresh)
      if (ready) break
      if (attempt + 1 < attempts) {
        await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)))
      }
    }
    if (!ready) return
    if (previewModeRef.current === '3d') {
      await refreshPreview(fresh, 'high', '3d')
    } else {
      void refreshPreview(fresh, 'high', '2d', true)
    }
  }, [refresh, refreshPreview])

  useEffect(
    () =>
      window.makerMindOn?.('mm:wish-progress', (payload: { scope?: string; stage?: string; message?: string }) => {
        if (payload.scope && payload.scope !== activeMakerMindChatScope()) return
        if (payload?.stage === 'generated') {
          window.setTimeout(() => void refreshAll(1), 120)
          setNotice('AI 许愿工程已生成，正在读取嘉立创 EDA 实际内容')
        } else if (payload?.stage === 'failed') {
          setNotice(payload.message || 'AI 许愿生成失败，草稿保持不变')
        } else if (payload?.message) {
          setNotice(payload.message)
        }
      }) || (() => {}),
    [refreshAll]
  )

  useEffect(() => {
    const onProjectReady = (event: Event): void => {
      const detail = (event as CustomEvent<{ uuid?: string }>).detail
      if (detail?.uuid) {
        setSnapshot((current) =>
          current?.project?.uuid && current.project.uuid !== detail.uuid ? null : current
        )
        setReviewReport(null)
        setBomView(null)
        setPipelineReport(null)
        setReleaseManifest(null)
        setReviewComments({})
        setCrossDomainReport(null)
        setCrossDomainMessage('')
      }
      setNotice('正在读取嘉立创工程…')
      void refreshAll(1).finally(() => setNotice(''))
    }
    window.addEventListener('makermind-project-ready', onProjectReady)
    return () => window.removeEventListener('makermind-project-ready', onProjectReady)
  }, [refreshAll])

  useEffect(() => {
    const offProjectProgress =
      window.makerMindOn?.(
        'mm:project-progress',
        (payload: {
          state?: string
          progress?: number
          message?: string
          projectName?: string
        }) => {
          if (payload?.state === 'opening') {
            setOperation({
              state: 'opening',
              progress: Number(payload.progress) || 0,
              message: payload.message || '正在打开嘉立创工程…',
              name: payload.projectName
            })
          } else if (payload?.state === 'done') {
            setOperation(null)
          } else if (payload?.state === 'failed') {
            setOperation(null)
            if (payload.message) setNotice(payload.message)
          }
        }
      ) || (() => {})
    const onDesignBusy = (event: Event): void => {
      const detail = (
        event as CustomEvent<{
          state?: string
          progress?: number
          message?: string
          id?: string
          name?: string
        }>
      ).detail
      if (detail?.state === 'switching') {
        const projectUuid = lastContext.current.split('|')[0]
        const cached =
          projectUuid && detail.id
            ? snapshotCache.current.get(`${projectUuid}|${detail.id}`)
            : undefined
        if (cached) {
          previous.current = new Map()
          setChangedRefs(new Set())
          setSelectedNet('')
          setComponentQuery('')
          setComponentFilter('all')
          setLayerPreset('all')
          setSnapshot(cached)
          lastContext.current = `${projectUuid}|${detail.id}`
        }
        setOperation({
          state: 'switching',
          progress: Number(detail.progress) || 15,
          message: detail.message || `正在切换到 ${detail.name || '目标图页'}…`,
          name: detail.name,
          cached: Boolean(cached)
        })
      } else if (detail?.state === 'done') {
        setOperation(null)
      } else if (detail?.state === 'failed') {
        setOperation(null)
        if (detail.message) setNotice(detail.message)
      }
    }
    window.addEventListener('makermind-design-busy', onDesignBusy)
    return () => {
      offProjectProgress()
      window.removeEventListener('makermind-design-busy', onDesignBusy)
    }
  }, [])

  const changePreviewMode = async (mode: '2d' | '3d'): Promise<void> => {
    if (!window.makerMind || mode === previewModeRef.current) return
    previewModeRef.current = mode
    setPreviewMode(mode)
    setNotice('')
    const [projectUuid = '', documentId = ''] = lastContext.current.split('|')
    const cached =
      projectUuid && documentId
        ? previewCache.current.get(`${projectUuid}|${documentId}|${mode}`)
        : null
    if (cached?.preview) {
      setSnapshot((current) => {
        if (
          !current?.project ||
          current.project.uuid !== projectUuid ||
          current.currentDocument?.id !== documentId
        ) {
          return current
        }
        return {
          ...current,
          preview: cached.preview,
          previewQuality: cached.quality,
          updatedAt: cached.updatedAt
        }
      })
      if (mode === '2d' && cached.quality === 'fast') {
        void refreshPreview(false, 'high', '2d', true)
      }
      return
    }
    const ready = await refreshPreview(false, 'high', mode)
    if (!ready && previewModeRef.current === mode) {
      setNotice(`${mode.toUpperCase()} 预览当前不可用`)
    }
  }

  const applyLayerPreset = async (preset: 'all' | 'top' | 'bottom' | 'copper'): Promise<void> => {
    if (!window.makerMind || layerBusy) return
    const inner = (snapshot?.pcbLayers || []).filter((layer) => layer.id >= 15 && layer.id <= 44).map((layer) => layer.id)
    const ids = preset === 'top' ? [1, 3, 4, 11] : preset === 'bottom' ? [2, 3, 4, 11] : preset === 'copper' ? [1, 2, ...inner] : [1, 2, 3, 4, 11, ...inner]
    setLayerBusy(true)
    try {
      const next = (await window.makerMind('design-layer-view', { layers: ids })) as { projectUuid?: string; documentId?: string; preview?: MakerMindLiveDesign['preview']; updatedAt?: number }
      setLayerPreset(preset)
      if (next?.preview) {
        const updatedAt = next.updatedAt || Date.now()
        const cacheKey = `${next.projectUuid}|${next.documentId}|2d`
        previewCache.current.set(cacheKey, { preview: next.preview, quality: 'high', updatedAt })
        const baseKey = `${next.projectUuid}|${next.documentId}`
        const cached = snapshotCache.current.get(baseKey)
        if (cached) snapshotCache.current.set(baseKey, { ...cached, preview: next.preview, previewQuality: 'high', updatedAt })
        setSnapshot((current) => current && current.project?.uuid === next.projectUuid && current.currentDocument?.id === next.documentId ? { ...current, preview: next.preview ?? null, previewQuality: 'high', updatedAt } : current)
      }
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
      const next = (await window.makerMind('design-net-highlight', { name })) as { projectUuid?: string; documentId?: string; preview?: MakerMindLiveDesign['preview']; updatedAt?: number }
      if (next?.preview) {
        const updatedAt = next.updatedAt || Date.now()
        previewCache.current.set(`${next.projectUuid}|${next.documentId}|2d`, { preview: next.preview, quality: 'high', updatedAt })
        const baseKey = `${next.projectUuid}|${next.documentId}`
        const cached = snapshotCache.current.get(baseKey)
        if (cached) snapshotCache.current.set(baseKey, { ...cached, preview: next.preview, previewQuality: 'high', updatedAt })
        setSnapshot((current) => current && current.project?.uuid === next.projectUuid && current.currentDocument?.id === next.documentId ? { ...current, preview: next.preview ?? null, previewQuality: 'high', updatedAt } : current)
      }
      setNotice('')
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    }
  }

  const loadReview = useCallback(async (): Promise<void> => {
    if (!window.makerMind || reviewBusy) return
    const activeProject = lastContext.current.split('|')[0] || ''
    setReviewBusy(true)
    try {
      const report = (await window.makerMind('review-get')) as ReviewReport | null
      if (
        !activeProject ||
        lastContext.current.split('|')[0] !== activeProject ||
        report?.project?.uuid !== activeProject
      ) {
        setReviewReport(null)
        return
      }
      setReviewReport(report)
      setNotice('')
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setReviewBusy(false)
    }
  }, [reviewBusy])

  const runReview = useCallback(async (): Promise<void> => {
    if (!window.makerMind || reviewBusy) return
    const activeProject = lastContext.current.split('|')[0] || ''
    setReviewBusy(true)
    setNotice('')
    try {
      const report = (await window.makerMind('review-run')) as ReviewReport | null
      if (
        !activeProject ||
        lastContext.current.split('|')[0] !== activeProject ||
        report?.project?.uuid !== activeProject
      ) {
        setReviewReport(null)
        setNotice('工程已切换，旧体检结果已失效，请重新运行')
        return
      }
      setReviewReport(report)
      if (report?.persistenceError) {
        setNotice(`体检已完成，但报告未能保存：${report.persistenceError}`)
      }
    } catch (cause) {
      setReviewReport(null)
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setReviewBusy(false)
    }
  }, [reviewBusy])

  const runBom = useCallback(
    async (fresh = true): Promise<void> => {
      if (!window.makerMind || bomBusy) return
      const activeProject = lastContext.current.split('|')[0] || ''
      setBomBusy(true)
      setNotice('')
      try {
        const result = (await window.makerMind('bom-get', { fresh })) as BomView | null
        if (
          !activeProject ||
          lastContext.current.split('|')[0] !== activeProject ||
          result?.project?.uuid !== activeProject
        ) {
          setBomView(null)
          setNotice('工程已切换，旧 BOM 已失效，请重新读取')
          return
        }
        setBomView(result)
      } catch (cause) {
        setNotice(String(cause).replace(/^.*Error: /, ''))
      } finally {
        setBomBusy(false)
      }
    },
    [bomBusy]
  )

  const importEvidence = useCallback(async (): Promise<void> => {
    if (!window.makerMind || bomBusy) return
    setBomBusy(true)
    setNotice('')
    try {
      const result = (await window.makerMind('bom-import-evidence')) as
        | { cancelled?: boolean; imported?: number; bom?: BomView | null }
        | null
      if (!result || result.cancelled) return
      if (result.bom?.project?.uuid) setBomView(result.bom)
      setNotice(
        result.bom?.project?.uuid
          ? `已导入 ${result.imported || 0} 条器件数据手册证据并更新 BOM`
          : `已导入 ${result.imported || 0} 条器件数据手册证据，请读取 BOM`
      )
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBomBusy(false)
    }
  }, [bomBusy])

  const highlightBom = useCallback(
    async (refs: string[]): Promise<void> => {
      if (!window.makerMind || bomHighlightBusy || refs.length === 0) return
      setBomHighlightBusy(true)
      setNotice('')
      try {
        const result = (await window.makerMind('bom-highlight', { refs })) as {
          selectedRefs?: string[]
          skippedRefs?: string[]
          zoomed?: boolean
        }
        const selected = result?.selectedRefs || []
        const skipped = result?.skippedRefs || []
        setNotice(
          skipped.length
            ? `已在嘉立创 EDA 选中 ${selected.join('、') || '0 项'}，跳过 ${skipped.join('、')}`
            : `已在嘉立创 EDA 选中 ${selected.join('、') || refs.join('、')}`
        )
      } catch (cause) {
        setNotice(String(cause).replace(/^.*Error: /, ''))
      } finally {
        setBomHighlightBusy(false)
      }
    },
    [bomHighlightBusy]
  )

  const loadPipeline = useCallback(async (): Promise<void> => {
    if (!window.makerMind || workflowBusy) return
    const activeProject = lastContext.current.split('|')[0] || ''
    setWorkflowBusy(true)
    try {
      const result = (await window.makerMind('pipeline-get')) as PipelineReport | null
      if (result?.project?.uuid === activeProject) {
        setPipelineReport(result)
        setReviewComments(
          Object.fromEntries((result.reviewItems || []).map((item) => [item.id, item.comment || '']))
        )
      } else {
        setPipelineReport(null)
      }
    } catch {}
    finally {
      setWorkflowBusy(false)
    }
  }, [workflowBusy])

  const runPipeline = useCallback(async (): Promise<void> => {
    if (!window.makerMind || workflowBusy) return
    const activeProject = lastContext.current.split('|')[0] || ''
    setWorkflowBusy(true)
    setNotice('')
    try {
      const result = (await window.makerMind('pipeline-run', {
        profileId: 'default',
        trigger: 'manual'
      })) as PipelineReport
      if (result?.project?.uuid !== activeProject) {
        setNotice('工程已切换，旧流水线结果已丢弃')
        return
      }
      setPipelineReport(result)
      setReleaseManifest(null)
      setReviewComments(
        Object.fromEntries((result.reviewItems || []).map((item) => [item.id, item.comment || '']))
      )
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setWorkflowBusy(false)
    }
  }, [workflowBusy])

  const updateSignoff = useCallback(
    async (
      pipeline: PipelineReport,
      itemId: string,
      status: 'pending' | 'signed'
    ): Promise<void> => {
      if (!window.makerMind || workflowBusy) return
      setWorkflowBusy(true)
      try {
        const signoff = (await window.makerMind('review-signoff-update', {
          projectUuid: pipeline.project?.uuid || '',
          pipelineId: pipeline.id,
          itemId,
          status,
          comment: ''
        })) as PipelineSignoff
        setPipelineReport((current) => (current ? { ...current, signoff } : current))
      } catch (cause) {
        setNotice(String(cause).replace(/^.*Error: /, ''))
      } finally {
        setWorkflowBusy(false)
      }
    },
    [workflowBusy]
  )

  const updateReviewItem = useCallback(
    async (
      item: PipelineReviewItem,
      status: PipelineReviewItem['status'],
      comment: string
    ): Promise<void> => {
      if (!window.makerMind || workflowBusy) return
      setWorkflowBusy(true)
      try {
        const updated = (await window.makerMind('review-item-update', {
          id: item.id,
          status,
          comment
        })) as PipelineReviewItem
        setPipelineReport((current) =>
          current
            ? {
                ...current,
                reviewItems: (current.reviewItems || []).map((row) =>
                  row.id === updated.id ? updated : row
                )
              }
            : current
        )
      } catch (cause) {
        setNotice(String(cause).replace(/^.*Error: /, ''))
      } finally {
        setWorkflowBusy(false)
      }
    },
    [workflowBusy]
  )

  const buildRelease = useCallback(async (): Promise<void> => {
    if (!window.makerMind || workflowBusy) return
    const activeProject = lastContext.current.split('|')[0] || ''
    setWorkflowBusy(true)
    setNotice('')
    try {
      const manifest = (await window.makerMind('release-build', {
        profileId: 'default'
      })) as ReleaseManifest
      if (lastContext.current.split('|')[0] !== activeProject) return
      if (manifest) setReleaseManifest(manifest)
      const report = (await window.makerMind('pipeline-get')) as PipelineReport | null
      if (report?.project?.uuid === activeProject) {
        setPipelineReport(report)
        setReviewComments(
          Object.fromEntries((report.reviewItems || []).map((item) => [item.id, item.comment || '']))
        )
      }
      if (manifest?.gate?.productionReady) {
        setNotice(`发布包 ${manifest.id} 已生成`)
      } else if (manifest) {
        setNotice(`发布包 ${manifest.id} 已生成，但门禁状态为 ${manifest.gate.status}`)
      }
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setWorkflowBusy(false)
    }
  }, [workflowBusy])

  const checkSimulationCapabilities = useCallback(async (): Promise<void> => {
    if (!window.makerMind || simulationBusy) return
    setSimulationBusy(true)
    setNotice('')
    try {
      const result = (await window.makerMind('simulation-capabilities')) as {
        local?: { available?: boolean; name?: string; version?: string; status?: string }
        official?: { available?: boolean; status?: string; reason?: string; error?: string }
      }
      setSimulationCapabilities(result)
    } catch (cause) {
      setNotice(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setSimulationBusy(false)
    }
  }, [simulationBusy])

  const runSimulation = useCallback(
    async (request: Record<string, string>): Promise<void> => {
      if (!window.makerMind || simulationBusy) return
      setSimulationBusy(true)
      setNotice('')
      try {
        const result = (await window.makerMind('simulation-run', request)) as SimulationReport
        if (!uuid || lastContext.current.split('|')[0] !== uuid) return
        setSimulation({ uuid,report:result })
        if (result.status !== 'passed') {
          setNotice(result.error?.message || `仿真状态：${result.status}`)
        }
      } catch (cause) {
        setNotice(String(cause).replace(/^.*Error: /, ''))
      } finally {
        setSimulationBusy(false)
      }
    },
    [simulationBusy,uuid]
  )

  useEffect(() => {
    const jump = async (event:Event) => {
      const detail = (event as CustomEvent<{uuid:string;tab:string}>).detail
      if (!uuid || detail?.uuid !== uuid || !snapshot || operation || busyTarget || lastContext.current.split('|')[0] !== uuid) return
      const tab = detail.tab
      if (tab==='bom'||tab==='review'||tab==='simulation'||tab==='release') {
        setInspectorTab(tab)
        if (tab==='review') void loadReview()
        if (tab==='release') void loadPipeline()
        if (tab==='bom' && !bom) void runBom(false)
        return
      }
      if (!['schematic','pcb','3d'].includes(tab)) return
      const docs = snapshot.boards.flatMap<{id:string}>(board=>tab==='schematic'?board.schematic?.pages??[]:board.pcb?[board.pcb]:[])
      const doc = docs.find(item=>item.id===snapshot.currentDocument?.id)??docs[0]
      if (!doc || !window.makerMind) return
      const mode = tab==='3d'?'3d':'2d'
      if (doc.id===snapshot.currentDocument?.id) {
        await changePreviewMode(mode)
        return
      }
      setBusyTarget(doc.id)
      try {
        await window.makerMind('open-eda-document',{uuid:doc.id})
        if (lastContext.current.split('|')[0] !== uuid) return
        previewModeRef.current=mode
        setPreviewMode(mode)
        await refreshAll(1,true)
      } catch {setError('无法打开所选图纸，请刷新工程后重试')} finally {setBusyTarget('')}
    }
    window.addEventListener('mm:artifact',jump)
    return ()=>window.removeEventListener('mm:artifact',jump)
  })

  if (!snapshot?.project || snapshot.boards.length === 0) {
    const hasDraft = Boolean(snapshot?.project)
    return (
      <aside
        ref={rootRef}
        aria-label="嘉立创工程设计工作区"
        data-testid="makermind-design-workspace"
        className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background"
      >
        <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-2.5">
          {reserveHeaderSpace ? <CollapsedSidebarHeaderSpacer className="-mr-2" /> : null}
          <CircuitBoard className="size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold">设计工作区</div>
            <div className="truncate text-2xs text-muted-foreground">
              {operation?.name || snapshot?.project?.name || '等待选择嘉立创工程'}
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
            <span
              className={cn(
                'size-1.5 rounded-full',
                operation || refreshing
                  ? 'bg-foreground/50 motion-safe:animate-pulse'
                  : error
                    ? 'bg-destructive'
                    : 'bg-muted-foreground/45'
              )}
            />
            {operation ? '打开中' : refreshing ? '读取中' : error ? '读取失败' : hasDraft ? '无图纸' : '未打开'}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            title="刷新实时画面"
            aria-label="刷新实时画面"
            disabled={refreshing}
            onClick={() => void refreshAll(1, true)}
          >
            <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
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
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 bg-[#0b0d10] px-8 text-center">
          {operation ? (
            <DesignOperationPanel operation={operation} />
          ) : (
            <>
              {refreshing && !error ? (
                <MakerMindLogo variant="layers" width={60} delay={200} />
              ) : (
                <CircuitBoard className="size-8 text-muted-foreground/60" />
              )}
              <div className="text-xs font-medium">
                {refreshing
                  ? '正在读取当前工程…'
                  : error
                    ? '工程画面读取失败'
                    : hasDraft
                      ? '这个工程还没有可显示的图纸'
                      : '还没有打开嘉立创工程'}
              </div>
              <p className="max-w-72 text-2xs leading-relaxed text-muted-foreground">
                {error ||
                  (hasDraft
                    ? '空白草稿或生成尚未完成。请在右侧对话中补齐需求后重新生成。'
                    : '从左侧工程库选择工程，或点击“添加”创建嘉立创工程。')}
              </p>
              {!refreshing ? (
                <Button type="button" size="xs" variant="outline" onClick={() => void refreshAll(1, true)}>
                  重新读取
                </Button>
              ) : null}
            </>
          )}
        </div>
        {notice ? (
          <div role="status" className="shrink-0 border-t border-status-warning-text/25 px-2.5 py-1 text-2xs text-status-warning-text">
            {notice}
          </div>
        ) : null}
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
  const visibleComponents = snapshot.components.filter((component) => {
    if (componentFilter === 'top' && component.layer !== 1) return false
    if (componentFilter === 'bottom' && component.layer !== 2) return false
    const query = componentQuery.trim().toLowerCase()
    return !query || component.ref.toLowerCase().includes(query) || (component.name || '').toLowerCase().includes(query) || (component.manufacturerId || '').toLowerCase().includes(query)
  })
  const activeReview =
    reviewReport?.project?.uuid && reviewReport.project.uuid === snapshot.project.uuid
      ? reviewReport
      : null
  const activeBom =
    bomView?.project?.uuid && bomView.project.uuid === snapshot.project.uuid
      ? bomView
      : null
  const activePipeline =
    pipelineReport?.project?.uuid === snapshot.project.uuid ? pipelineReport : null
  const activeRelease =
    activePipeline && releaseManifest ? releaseManifest : null
  const activeCrossDomain =
    crossDomainReport?.project?.uuid === snapshot.project.uuid ? crossDomainReport : null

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
      if (result?.selected || result?.zoomed || result?.crossProbed) window.dispatchEvent(new CustomEvent('mm:success',{detail:'located'}))
      if (result?.warning) setNotice(result.warning)
      else if (result && result.activated === false)
        setNotice('对象已定位，但未能自动切换到嘉立创 EDA 窗口')
      void refresh()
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
      void refresh()
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusyTarget('')
    }
  }

  const refreshCrossDomain = async (preferredId = ''): Promise<void> => {
    if (!window.makerMind) return
    setCrossDomainBusy(true)
    setCrossDomainMessage('')
    try {
      const listed = (await window.makerMind('cross-domain-list', { limit: 20 })) as {
        activeVersionId?: string
        versions?: Array<{ id: string; label: string; status: string; parentId?: string }>
      } | null
      setCrossDomainVersions(listed?.versions || [])
      const versionId = preferredId || listed?.activeVersionId || ''
      if (!versionId) {
        setCrossDomainReport(null)
        return
      }
      const report = (await window.makerMind('cross-domain-report', {
        id: versionId
      })) as CrossDomainReport | null
      if (report?.project?.uuid && report.project.uuid !== snapshot.project?.uuid) {
        setCrossDomainReport(null)
        setCrossDomainMessage('该协同版本属于其他工程，未加载')
      } else {
        setCrossDomainReport(report)
      }
    } catch (cause) {
      setCrossDomainReport(null)
      setCrossDomainMessage(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setCrossDomainBusy(false)
    }
  }

  const createCrossDomain = async (): Promise<void> => {
    if (!window.makerMind || crossDomainBusy) return
    let config: unknown = {}
    const text = crossDomainConfig.trim()
    if (text) {
      try {
        config = JSON.parse(text)
      } catch {
        setCrossDomainMessage('协同约束不是有效 JSON')
        return
      }
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        setCrossDomainMessage('协同约束必须是 JSON 对象')
        return
      }
    }
    setCrossDomainBusy(true)
    setCrossDomainMessage('正在读取真实工程并生成候选外壳与固件约束…')
    try {
      const result = (await window.makerMind('cross-domain-create', {
        label: `v${String(crossDomainVersions.length + 1).padStart(2, '0')}`,
        config
      })) as { version: { id: string }; report: CrossDomainReport }
      setCrossDomainReport(result.report)
      setCrossDomainMessage(
        result.report.status === 'passed'
          ? '候选版本已生成，原工程未修改；可继续编译固件或查看报告'
          : `候选版本检查未通过：${result.report.findings?.[0]?.message || '请查看发现项'}`
      )
      const listed = (await window.makerMind('cross-domain-list', { limit: 20 })) as {
        versions?: Array<{ id: string; label: string; status: string; parentId?: string }>
      } | null
      setCrossDomainVersions(listed?.versions || [])
    } catch (cause) {
      setCrossDomainMessage(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setCrossDomainBusy(false)
    }
  }

  const compileCrossDomain = async (): Promise<void> => {
    const report = activeCrossDomain
    if (!window.makerMind || !report || crossDomainBusy) return
    setCrossDomainBusy(true)
    setCrossDomainMessage('正在调用 PlatformIO 编译固件…')
    try {
      const compiled = (await window.makerMind('cross-domain-compile-firmware', {
        id: report.versionId
      })) as { status?: string; error?: string } | null
      await refreshCrossDomain(report.versionId)
      setCrossDomainMessage(
        compiled?.status === 'passed'
          ? '固件已通过候选工程生成的 ESP32 编译验证；未进行烧录或硬件运行'
          : `固件编译未通过：${compiled?.error || compiled?.status || '未知错误'}`
      )
    } catch (cause) {
      setCrossDomainMessage(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setCrossDomainBusy(false)
    }
  }

  const autoFixCrossDomain = async (findingId: string): Promise<void> => {
    const report = activeCrossDomain
    if (!window.makerMind || !report || crossDomainBusy) return
    setCrossDomainBusy(true)
    setCrossDomainMessage('正在计算不改变锁定对象的修复候选…')
    try {
      const result = (await window.makerMind('cross-domain-autofix', {
        id: report.versionId,
        findingId
      })) as {
        applied?: boolean
        message?: string
        code?: string
        fixedVersion?: { id: string }
        report?: CrossDomainReport
      } | null
      if (result?.applied && result.report) {
        setCrossDomainReport(result.report)
        setCrossDomainMessage('修复候选已重新生成并回读通过，原工程保持不变')
      } else {
        setCrossDomainMessage(result?.message || `无法自动修复：${result?.code || '未知原因'}`)
      }
      const listed = (await window.makerMind('cross-domain-list', { limit: 20 })) as {
        versions?: Array<{ id: string; label: string; status: string; parentId?: string }>
      } | null
      setCrossDomainVersions(listed?.versions || [])
    } catch (cause) {
      setCrossDomainMessage(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setCrossDomainBusy(false)
    }
  }

  const rollbackCrossDomain = async (): Promise<void> => {
    const report = activeCrossDomain
    if (!window.makerMind || !report || crossDomainBusy) return
    setCrossDomainBusy(true)
    setCrossDomainMessage('正在恢复基线版本引用…')
    try {
      const result = (await window.makerMind('cross-domain-rollback', {
        id: report.versionId
      })) as { activeVersionId?: string } | null
      await refreshCrossDomain(result?.activeVersionId || '')
      setCrossDomainMessage('已恢复基线版本引用，原工程文件未被修改')
    } catch (cause) {
      setCrossDomainMessage(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setCrossDomainBusy(false)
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
        {reserveHeaderSpace ? <CollapsedSidebarHeaderSpacer className="-mr-2" /> : null}
        <CircuitBoard className="size-3.5 shrink-0 text-status-success" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">设计工作区</div>
          <div className="truncate text-2xs text-muted-foreground">
            {snapshot.project.name}
            {activeBoard ? ` · ${activeBoard.name}` : ''}
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
          <span className={cn('size-1.5 rounded-full', operation || refreshing || previewBusy ? 'bg-foreground/50 motion-safe:animate-pulse' : snapshot.project.draft ? 'bg-status-warning-text' : 'bg-muted-foreground/45')} />
          {operation
            ? operation.state === 'switching'
              ? '切换中'
              : '打开中'
            : snapshot.project.draft
              ? '空白草稿'
              : refreshing
                ? '读取中'
                : previewBusy
                  ? previewMode === '3d'
                    ? '3D 渲染中'
                    : snapshot.previewQuality === 'fast'
                      ? '高清更新中'
                      : '更新中'
                  : '只读'}
        </span>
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
          disabled={refreshing}
          onClick={() => void refreshAll(1, true)}
        >
          <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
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

      <nav aria-label="设计视图" className="flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-b px-2 py-1">
        {activeBoard && [...(activeBoard.schematic?.pages ?? []), ...(activeBoard.pcb ? [activeBoard.pcb] : [])].map(doc => (
          <Button key={doc.id} size="xs" variant={doc.id===current?.id?'secondary':'ghost'} disabled={!!operation||!!busyTarget}
            onClick={async()=>{
              if(doc.id===current?.id){void changePreviewMode('2d');return}
              setBusyTarget(doc.id)
              try{
                await window.makerMind?.('open-eda-document',{uuid:doc.id})
                previewModeRef.current='2d'
                setPreviewMode('2d')
                await refreshAll(1,true)
              }catch(e){setError(String(e))}finally{setBusyTarget('')}
            }}>
            {doc.id===activeBoard.pcb?.id?'PCB':'原理图'} · {doc.name}
          </Button>
        ))}
        {isPcb&&<Button size="xs" variant={previewMode==='3d'?'secondary':'ghost'} onClick={()=>void changePreviewMode('3d')}>3D</Button>}
        {([['bom','BOM'],['simulation','仿真'],['collab','固件与外壳'],['release','交付']] as const).map(([id,label])=>
          <Button key={id} aria-label={id==='collab'?'打开跨专业协同检查':label} size="xs" variant={inspectorOpen&&inspectorTab===id?'secondary':'ghost'} onClick={()=>{
            setInspectorTab(id)
            onInspectorOpenChange(true)
            if(id==='collab'&&!crossDomainReport)void refreshCrossDomain()
            if(id==='release'&&!activePipeline)void loadPipeline()
          }}>{label}</Button>)}
      </nav>
      <div className="flex min-h-[180px] flex-1 flex-col bg-[#0b0d10]">
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <MakerMindDesignViewport
            showWaitingMark={!operation && !error && !snapshot.project.draft}
            src={
              snapshot.preview?.base64
                ? `data:${snapshot.preview.mime};base64,${snapshot.preview.base64}`
                : null
            }
            alt={`${current?.name || '当前文档'} 实时画面`}
            documentId={current?.id || ''}
            onRefresh={() => void refreshAll(1, true)}
          />
          {current ? (
            <div className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1.5 rounded border border-white/10 bg-black/65 px-2 py-1 text-2xs text-white/85 backdrop-blur-sm">
              {documentIcon(current.type)}
              <span className="max-w-48 truncate">{current.name}</span>
              <span className="text-white/45">可缩放 · 只读预览</span>
            </div>
          ) : null}
          {snapshot.project.draft ? (
            <div className="pointer-events-none absolute right-2 top-2 rounded border border-status-warning-text/35 bg-black/75 px-2 py-1 text-2xs text-status-warning-text backdrop-blur-sm">
              空白草稿 · 尚未生成完成
            </div>
          ) : null}
          {operation && !(operation.state === 'switching' && operation.cached) ? (
            <div className="absolute inset-0 z-20 grid place-items-center bg-[#0b0d10]/80 backdrop-blur-[1px]">
              <DesignOperationPanel operation={operation} />
            </div>
          ) : null}
          {operation?.state === 'switching' && operation.cached ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.min(100, Math.max(0, Math.round(operation.progress)))}
              className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-muted/60"
            >
              <div
                className="h-full rounded-r-full bg-foreground/80 transition-[width] duration-500"
                style={{ width: `${Math.min(100, Math.max(0, operation.progress))}%` }}
              />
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
        <div role="tablist" className="flex overflow-x-auto whitespace-nowrap h-8 shrink-0 items-center gap-1 border-b border-border px-2">
          {([
            ['nets', '网络'],
            ...(isPcb ? [['layers', '图层']] : []),
            ['components', '器件'],
            ['overview', isPcb ? '概览' : '页信息'],
            ['bom', 'BOM'],
            ['review', '体检'],
            ['simulation', '仿真'],
            ['collab', '协同'],
            ['release', '发布']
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
                if (id === 'review' && !activeReview) void loadReview()
                if (id === 'collab' && !crossDomainReport) void refreshCrossDomain()
                if (id === 'release' && !activePipeline) void loadPipeline()
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {inspectorOpen && inspectorTab === 'nets' ? (
          <div className="min-h-0 flex-1 overflow-auto p-2">
            <div className="mb-2 text-2xs text-muted-foreground">
              {selectedNet ? <>当前网络：{selectedNet}
                <Button size="xs" variant="ghost" onClick={()=>addReference(referenceFromNet(snapshot,activeBoard!.id,selectedNet))}>切换聊天引用</Button>
                <Button size="xs" variant="ghost" onClick={()=>void focusReference(referenceFromNet(snapshot,activeBoard!.id,selectedNet))}>定位网络</Button>
              </> : '选择网络以高亮对应焊盘和走线'}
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
                  title="单击高亮，双击定位网络，按住 Shift 单击引用"
                  disabled={Boolean(busyTarget)}
                  aria-pressed={selectedNet===net}
                  className={cn(
                    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-2xs transition-colors',
                    selectedNet === net || referenced
                      ? 'border-primary/55 bg-primary/10 text-foreground'
                      : 'border-border bg-muted/35 text-muted-foreground hover:bg-accent'
                  )}
                  onClick={(event) => {
                    if (event.detail <= 1) {
                      if(event.shiftKey)addReference(reference)
                      else void highlightNet(net)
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
                        aria-selected={selectedRef===reference.key}
                        title="单击选中，双击在嘉立创 EDA 中定位并编辑"
                        className={cn(
                          'cursor-pointer border-b border-border/60 outline-none transition-colors duration-700 hover:bg-accent/45 focus-visible:bg-accent/55',
                          (changedRefs.has(component.ref)||selectedRef===reference.key) && 'bg-accent',
                          edaSelected && 'bg-sky-500/10',
                          referenced && 'bg-primary/10'
                        )}
                        onClick={(event) => {
                          if (event.detail <= 1) selectRef(reference.key)
                        }}
                        onDoubleClick={() => void focusReference(reference)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            selectRef(reference.key)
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

        {inspectorOpen && inspectorTab === 'bom' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-1.5 text-2xs">
              <span className="min-w-0 flex-1 truncate">
                {activeBom
                  ? `${activeBom.summary?.lineCount || 0} 行 · ${activeBom.summary?.fittedQuantity || 0} 个装机器件`
                  : '尚未读取当前工程 BOM'}
              </span>
              {activeBom ? (
                <span className="text-muted-foreground">
                  缺料号 {activeBom.summary?.missingMpnLines || 0} · DNP{' '}
                  {activeBom.summary?.dnpComponents || 0} · 价格未知
                </span>
              ) : null}
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={bomBusy}
                onClick={() => void importEvidence()}
              >
                导入数据手册证据
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={bomBusy || refreshing}
                onClick={() => void runBom(true)}
              >
                {bomBusy ? (
                  <>
                    <LoaderCircle className="size-3 animate-spin" />
                    读取中
                  </>
                ) : activeBom ? (
                  '刷新 BOM'
                ) : (
                  '读取 BOM'
                )}
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {activeBom ? (
                <>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 border-b border-border px-2.5 py-1.5 text-2xs text-muted-foreground">
                    <span>证据可信 {activeBom.summary?.trustedEvidenceLines || 0} 行</span>
                    <span>证据未知 {activeBom.summary?.unknownEvidenceLines || 0} 行</span>
                    <span>低质量 {activeBom.summary?.lowQualityLines || 0} 行</span>
                    <span>排除 {activeBom.excluded?.length || 0} 个</span>
                    <span>价格、库存与未提取参数保持未知</span>
                  </div>
                  {(activeBom.rows || []).length ? (
                    <table className="w-full border-collapse text-left text-2xs">
                      <thead className="sticky top-0 z-[1] bg-background text-muted-foreground">
                        <tr className="border-b border-border">
                          <th className="px-2.5 py-1.5 font-medium">位号</th>
                          <th className="px-2 py-1.5 font-medium">值 / 封装</th>
                          <th className="px-2 py-1.5 font-medium">制造商料号</th>
                          <th className="px-2 py-1.5 font-medium">数量</th>
                          <th className="px-2 py-1.5 font-medium">数据手册证据</th>
                          <th className="px-2 py-1.5 font-medium">价格</th>
                          <th className="px-2 py-1.5 text-right font-medium">EDA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeBom.rows || []).map((row) => {
                          const selectedInEda = row.refs.some((ref) =>
                            snapshot.selection?.componentRefs.includes(ref)
                          )
                          const qualityLabel =
                            row.quality.status === 'verified'
                              ? `可信 ${row.quality.score ?? '—'}`
                              : row.quality.status === 'low-quality'
                                ? `低质量 ${row.quality.score ?? '—'}`
                                : '未知'
                          return (
                            <tr
                              key={row.key}
                              className={cn(
                                'border-b border-border/60 align-top',
                                row.dnp && 'text-muted-foreground',
                                selectedInEda && 'bg-sky-500/10'
                              )}
                            >
                              <td className="max-w-40 px-2.5 py-1.5 font-medium">
                                <div className="flex flex-wrap gap-1">
                                  {row.refs.map((ref) => (
                                    <span key={ref} className="font-mono">
                                      {ref}
                                    </span>
                                  ))}
                                  {row.dnp ? (
                                    <span className="rounded bg-muted px-1 text-[10px]">DNP</span>
                                  ) : null}
                                  {selectedInEda ? (
                                    <span className="rounded bg-sky-500/15 px-1 text-[10px] text-sky-500">
                                      EDA 选中
                                    </span>
                                  ) : null}
                                </div>
                              </td>
                              <td className="max-w-44 px-2 py-1.5">
                                <div className="truncate" title={row.value || '未知'}>
                                  {row.value || '未知'}
                                </div>
                                <div
                                  className="truncate text-muted-foreground"
                                  title={row.footprint || '未知'}
                                >
                                  {row.footprint || '未知封装'}
                                </div>
                              </td>
                              <td className="max-w-44 px-2 py-1.5">
                                {row.missingMpn ? (
                                  <span className="text-status-warning-text">缺少制造商料号</span>
                                ) : (
                                  <>
                                    <div className="truncate font-mono" title={row.mpn}>
                                      {row.mpn}
                                    </div>
                                    <div className="truncate text-muted-foreground">
                                      {row.manufacturer || '制造商未知'}
                                    </div>
                                  </>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">
                                {row.fittedQuantity} / {row.quantity}
                              </td>
                              <td className="max-w-48 px-2 py-1.5">
                                <div
                                  className={cn(
                                    row.quality.trusted
                                      ? 'text-status-success'
                                      : row.quality.status === 'low-quality'
                                        ? 'text-status-warning-text'
                                        : 'text-muted-foreground'
                                  )}
                                >
                                  {qualityLabel}
                                </div>
                                <div className="truncate text-muted-foreground">
                                  {row.evidenceSource?.kind === 'none' || !row.evidenceSource?.kind
                                    ? '未导入数据手册'
                                    : `${row.evidenceSource.kind} · ${row.evidenceSource.version || '版本未知'}`}
                                </div>
                                {(row.alternates?.length || 0) > 0 ? (
                                  <div className="text-muted-foreground">
                                    替代料 {row.alternates?.length}
                                  </div>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">
                                未知
                              </td>
                              <td className="px-2 py-1.5 text-right">
                                <button
                                  type="button"
                                  title="在嘉立创 EDA 中选中该 BOM 分组"
                                  aria-label={`在嘉立创 EDA 中定位 ${row.refs.join(' ')}`}
                                  disabled={bomHighlightBusy}
                                  className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                                  onClick={() => void highlightBom(row.refs)}
                                >
                                  <LocateFixed
                                    className={cn('size-3', bomHighlightBusy && 'animate-pulse')}
                                  />
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <div className="grid h-full min-h-24 place-items-center text-2xs text-muted-foreground">
                      当前工程没有进入 BOM 的器件。
                    </div>
                  )}
                </>
              ) : (
                <div className="grid h-full min-h-24 place-items-center gap-2 text-center text-2xs text-muted-foreground">
                  <div>点击“读取 BOM”从真实工程汇总料号、DNP、替代料和数据手册质量。</div>
                  <div>未导入证据的器件显示为未知，价格不会被写成 0。</div>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'review' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-1.5 text-2xs">
              {activeReview?.summary?.status === 'failed' ? (
                <TriangleAlert className="size-3.5 text-destructive" aria-hidden />
              ) : activeReview?.summary?.status === 'passed_with_warnings' ? (
                <TriangleAlert className="size-3.5 text-status-warning-text" aria-hidden />
              ) : activeReview?.summary?.status === 'passed' ? (
                <ShieldCheck className="size-3.5 text-status-success" aria-hidden />
              ) : (
                <ShieldCheck className="size-3.5 text-muted-foreground" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                {activeReview
                  ? activeReview.summary?.status === 'failed'
                    ? `发现 ${activeReview.summary.errors || 0} 项错误`
                    : activeReview.summary?.status === 'passed_with_warnings'
                      ? `未判定通过，含 ${activeReview.summary?.warnings || 0} 项警告`
                      : '本地规则未发现问题'
                  : '尚未运行工程体检'}
              </span>
              {activeReview ? (
                <span className="text-muted-foreground">
                  {activeReview.stats?.components || 0} 器件 · {activeReview.stats?.nets || 0} 网络
                </span>
              ) : null}
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={reviewBusy || refreshing}
                onClick={() => void runReview()}
              >
                {reviewBusy ? (
                  <>
                    <LoaderCircle className="size-3 animate-spin" />
                    读取中
                  </>
                ) : activeReview ? (
                  '重新体检'
                ) : (
                  '运行体检'
                )}
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2.5">
              {activeReview ? (
                <>
                  <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-muted-foreground">
                    <span>
                      {activeReview.findings?.length || 0} 项结论 ·{' '}
                      {new Date(activeReview.generatedAt).toLocaleTimeString('zh-CN', {
                        hour12: false
                      })}
                    </span>
                    <span>官方原理图 DRC 轮次 {activeReview.officialChecks?.schematicDrcRuns || 0}</span>
                    <span>官方 PCB DRC 轮次 {activeReview.officialChecks?.pcbDrcRuns || 0}</span>
                    <span>官方 DRC 未运行或接口受限时不会标记为通过</span>
                  </div>
                  {(activeReview.findings || []).length ? (
                    <div className="grid gap-1.5">
                      {(activeReview.findings || []).map((finding) => (
                        <article
                          key={finding.id}
                          className="rounded border border-border/75 bg-muted/20 px-2.5 py-2 text-2xs"
                        >
                          <div className="flex items-start gap-1.5">
                            <span
                              className={cn(
                                'mt-1 size-1.5 shrink-0 rounded-full',
                                finding.severity === 'error'
                                  ? 'bg-destructive'
                                  : finding.severity === 'warning'
                                    ? 'bg-status-warning-text'
                                    : 'bg-muted-foreground'
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  {finding.ruleId}
                                </span>
                                <span className="font-medium">{finding.title}</span>
                                {finding.confidence ? (
                                  <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">
                                    {finding.confidence}
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 leading-relaxed text-muted-foreground">
                                {finding.message}
                              </p>
                              {(finding.objects || []).length ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {(finding.objects || []).map((object, index) => (
                                    <span
                                      key={`${object.kind || 'object'}-${index}`}
                                      className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]"
                                    >
                                      {reviewObjectLabel(object)}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                              {finding.suggestion || finding.recommendation ? (
                                <div className="mt-1 text-muted-foreground">
                                  建议：{finding.suggestion || finding.recommendation}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="grid h-full min-h-24 place-items-center text-center text-2xs text-muted-foreground">
                      本地结构规则与已完成的官方检查均未报告问题。未覆盖或接口受限的项目仍保持未验证状态。
                    </div>
                  )}
                </>
              ) : (
                <div className="grid h-full min-h-24 place-items-center text-center text-2xs text-muted-foreground">
                  点击“运行体检”读取整个工程，检查重复位号、单端网络、缺失料号和原理图/PCB 一致性。
                </div>
              )}
            </div>
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'simulation' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-1.5 text-2xs">
              <span className="min-w-0 flex-1 truncate">
                固定白名单测试台 · 原工程只读
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={simulationBusy}
                onClick={() => void checkSimulationCapabilities()}
              >
                检测仿真能力
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2.5 text-2xs">
              {simulationCapabilities ? (
                <div className="mb-2 rounded border border-border bg-muted/20 p-2">
                  <div>
                    本机 ngspice：
                    <span className={simulationCapabilities.local?.available ? 'text-status-success' : 'text-status-warning-text'}>
                      {simulationCapabilities.local?.available
                        ? `可用 ${simulationCapabilities.local?.version || ''}`
                        : '不可用'}
                    </span>
                  </div>
                  <div>
                    官方仿真网表：
                    <span className="text-muted-foreground">
                      {' '}
                      {simulationCapabilities.official?.available
                        ? '可用'
                        : simulationCapabilities.official?.error ||
                          simulationCapabilities.official?.reason ||
                          simulationCapabilities.official?.status ||
                          '未验证'}
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="grid gap-2 md:grid-cols-3">
                <div className="rounded border border-border p-2">
                  <div className="mb-1.5 font-medium">分压器 DC</div>
                  <div className="grid gap-1">
                    {(['vin', 'r1', 'r2'] as const).map((key) => (
                      <label key={key} className="flex items-center gap-1">
                        <span className="w-8 text-muted-foreground">{key.toUpperCase()}</span>
                        <input
                          aria-label={`分压器 ${key}`}
                          value={simulationInputs[key]}
                          onChange={(event) =>
                            setSimulationInputs((current) => ({ ...current, [key]: event.target.value }))
                          }
                          className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5"
                        />
                      </label>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    className="mt-1.5 w-full"
                    disabled={simulationBusy}
                    onClick={() =>
                      void runSimulation({
                        analysis: 'divider-dc',
                        vin: simulationInputs.vin,
                        r1: simulationInputs.r1,
                        r2: simulationInputs.r2
                      })
                    }
                  >
                    运行分压器
                  </Button>
                </div>
                <div className="rounded border border-border p-2">
                  <div className="mb-1.5 font-medium">RC 低通 AC</div>
                  <div className="grid gap-1">
                    {(['r', 'c', 'frequency'] as const).map((key) => (
                      <label key={key} className="flex items-center gap-1">
                        <span className="w-12 text-muted-foreground">
                          {key === 'frequency' ? '频率' : key.toUpperCase()}
                        </span>
                        <input
                          aria-label={`RC AC ${key}`}
                          value={simulationInputs[key]}
                          onChange={(event) =>
                            setSimulationInputs((current) => ({ ...current, [key]: event.target.value }))
                          }
                          className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5"
                        />
                      </label>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    className="mt-1.5 w-full"
                    disabled={simulationBusy}
                    onClick={() =>
                      void runSimulation({
                        analysis: 'rc-lowpass-ac',
                        r: simulationInputs.r,
                        c: simulationInputs.c,
                        frequency: simulationInputs.frequency
                      })
                    }
                  >
                    运行 AC
                  </Button>
                </div>
                <div className="rounded border border-border p-2">
                  <div className="mb-1.5 font-medium">RC 低通瞬态</div>
                  <div className="grid gap-1">
                    {(['r', 'c', 'vin', 'time'] as const).map((key) => (
                      <label key={key} className="flex items-center gap-1">
                        <span className="w-12 text-muted-foreground">
                          {key === 'time' ? '时间' : key.toUpperCase()}
                        </span>
                        <input
                          aria-label={`RC 瞬态 ${key}`}
                          value={simulationInputs[key]}
                          onChange={(event) =>
                            setSimulationInputs((current) => ({ ...current, [key]: event.target.value }))
                          }
                          className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5"
                        />
                      </label>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    className="mt-1.5 w-full"
                    disabled={simulationBusy}
                    onClick={() =>
                      void runSimulation({
                        analysis: 'rc-lowpass-tran',
                        r: simulationInputs.r,
                        c: simulationInputs.c,
                        vin: simulationInputs.vin,
                        time: simulationInputs.time
                      })
                    }
                  >
                    运行瞬态
                  </Button>
                </div>
              </div>

              {simulationReport ? (
                <div className="mt-2 rounded border border-border p-2">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 font-medium">
                      仿真结果 · {simulationReport.request.analysis}
                    </span>
                    <span className={workflowStatusClass(simulationReport.status)}>
                      {workflowStatusLabel(simulationReport.status)}
                    </span>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    引擎：{simulationReport.engine?.name || '—'}{' '}
                    {simulationReport.engine?.version || simulationReport.engine?.engineVersion || ''}
                  </div>
                  {simulationReport.measured ? (
                    <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 font-mono">
                      {Object.entries(simulationReport.measured).map(([key, value]) => (
                        <div key={key}>
                          <span className="text-muted-foreground">{key}：</span>
                          {Number(value).toPrecision(7)}
                        </div>
                      ))}
                      {Object.entries(simulationReport.handCalculation || {}).map(([key, value]) => (
                        <div key={`hand-${key}`}>
                          <span className="text-muted-foreground">手算 {key}：</span>
                          {Number(value).toPrecision(7)}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {simulationReport.error ? (
                    <div className="mt-1 text-destructive">
                      {simulationReport.error.code} · {simulationReport.error.message}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="mt-2 text-muted-foreground">
                  尚未运行仿真。缺失引擎或模型时不会显示为通过。
                </div>
              )}
            </div>
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'collab' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-1.5 text-2xs">
              <span className="min-w-0 flex-1 truncate">
                {activeCrossDomain
                  ? `协同版本 ${activeCrossDomain.version?.label || activeCrossDomain.versionId} · ${workflowStatusLabel(activeCrossDomain.status)}`
                  : '尚未建立电子 / 结构 / 固件协同版本'}
              </span>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={crossDomainBusy}
                onClick={() => void refreshCrossDomain(activeCrossDomain?.versionId || '')}
              >
                刷新记录
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={crossDomainBusy}
                onClick={() => void createCrossDomain()}
              >
                建立基线
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2.5 text-2xs">
              <div className="mb-2 rounded border border-border bg-muted/15 p-2">
                <textarea
                  aria-label="协同约束 JSON"
                  value={crossDomainConfig}
                  onChange={(event) => setCrossDomainConfig(event.target.value)}
                  placeholder='可选：{"enclosure":{},"firmware":{},"locks":[]}'
                  className="h-16 w-full resize-y rounded border border-border bg-background px-2 py-1.5 font-mono text-2xs outline-none focus-visible:border-ring"
                />
                <div className="mt-1 text-muted-foreground">
                  留空时按当前 PCB 板框自动生成默认外壳；固件只接受结构化引脚映射，不执行模型提供的脚本。
                </div>
              </div>
              {crossDomainMessage ? (
                <div role="status" className="mb-2 rounded border border-border px-2 py-1.5 text-muted-foreground">
                  {crossDomainMessage}
                </div>
              ) : null}
              {!activeCrossDomain ? (
                <div className="grid min-h-32 place-items-center gap-3 text-center text-muted-foreground">
                  <div>
                    <div>点击下方按钮读取真实工程并生成候选外壳、STEP/STL 与检查报告。</div>
                    <div className="mt-1">所有写入只进入 MakerMind 用户目录，不修改嘉立创原工程。</div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={crossDomainBusy}
                    onClick={() => void createCrossDomain()}
                  >
                    一键生成默认外壳与 STEP/STL
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <CrossDomainShellPreview report={activeCrossDomain} />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-1.5">
                    <span className={workflowStatusClass(activeCrossDomain.status)}>
                      总体：{workflowStatusLabel(activeCrossDomain.status)}
                    </span>
                    <span className="text-muted-foreground">
                      指纹 {String(activeCrossDomain.version?.fingerprint || '').slice(0, 12) || '—'}
                    </span>
                    <span className="text-muted-foreground">
                      父版本 {activeCrossDomain.parentVersionId ? '已记录' : '无'}
                    </span>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {(activeCrossDomain.checks || []).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1"
                      >
                        <span className="min-w-0 truncate">{item.id}</span>
                        <span className={workflowStatusClass(item.status)}>
                          {workflowStatusLabel(item.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                  {(activeCrossDomain.findings || []).length ? (
                    <div className="space-y-1">
                      {(activeCrossDomain.findings || []).map((item) => (
                        <div key={item.id} className="rounded border border-destructive/30 px-2 py-1.5">
                          <div className="flex items-start gap-2">
                            <TriangleAlert className="mt-0.5 size-3 shrink-0 text-destructive" />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium">{item.code}</div>
                              <div className="text-muted-foreground">{item.message}</div>
                              {item.suggestion ? (
                                <div className="mt-0.5 text-muted-foreground">
                                  建议：{item.suggestion}
                                </div>
                              ) : null}
                            </div>
                            {item.code === 'CUTOUT_STANDOFF_INTERFERENCE' ? (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={crossDomainBusy}
                                onClick={() => void autoFixCrossDomain(item.id)}
                              >
                                修复候选
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-status-success">
                      <Check className="size-3" />
                      未发现约束冲突
                    </div>
                  )}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded border border-border p-2">
                      <div className="mb-1 font-medium">结构与制造预览</div>
                      <div className="text-muted-foreground">
                        {activeCrossDomain.enclosure?.result?.dimensions
                          ? `${activeCrossDomain.enclosure.result.dimensions.outerWidthMm?.toFixed(2)} × ${activeCrossDomain.enclosure.result.dimensions.outerDepthMm?.toFixed(2)} mm`
                          : '暂无外壳尺寸'}
                      </div>
                      <div className="text-muted-foreground">
                        开孔回读{' '}
                        {(activeCrossDomain.enclosure?.result?.openings || []).every((item) => item.matched)
                          ? '通过'
                          : '无开孔或未通过'}
                      </div>
                      <div className="mt-1 space-y-0.5">
                        {(activeCrossDomain.enclosure?.artifacts || []).map((artifact) => (
                          <div key={artifact.name} className="flex justify-between gap-2">
                            <span className="truncate">{artifact.name}</span>
                            <span className="text-muted-foreground">{artifact.size} B</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded border border-border p-2">
                      <div className="mb-1 flex items-center justify-between gap-2 font-medium">
                        <span>固件映射与编译</span>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={
                            crossDomainBusy ||
                            !activeCrossDomain.firmware?.project ||
                            activeCrossDomain.firmware?.projectStatus !== 'passed'
                          }
                          onClick={() => void compileCrossDomain()}
                        >
                          编译固件
                        </Button>
                      </div>
                      <div className="text-muted-foreground">
                        目标：
                        {activeCrossDomain.firmware?.project?.board || '未配置'} ·{' '}
                        {activeCrossDomain.firmware?.project?.environment || '—'}
                      </div>
                      <div className="text-muted-foreground">
                        编译：
                        {workflowStatusLabel(activeCrossDomain.firmware?.compile?.status || 'not-run')}
                        {activeCrossDomain.firmware?.compile?.elapsedMs
                          ? ` · ${(activeCrossDomain.firmware.compile.elapsedMs / 1000).toFixed(1)}s`
                          : ''}
                      </div>
                      <div className="text-muted-foreground">
                        烧录与上板运行：{workflowStatusLabel(activeCrossDomain.firmware?.onDevice || 'not-run')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={crossDomainBusy || !activeCrossDomain.parentVersionId}
                      onClick={() => void rollbackCrossDomain()}
                    >
                      回滚基线
                    </Button>
                    <span className="text-muted-foreground">
                      已记录 {crossDomainVersions.length} 个协同版本，原工程只读
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {inspectorOpen && inspectorTab === 'release' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-2.5 py-1.5 text-2xs">
              <span className="min-w-0 flex-1 truncate">
                {activePipeline
                  ? `${activePipeline.profile?.name || '默认工程审查'} · ${workflowStatusLabel(String(activePipeline.summary?.status || 'incomplete'))}`
                  : '尚未运行检查流水线'}
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={workflowBusy || refreshing}
                onClick={() => void runPipeline()}
              >
                {workflowBusy ? (
                  <>
                    <LoaderCircle className="size-3 animate-spin" />
                    处理中
                  </>
                ) : activePipeline ? (
                  '重新运行检查'
                ) : (
                  '运行检查流水线'
                )}
              </Button>
              <Button
                type="button"
                size="xs"
                disabled={workflowBusy || refreshing}
                onClick={() => void buildRelease()}
              >
                生成发布包
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2.5 text-2xs">
              {activePipeline ? (
                <div className="grid gap-2.5">
                  <div className="grid gap-1">
                    {(activePipeline.checks || []).map((check) => (
                      <div
                        key={check.id}
                        className="flex items-start gap-2 rounded border border-border/70 bg-muted/15 px-2 py-1.5"
                      >
                        <span className={cn('mt-1 size-1.5 shrink-0 rounded-full bg-current', workflowStatusClass(check.status))} />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{check.label}</div>
                          {check.reason ? (
                            <div className="text-muted-foreground">{check.reason}</div>
                          ) : null}
                        </div>
                        <span className={workflowStatusClass(check.status)}>
                          {workflowStatusLabel(check.status)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded border border-border p-2">
                    <div className="mb-1.5 font-medium">本地签核清单</div>
                    <div className="grid gap-1">
                      {(activePipeline.signoff?.items || []).map((item) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <Check
                            className={cn(
                              'size-3.5',
                              item.status === 'signed' ? 'text-status-success' : 'text-muted-foreground'
                            )}
                          />
                          <span className="min-w-0 flex-1">{item.label}</span>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={workflowBusy}
                            onClick={() =>
                              void updateSignoff(
                                activePipeline,
                                item.id,
                                item.status === 'signed' ? 'pending' : 'signed'
                              )
                            }
                          >
                            {item.status === 'signed' ? '撤销签核' : '签核'}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {(activePipeline.reviewItems || []).length ? (
                    <div className="grid gap-1.5">
                      <div className="font-medium">本地审查问题状态</div>
                      {(activePipeline.reviewItems || []).slice(0, 40).map((item) => (
                        <div key={item.id} className="rounded border border-border/70 p-2">
                          <div className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 font-medium">
                              {item.ruleId} · {item.title}
                            </span>
                            <select
                              aria-label={`设置 ${item.ruleId} 状态`}
                              value={item.status}
                              disabled={workflowBusy}
                              className="rounded border border-border bg-background px-1 py-0.5 text-[10px]"
                              onChange={(event) =>
                                void updateReviewItem(
                                  item,
                                  event.target.value as PipelineReviewItem['status'],
                                  reviewComments[item.id] ?? item.comment ?? ''
                                )
                              }
                            >
                              <option value="open">待处理</option>
                              <option value="fixed">已修复</option>
                              <option value="false-positive">误报</option>
                              <option value="waived">已豁免</option>
                              <option value="accepted-risk">接受风险</option>
                            </select>
                          </div>
                          <div className="mt-1 flex gap-1">
                            <input
                              aria-label={`${item.ruleId} 审查备注`}
                              value={reviewComments[item.id] ?? item.comment ?? ''}
                              onChange={(event) =>
                                setReviewComments((current) => ({
                                  ...current,
                                  [item.id]: event.target.value
                                }))
                              }
                              placeholder="本地审查备注"
                              className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5 text-[10px] outline-none"
                            />
                            <button
                              type="button"
                              disabled={workflowBusy}
                              className="rounded border border-border px-1.5 text-[10px] text-muted-foreground hover:bg-accent"
                              onClick={() =>
                                void updateReviewItem(
                                  item,
                                  item.status,
                                  reviewComments[item.id] ?? item.comment ?? ''
                                )
                              }
                            >
                              保存备注
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {activeRelease ? (
                    <div className="rounded border border-border bg-muted/20 p-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="size-3.5 text-muted-foreground" />
                        <span className="min-w-0 flex-1 font-medium">
                          发布包 {activeRelease.id}
                        </span>
                        <span className={workflowStatusClass(activeRelease.gate.status)}>
                          {workflowStatusLabel(activeRelease.gate.status)}
                        </span>
                      </div>
                      <div className="mt-1 text-muted-foreground">
                        {activeRelease.artifacts?.length || 0} 个产物 · 生产就绪：
                        {activeRelease.gate.productionReady ? '是' : '否'}
                      </div>
                      <div className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
                        {activeRelease.directory}
                      </div>
                      {(activeRelease.exclusions || []).length ? (
                        <div className="mt-1 text-status-warning-text">
                          未运行项：{(activeRelease.exclusions || []).map((item) => item.type).join('、')}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="grid h-full min-h-28 place-items-center text-center text-muted-foreground">
                  <div>
                    点击“运行检查流水线”显式执行本地体检、官方 DRC、BOM 证据和候选验证检查。
                    <div className="mt-1">未运行、接口受限和生产制造导出不会显示为通过。</div>
                  </div>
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
