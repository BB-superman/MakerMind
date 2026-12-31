import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { updateMakerMindWorkbenchLayout } from '@/lib/makermind-workbench-layout'
import {
  duration,
  history,
  operations,
  phases,
  projectPhases,
  projectQueue,
  sameProject,
  status,
  type Audit,
  type Canvas,
  type QueueTask,
  type Rail,
  type Session
} from './design-projection'

type View = 'schematic' | 'pcb' | '3d' | 'bom' | 'review' | 'simulation' | 'release'
type State = {
  canvas: Canvas
  queue: QueueTask[]
  session?: Session
  rail?: Rail
  narrow: boolean
  setCanvas: (canvas: Canvas) => void
  setSession: (session?: Session) => void
}
const Context = createContext<State>({
  canvas: {},
  queue: [],
  narrow: false,
  setCanvas: () => {},
  setSession: () => {}
})
export function useDesignCanvas() {
  return useContext(Context).canvas
}
export function useCanvasPublisher() {
  return useContext(Context).setCanvas
}

export function DesignProvider({ children, narrow }: { children: ReactNode; narrow: boolean }) {
  const [canvas, setCanvas] = useState<Canvas>({})
  const [rail, setRail] = useState<Rail>()
  const [session, setSession] = useState<Session>()
  const { uuid, path } = canvas
  useEffect(() => {
    setRail(undefined)
    if (!uuid && !path) {
      return
    }
    let live = true
    let sequence = 0
    async function load() {
      const id = ++sequence
      try {
        const next: Rail | undefined = await window.makerMind?.('rail-status')
        if (live && id === sequence) {
          setRail(next && sameProject({ uuid, path }, next) ? next : undefined)
        }
      } catch {
        if (live && id === sequence) {
          setRail(undefined)
        }
      }
    }
    void load()
    const off = window.makerMindOn?.('mm:rail-status-changed', () => void load())
    const timer = window.setInterval(() => void load(), 3500)
    return () => {
      live = false
      off?.()
      window.clearInterval(timer)
    }
  }, [uuid, path])
  const current = rail && sameProject(canvas, rail) ? rail : undefined
  const value = useMemo(
    () => ({
      canvas,
      queue: projectQueue(canvas, current),
      session,
      rail: current,
      setCanvas,
      setSession,
      narrow
    }),
    [canvas, current, session, narrow]
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useView() {
  const { canvas, narrow } = useContext(Context)
  return (tab: View) => {
    if (!canvas.uuid) {
      return
    }
    updateMakerMindWorkbenchLayout({
      designOpen: true,
      ...(narrow ? { chatOpen: false } : {}),
      inspectorOpen: !['schematic', 'pcb', '3d'].includes(tab)
    })
    window.dispatchEvent(new CustomEvent('mm:artifact', { detail: { uuid: canvas.uuid, tab } }))
  }
}

export function StageBar() {
  const { canvas, session, rail, queue } = useContext(Context)
  const facts = rail?.design
  const values = projectPhases(
    { ...canvas, review: facts?.review ?? canvas.review },
    queue,
    session?.taskId && session.taskId === facts?.active?.taskId
      ? session
      : (facts?.active ?? session),
    facts?.hasPlan
  )
  if (facts?.requirementVersion) {
    values.set('需求', `V${facts.requirementVersion}`)
  }
  const open = useView()
  return (
    <nav
      aria-label="设计阶段"
      className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap"
    >
      {phases.map((phase) => {
        const value = values.get(phase)
        const target: View | undefined =
          phase === '电路'
            ? canvas.schematic
              ? 'schematic'
              : canvas.pcb
                ? 'pcb'
                : undefined
            : phase === '检查'
              ? 'review'
              : phase === '仿真'
                ? 'simulation'
                : phase === '交付'
                  ? 'release'
                  : undefined
        return (
          <button
            type="button"
            key={phase}
            disabled={!target}
            onClick={() => target && open(target)}
            className={`shrink-0 rounded px-2 py-1 text-2xs enabled:hover:bg-accent ${
              value?.includes('失败')
                ? 'text-destructive'
                : value?.endsWith('中')
                  ? 'bg-accent text-accent-foreground'
                  : value
                    ? 'text-foreground'
                    : 'text-muted-foreground'
            }`}
          >
            {phase}
            <span className="ml-1 opacity-75">{value ?? '未开始'}</span>
          </button>
        )
      })}
    </nav>
  )
}

function QueueRecord({ task, count }: { task: QueueTask; count: number }) {
  const progress = task.progress
  return (
    <details className="rounded-md border px-2 py-1.5">
      <summary className="cursor-pointer">
        变更队列 · {operations.get(task.stage)?.[1] ?? '应用工程变更'} · {status(task.state)}
      </summary>
      <p className="mt-1 text-muted-foreground">
        {count} 项变更 · {duration(task.startedAt, task.completedAt)}
      </p>
      {Number.isSafeInteger(progress?.total) && Number.isSafeInteger(progress?.completed) && (
        <p>
          已处理 {progress?.completed} / {progress?.total}
        </p>
      )}
      {task.state === 'completed' && <p>变更任务已结束，验收结论以工程检查报告为准。</p>}
    </details>
  )
}
export function ExecutionRecords({ state }: { state: Session }) {
  const { canvas, queue, setSession, rail } = useContext(Context)
  const open = useView()
  const { scope, taskId, stage, running, uuid, path, projectActive, requirementVersion } = state
  const [trail, setTrail] = useState<{ scope: string; id: string; steps: string[] }>()
  const [logs, setLogs] = useState<Audit[]>([])
  useEffect(() => {
    setSession({ scope, taskId, stage, running, uuid, path, projectActive, requirementVersion })
    return () => setSession(undefined)
  }, [setSession, scope, taskId, stage, running, uuid, path, projectActive, requirementVersion])
  useEffect(() => {
    if (!taskId) {
      return
    }
    const id = taskId
    function add(step: string) {
      if (!operations.has(step)) {
        return
      }
      setTrail((old) => {
        const steps = old?.scope === scope && old.id === id ? old.steps : []
        return steps.includes(step) ? old : { id, scope, steps: [...steps, step] }
      })
    }
    add(stage)
    if (!running) {
      return
    }
    return window.makerMindOn?.('mm:wish-progress', (event) => {
      if (event.scope === scope && event.taskId === id) {
        add(event.stage)
      }
    })
  }, [scope, taskId, running, stage])
  useEffect(() => {
    if (!taskId) {
      return
    }
    let active = true
    void window
      .makerMind?.('audit-list', { taskId, transactionId: scope })
      .then((events) => {
        if (active) {
          setLogs(Array.isArray(events) ? events : [])
        }
      })
      .catch(() => {
        if (active) {
          setLogs([])
        }
      })
    return () => {
      active = false
    }
  }, [scope, taskId, running])
  const linked = projectActive !== false && sameProject(canvas, state)
  const related =
    linked && state.change ? queue.filter((t) => t.transactionId === state.change?.id) : []
  const events = taskId ? history(logs, scope, taskId) : []
  const steps = trail?.scope === scope && trail.id === taskId ? trail.steps : []
  const start = events.find((e) => e.type.endsWith('.started'))
  const end = events.findLast((e) =>
    /\.(generated|failed|cancelled|verified|resolved|unresolved)$/.test(e.type)
  )
  const generated = stage === 'generated' && !running
  const review = rail?.design?.review ?? canvas.review
  const preview = events.some((e) => e.type.startsWith('wish.preview.'))
  const source = preview
    ? '在线预检'
    : events.some((e) => e.type.startsWith('wish.recovery.'))
      ? '工程恢复'
      : '工程生成工具'
  return (
    <>
      {taskId &&
        (running ||
          generated ||
          ['failed', 'cancelled', 'interrupted'].includes(stage) ||
          (stage === 'proposal' && preview)) && (
          <details className="rounded-md border px-2 py-1.5">
            <summary className="cursor-pointer font-medium">
              {source} · {running ? (operations.get(stage)?.[1] ?? '进行中') : status(stage)} ·{' '}
              {duration(start?.at, end?.at)}
              {generated && linked && (
                <span className="ml-2 text-muted-foreground">
                  {[
                    canvas.schematic && '原理图',
                    canvas.pcb && 'PCB',
                    review && `体检${status(review)}`
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </summary>
            <div className="mt-2 space-y-1 text-muted-foreground">
              {requirementVersion ? <p>当前需求版本 V{requirementVersion}</p> : null}
              {events.map((e, i) => (
                <p key={i}>
                  {new Date(e.at).toLocaleTimeString()} · {e.name}
                </p>
              ))}
              {steps.length > 0 ? (
                <p>观测到的操作 · {steps.map((step) => operations.get(step)?.[1]).join(' → ')}</p>
              ) : (
                <p>历史步骤详情不可用</p>
              )}
              {!events.length && <p>审计时间不可用</p>}
              {state.onlineParts?.taskId === taskId && state.onlineParts.simulation && (
                <p>
                  预检测试台仿真 · {state.onlineParts.simulation.verified ? '已验证' : '未验证'}
                  ，不代表整板结果。
                </p>
              )}
              {generated && <p>工程已生成。生成记录不包含打样或通电验证结论。</p>}
              {linked && generated && (
                <>
                  <p>
                    当前工程 · {review ? `软件体检${status(review)}` : '无可用体检结论'}
                    {canvas.simulation ? ` · 测试台仿真${status(canvas.simulation)}` : ''}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        ['schematic', '原理图', canvas.schematic],
                        ['pcb', 'PCB', canvas.pcb],
                        ['3d', '3D', canvas.pcb],
                        ['bom', 'BOM', canvas.bom],
                        ['simulation', '仿真', canvas.simulation],
                        ['review', '检查', true],
                        ['release', '交付', canvas.delivery]
                      ] as const
                    ).map(([tab, label, available]) =>
                      available ? (
                        <Button key={tab} variant="outline" size="xs" onClick={() => open(tab)}>
                          {label}
                        </Button>
                      ) : null
                    )}
                  </div>
                </>
              )}
            </div>
          </details>
        )}
      {related.map((task) => (
        <QueueRecord key={task.id} task={task} count={state.change?.changeCount ?? 0} />
      ))}
    </>
  )
}
