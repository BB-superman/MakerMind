import type {
  NativeChatToolCallBlock,
  NativeChatToolResultBlock
} from '../../../../../shared/native-chat/native-chat-types'
import { Button } from '@/components/ui/button'
import { useDesignCanvas, useView } from './DesignActivity'
import { duration, status } from './design-projection'

export const designTools = new Map(
  Object.entries({
    eda_run_review: '运行工程体检',
    eda_get_review: '读取工程体检',
    eda_get_bom: '生成物料清单',
    eda_run_simulation: '运行测试台仿真',
    eda_propose_change: '拟定工程变更',
    wish_generate: '从草稿生成工程',
    eda_get_components: '读取器件',
    eda_get_nets: '读取网络',
    eda_get_project_summary: '读取工程概览',
    eda_get_project: '读取工程',
    eda_get_document: '读取图纸',
    eda_get_component_stats: '统计器件',
    eda_find_component: '查找器件',
    requirements_propose: '拟定需求',
    requirements_check: '检查需求'
  })
)
function fields(value: unknown): Record<string, unknown> {
  if (typeof value === 'string' && value.length < 256000) {
    try {
      value = JSON.parse(value)
    } catch {
      return {}
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
export function DesignToolRecord({
  call,
  result
}: {
  call: NativeChatToolCallBlock
  result?: NativeChatToolResultBlock
}) {
  const canvas = useDesignCanvas()
  const open = useView()
  const paired =
    result && (!call.callId || !result.callId || result.callId === call.callId) ? result : undefined
  const state = call.endedAs ?? (paired?.isError ? 'failed' : call.state)
  const input = fields(call.input)
  const output = fields(state === 'failed' || call.endedAs ? undefined : paired?.output)
  const report = fields(output.report)
  const bom = fields(output.bom)
  const review = call.name === 'eda_run_review' || call.name === 'eda_get_review'
  const simulation = call.name === 'eda_run_simulation'
  const project = fields((review ? report : bom).project)
  const target = review ? 'review' : call.name === 'eda_get_bom' ? 'bom' : undefined
  const canOpen = target && canvas.uuid && project.uuid === canvas.uuid
  const verdict = simulation ? report.status : review ? fields(report.summary).status : undefined
  const analysis = ['divider-dc', 'rc-lowpass-ac', 'rc-lowpass-tran'].find(
    (key) => key === input.analysis
  )
  return (
    <details className="rounded-md border px-2 py-1 text-xs">
      <summary className="cursor-pointer">
        {designTools.get(call.name)} · {state ? status(state) : paired ? '已返回' : '状态不可用'}
        {call.durationMs !== undefined ? ` · ${duration(0, call.durationMs)}` : ''}
      </summary>
      <div className="mt-2 space-y-1 text-muted-foreground">
        <p>工具 · {call.name}</p>
        <p>
          {analysis
            ? `分析类型 · ${analysis}`
            : Array.isArray(input.operations)
              ? `${input.operations.length} 项操作`
              : Object.keys(input).length
                ? '参数摘要不可用'
                : '无可显示参数'}
        </p>
        {typeof verdict === 'string' ? (
          <p>
            {simulation ? '测试台仿真' : '软件体检'} · {status(verdict)}，不代表实物验证。
          </p>
        ) : Array.isArray(bom.rows) ? (
          <p>
            返回 {bom.rows.length} 行物料{bom.truncatedRows ? '（部分）' : ''}
          </p>
        ) : (
          <p>结果摘要不可用</p>
        )}
        {canOpen && target && (
          <Button size="xs" variant="outline" onClick={() => open(target)}>
            查看当前工程{review ? '体检' : 'BOM'}
          </Button>
        )}
      </div>
    </details>
  )
}
