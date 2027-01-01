import { readModelMenuCatalog } from '@/runtime/native-chat/model-catalogs/model-menu-catalog-read'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { useState, useEffect } from 'react'
import { ChevronDown } from 'lucide-react'
import { useQuickAgent, setQuickAgent, quickAgentNames } from '@/lib/makermind-quick-agent'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { AgentChoiceMenu } from './launch-settings/AgentChoiceMenu'
import {
  agentPickerSessionOptions,
  type AgentDedicatedChoices
} from '../../../../shared/agent-launch/choices/agent-launch-choices'
import { PI_THINKING_LEVELS } from '../../../../shared/agent-session/options/reconciliation/structured-agent-session-effective-effort'

type Model = { id: string; model: string; name?: string; enabled: boolean }

export function useDesignLaunch(models: Model[], selected?: ReturnType<typeof useQuickAgent>) {
  const defaultAgent = useQuickAgent()
  const agent = selected ?? defaultAgent
  const [byAgent, set] = useState<Record<string, AgentDedicatedChoices | undefined>>({})
  const [lists, save] = useState<Record<string, AgentSessionModelOption[]>>({})
  const rows = lists[agent] ?? []
  const value = byAgent[agent]
  const receive = (next: AgentSessionModelOption[]) => {
    save((prev) => ({ ...prev, [agent]: next }))
    set((prev) => {
      const selection = prev[agent]
      if (!selection) return prev
      const current = next.find((m) => (selection.model ? m.id === selection.model : m.isDefault))
      if (!current) return { ...prev, [agent]: undefined }
      if (
        selection.options?.effort &&
        ![...current.efforts, ...(current.chatEfforts ?? [])].some(
          (e) => e.value === selection.options?.effort
        )
      )
        return { ...prev, [agent]: { model: selection.model } }
      return prev
    })
  }
  const configured = models
    .filter((m) => m.enabled)
    .map((m) => ({
      value: m.id + '/' + m.model,
      label: m.name ? m.name + ' · ' + m.model : m.model,
      model: m.model
    }))
  const builtin = agent === 'pi'
  const active = configured.find((m) => m.value === value?.model)
  const choices = builtin ? { ...value, model: active?.value } : value
  const change = (next?: AgentDedicatedChoices) => set((prev) => ({ ...prev, [agent]: next }))
  const options = choices ? agentPickerSessionOptions(choices) : {}
  return {
    agent,
    selected,
    rows,
    receive,
    useLocal: (model: string) => {
      set((prev) => ({ ...prev, pi: { model } }))
      setQuickAgent('pi')
    },
    choices,
    configured,
    change,
    sessionOptions: Object.keys(options).length ? options : undefined
  }
}

