import { useEffect, useState } from 'react'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { MakerMindModelPool } from './MakerMindModelPool'
import { openMakerMindProject } from '@/lib/makermind-open-project'
type Config = {
  capability?: string
  id: string
  name: string
  base: string
  model: string
  key: string
  enabled?: boolean
}
type Status = {
  models: (Omit<Config, 'key'> & { enabled: boolean })[]
  poolEnabled: boolean
  windows: string[]
  selected: string
  running: boolean
  exe?: string
  error: string
  version?: string
  labels?: Record<string, string>
  project?: string
  fault: string
}
declare global {
  interface Window {
    makerMind?: (op: string, args?: unknown) => Promise<any>
  }
}
const blank = { id: '', name: '', base: '', model: '', key: '' }
function useStatus() {
  const [s, set] = useState<Status>()
  useEffect(() => {
    if (!window.makerMind) return
    const refresh = () =>
      void window
        .makerMind?.('status')
        .then(set)
        .catch(() => set(undefined))
    refresh()
    const timer = setInterval(refresh, 3000)
    return () => clearInterval(timer)
  }, [])
  return s
}
function label(s: Status) {
  return (
    s.fault ||
    (s.selected
      ? '已连接'
      : s.windows.length
        ? '请选择窗口'
        : s.running
          ? '等待嘉立创 EDA 窗口'
          : s.exe
            ? '未启动'
            : '未检测到')
  )
}
export function EdaStatus() {
  const s = useStatus()
  return s ? (
    <span className="shrink-0 px-1 text-muted-foreground" title="设置 → 模型与嘉立创 EDA">
      EDA · {label(s)}
    </span>
  ) : null
}
export function Connections() {
  const s = useStatus()
  const [form, set] = useState(blank)
  const [msg, show] = useState('')
  const [result, report] = useState('')
  if (!s) return null
  async function run(op: string, args: unknown = form, eda = false) {
    const output = eda ? report : show
    output('处理中…')
    try {
      const r =
        op === 'open-project'
          ? await openMakerMindProject()
          : await window.makerMind!(op, args)
      if (op === 'save' || op === 'remove') set(blank)
      output(
        typeof r === 'object'
          ? JSON.stringify(r, null, 2)
          : r || (op === 'save' ? '已设为 Pi 默认模型，请新建对话' : '已完成')
      )
    } catch (e) {
      output(String(e).replace(/^.*Error: /, ''))
    }
  }
  return (
    <>
      <MakerMindModelPool models={s.models} enabled={s.poolEnabled} />
      <SettingsGroup title="模型供应商">
        <div className="grid gap-2 p-3 text-sm">
          <select
            aria-label="供应商配置"
            className="bg-background"
            value={form.id}
            onChange={(e) => set({ ...blank, ...s.models.find((m) => m.id === e.target.value) })}
          >
            <option value="">新增配置</option>
            {s.models.map((m, i) => (
              <option key={m.id} value={m.id}>
                {i === 0 ? '默认 · ' : ''}
                {m.name} / {m.model} ·{' '}
                {m.capability === 'tools'
                  ? '工具可用'
                  : m.capability === 'chat'
                    ? '仅聊天'
                    : '工具待检测'}
              </option>
            ))}
          </select>
          {(['name', 'base', 'model', 'key'] as const).map((k, i) => (
            <Input
              key={k}
              type={k === 'key' ? 'password' : 'text'}
              autoComplete="off"
              value={form[k]}
              placeholder={
                ['供应商', 'API Base URL（含版本路径）', '模型 ID', 'API Key（原地址留空保留）'][i]
              }
              onChange={(e) => set({ ...form, [k]: e.target.value.trim() })}
            />
          ))}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void run('test')}>
              测试连接
            </Button>
            <Button variant="outline" onClick={() => void run('test-tools')}>
              测试工具调用
            </Button>
            <Button onClick={() => void run('save')}>保存并设为默认</Button>
            {form.id && (
              <Button variant="outline" onClick={() => void run('remove', { id: form.id })}>
                删除配置
              </Button>
            )}
          </div>
          <span>{s.error || msg}</span>
        </div>
      </SettingsGroup>
      <SettingsGroup title={'嘉立创 EDA · ' + label(s)}>
        <div className="grid gap-2 p-3 text-sm">
          <span>
            {s.exe || '选择本地客户端'} · 官方 CLI {s.version || '待检测'} ·{' '}
            {s.project || '未打开工程'}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void run('open', {}, true)}>
              启动嘉立创 EDA
            </Button>
            <Button variant="outline" onClick={() => void run('open-project', {}, true)}>
              选择并打开工程
            </Button>
            <Button variant="outline" onClick={() => void run('refresh', {}, true)}>
              测试连接
            </Button>
            <select
              className="bg-background"
              aria-label="EDA 窗口"
              value={s.selected}
              onChange={(e) => void run('select', { id: e.target.value }, true)}
            >
              <option value="">选择窗口</option>
              {s.windows.map((w) => (
                <option key={w} value={w}>
                  {s.labels?.[w] || w}
                </option>
              ))}
            </select>
            {['project', 'components', 'nets'].map((which, i) => (
              <Button
                key={which}
                variant="outline"
                disabled={!s.selected}
                onClick={() => void run('read', { which }, true)}
              >
                {['当前工程', '器件', 'PCB 网络'][i]}
              </Button>
            ))}
          </div>
          {result && <pre className="max-h-48 overflow-auto select-text">{result}</pre>}
        </div>
      </SettingsGroup>
    </>
  )
}
