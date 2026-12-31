export type Project = { uuid?: string; path?: string }
export type Session = Project & {
  scope: string
  taskId?: string
  stage: string
  running: boolean
  projectActive?: boolean
  requirementVersion?: number
  change?: { id: string; changeCount: number }
  onlineParts?: { taskId?: string; simulation?: { verified: boolean } }
}
export type Canvas = Project & {
  schematic?: boolean
  pcb?: boolean
  draft?: boolean
  review?: string
  simulation?: string
  pipeline?: string
  delivery?: string
  bom?: boolean
}
export type QueueTask = {
  id: string
  transactionId: string
  state: string
  stage: string
  startedAt?: number
  completedAt?: number
  updatedAt: number
  progress?: { completed?: number; total?: number }
}
export type Rail = Project & {
  design?: { active?: Session; requirementVersion?: number; hasPlan?: boolean; review?: string }
  queue?: QueueTask[]
  changes?: { id: string }[]
}
export type Audit = {
  id: string
  timestamp: number
  transactionId: string
  taskId: string
  type: string
}
export const phases = ['需求', '方案', '电路', '仿真', 'EDA', '检查', '交付'] as const
export type Phase = (typeof phases)[number]
export const operations = new Map<string, [Phase, string]>([
  ['starting', ['EDA', '准备工程']],
  ['authoring', ['方案', '编写设计方案']],
  ['matching', ['方案', '核对器件和封装']],
  ['creating', ['EDA', '创建云端工程']],
  ['building', ['电路', '构建设计']],
  ['schematic', ['电路', '放置原理图器件']],
  ['pcb', ['电路', '导入 PCB']],
  ['repairing', ['电路', '修正设计']],
  ['switching', ['EDA', '发布并切换工程']],
  ['verifying', ['检查', '核对工程']],

  ['checking-source', ['电路', '核对变更来源']],
  ['copying', ['电路', '复制工程']],
  ['checkpoint', ['电路', '保存检查点']],
  ['verified', ['检查', '核验变更']]
])
const labels = new Map(
  Object.entries({
    completed: '已完成',
    generated: '已生成',
    running: '进行中',
    queued: '排队中',
    cancelling: '取消中',
    cancelled: '已取消',
    failed: '失败',
    interrupted: '已中断',
    unverifiable: '未确认',
    proposal: '待确认',
    passed: '通过',
    passed_with_warnings: '有警告',
    unverified: '未验证',
    'engine-unavailable': '引擎不可用',
    blocked: '受阻',
    incomplete: '未完成',
    'ready-for-production': '门禁就绪'
  })
)
export function status(value?: string) {
  return labels.get(value ?? '') ?? '未知'
}
export function sameProject(a: Project, b: Project) {
  if (a.path && b.path && a.path !== b.path) {
    return false
  }
  if (a.uuid && b.uuid) {
    return a.uuid === b.uuid
  }
  return Boolean(a.path && b.path && a.path === b.path)
}
export function projectQueue(canvas: Canvas, rail?: Rail) {
  if (!rail || !sameProject(canvas, rail) || !rail.path) {
    return []
  }
  const ids = new Set(rail.changes?.map((change) => change.id))
  const latest = new Map<string, QueueTask>()
  for (const task of rail.queue ?? []) {
    const prior = latest.get(task.id)
    if (
      ids.has(task.transactionId) &&
      task.id &&
      Number.isFinite(task.updatedAt) &&
      (!prior || task.updatedAt > prior.updatedAt)
    ) {
      latest.set(task.id, task)
    }
  }
  return [...latest.values()].sort((a, b) => b.updatedAt - a.updatedAt)
}
export function projectPhases(canvas: Canvas, queue: QueueTask[], session?: Session, plan = false) {
  const result = new Map<Phase, string>()
  if (canvas.schematic || canvas.pcb) {
    result.set(
      '电路',
      canvas.schematic && canvas.pcb ? '原理图和 PCB' : canvas.pcb ? '有 PCB' : '有原理图'
    )
  }
  if (canvas.uuid) {
    result.set('EDA', canvas.draft ? '草稿' : '已打开')
  }
  if (canvas.simulation) {
    result.set('仿真', status(canvas.simulation))
  }
  if (canvas.review || canvas.pipeline) {
    result.set(
      '检查',
      [
        canvas.review && `体检${status(canvas.review)}`,
        canvas.pipeline && `流水线${status(canvas.pipeline)}`
      ]
        .filter(Boolean)
        .join(' · ')
    )
  }
  if (canvas.delivery) {
    result.set('交付', status(canvas.delivery))
  }
  if (plan) {
    result.set('方案', '有计划')
  }
  const task = queue.find((q) => ['queued', 'running', 'cancelling'].includes(q.state)) ?? queue[0]
  if (task) {
    const phase = operations.get(task.stage)?.[0] ?? '电路'
    result.set(phase, [result.get(phase), `变更${status(task.state)}`].filter(Boolean).join(' · '))
  }
  if (session && session.projectActive !== false && sameProject(canvas, session)) {
    if (session.requirementVersion) {
      result.set('需求', `V${session.requirementVersion}`)
    }
    const operation = operations.get(session.stage)
    if (session.taskId && session.running && operation) {
      result.set(operation[0], `${operation[1]}中`)
    } else if (
      session.taskId &&
      ['failed', 'interrupted', 'cancelled', 'generated'].includes(session.stage)
    ) {
      result.set('EDA', `生成${session.stage === 'generated' ? '完成' : status(session.stage)}`)
    }
  }
  return result
}
const auditNames = new Map(
  Object.entries({
    'wish.started': '开始生成',
    'wish.preview.started': '开始预检',
    'wish.preview.resolved': '预检已匹配',
    'wish.preview.unresolved': '预检有缺项',
    'wish.bound': '绑定工程',
    'wish.generated': '生成工程',
    'wish.recovery.started': '开始恢复',
    'wish.recovery.verified': '恢复核验完成',
    'wish.failed': '生成失败',
    'wish.cancelled': '生成取消',
    'wish.preview.cancelled': '预检取消',
    'wish.preview.failed': '预检失败'
  })
)
export function history(events: Audit[], scope: string, taskId: string) {
  const unique = new Map<string, { at: number; name: string; type: string }>()
  for (const event of events) {
    const name = auditNames.get(event.type)
    if (
      name &&
      event.id &&
      event.transactionId === scope &&
      event.taskId === taskId &&
      Number.isFinite(event.timestamp)
    ) {
      if ((unique.get(event.id)?.at ?? -Infinity) > event.timestamp) {
        continue
      }
      unique.set(event.id, { at: event.timestamp, name, type: event.type })
    }
  }
  return [...unique.values()].sort((a, b) => a.at - b.at)
}
export function duration(start?: number, end?: number) {
  return start !== undefined && end !== undefined && Number.isFinite(end - start) && end >= start
    ? `${((end - start) / 1000).toFixed(1)} 秒`
    : '耗时不可用'
}