export function DesignModelPicker({
  launch,
  disabled,
  configure
}: {
  launch: ReturnType<typeof useDesignLaunch>
  disabled: boolean
  configure: () => void
}) {
  const { agent, choices, configured, change } = launch
  const builtin = agent === 'pi'
  const [open, toggle] = useState(false)
  const [refresh, reload] = useState(0)
  const [notice, note] = useState('')
  const [loading, load] = useState(false)
  const current = launch.rows.find((m) => (choices?.model ? m.id === choices.model : m.isDefault))
  const efforts = [
    ...new Map(
      [...(current?.efforts ?? []), ...(current?.chatEfforts ?? [])].map((e) => [e.value, e])
    ).values()
  ]
  const [local, found] = useState<{ name: string; model: string; base: string }[]>([])
  const [scanNote, report] = useState('')
  const [working, work] = useState(false)
  async function scan() {
    work(true)
    found([])
    report('正在读取本机模型服务…')
    try {
      const items = await window.makerMind?.('scan-local-models')
      if (!Array.isArray(items)) throw Error()
      found(items)
      report(
        items.length
          ? '选择后加入 MakerMind 并用于新设计，保留原模型排序。'
          : '未发现可读取的本地模型。请检查服务是否启动或需要密钥。'
      )
    } catch {
      report('扫描失败，请确认本地服务已启动。')
    } finally {
      work(false)
    }
  }
  async function add(base: string, model: string) {
    work(true)
    try {
      const id = await window.makerMind?.('add-discovered-local-model', { base, model })
      if (!id) throw Error('未能添加模型')
      launch.useLocal(id + '/' + model)
      window.dispatchEvent(new Event('mm:models-changed'))
      toggle(false)
    } catch (e) {
      report(String(e))
    } finally {
      work(false)
    }
  }
  useEffect(() => {
    if (!open || builtin) return
    const controller = new AbortController()
    const signal = controller.signal
    load(true)
    note('')
    void readModelMenuCatalog({ target: { kind: 'local' }, agent, relist: true }, true, signal)
      .then((result) => {
        if (signal.aborted) return
        if (!result || result.origin === 'unknown' || result.unavailable || !result.models.length) {
          note(
            result?.listingInProgress
              ? '目录仍在加载，请稍后刷新。'
              : '未取得可用模型列表，请检查智能体登录和连接。'
          )
          return
        }
        launch.receive(result.models)
        note('')
      })
      .catch(() => {
        if (!signal.aborted) note('读取智能体模型目录失败，请检查连接。')
      })
      .finally(() => {
        if (!signal.aborted) load(false)
      })
    return () => controller.abort()
  }, [open, agent, builtin, refresh])
  const label = builtin
    ? configured.find((m) => m.value === choices?.model)?.model
    : choices?.model
      ? current?.label ?? choices.model
      : undefined
  const effort = choices?.options?.effort
  const defaultChoice = { value: '__default__', label: '使用默认设置' }
  return (
    <Popover key={agent} open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label="选择模型和思考强度"
          className="inline-flex h-7 min-w-0 max-w-56 items-center gap-1 rounded-lg px-2 text-xs hover:bg-muted"
        >
          <span className="truncate">
            {label || '默认模型'}
            {effort ? ' · ' + effort : ''}
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="grid w-80 max-w-[90vw] max-h-[var(--radix-popover-content-available-height)] overflow-auto gap-3 p-3"
      >
        {builtin ? (
          <>
            {configured.length > 0 && (
              <AgentChoiceMenu
                row={false}
                label="模型"
                value={choices?.model ?? '__default__'}
                choices={[defaultChoice, ...configured]}
                onChange={(model) =>
                  change({ ...choices, model: model === '__default__' ? undefined : model })
                }
              />
            )}
            <AgentChoiceMenu
              row={false}
              label="思考强度"
              value={effort ?? '__default__'}
              choices={[defaultChoice, ...PI_THINKING_LEVELS.map((v) => ({ value: v, label: v }))]}
              onChange={(level) =>
                change({
                  ...choices,
                  options: level !== '__default__' ? { effort: level } : undefined
                })
              }
            />
            <button
              type="button"
              className="text-left text-xs text-muted-foreground hover:text-foreground"
              onClick={configure}
            >
              {configured.length ? '管理模型连接' : '添加模型连接'}
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs">
              <span>{quickAgentNames[agent]} · 本机智能体目录</span>
              <button type="button" disabled={loading} onClick={() => reload((n) => n + 1)}>
                刷新
              </button>
            </div>
            {loading || notice ? (
              <p role="status" className="text-xs text-muted-foreground">
                {loading ? '正在读取模型列表…' : notice}
              </p>
            ) : (
              launch.rows.length > 0 && (
                <>
                  <AgentChoiceMenu
                    row={false}
                    label="模型"
                    value={choices?.model ?? defaultChoice.value}
                    choices={[
                      defaultChoice,
                      ...launch.rows.map((m) => ({ value: m.id, label: m.label || m.id }))
                    ]}
                    onChange={(model) =>
                      change(model === defaultChoice.value ? undefined : { model })
                    }
                  />
                  {efforts.length > 0 && (
                    <AgentChoiceMenu
                      row={false}
                      label="思考强度"
                      value={effort ?? defaultChoice.value}
                      choices={[defaultChoice, ...efforts]}
                      onChange={(level) =>
                        change({
                          ...choices,
                          options: level === defaultChoice.value ? undefined : { effort: level }
                        })
                      }
                    />
                  )}
                </>
              )
            )}
            {notice && choices?.model && (
              <button type="button" className="text-xs" onClick={() => change(undefined)}>
                清除上次选择
              </button>
            )}
          </>
        )}
        {!launch.selected && <div className="grid gap-2 border-t pt-2 text-xs">
          <button
            className="text-left"
            type="button"
            disabled={working}
            onClick={() => void scan()}
          >
            扫描本地模型
          </button>
          {scanNote && (
            <p role="status" className="text-muted-foreground">
              {scanNote}
            </p>
          )}
          {local.map((m) => (
            <button
              type="button"
              disabled={working}
              className="rounded p-1 text-left break-all hover:bg-muted"
              key={JSON.stringify([m.base, m.model])}
              onClick={() => void add(m.base, m.model)}
            >
              添加并使用 · {m.model}
              <br />
              <span className="text-muted-foreground">
                {m.name} · {m.base}
              </span>
            </button>
          ))}
        </div>}
      </PopoverContent>
    </Popover>
  )
}
