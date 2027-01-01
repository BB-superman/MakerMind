import { useEffect, useState } from 'react'
import { CircleCheck, CircleDashed, Download, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

const tools = [
  ['eda', '嘉立创 EDA 专业版', '连接工作区、读写原理图和 PCB 时需要'],
  ['git', 'Git for Windows', '可选 · 管理工程版本和变更记录'],
  ['spice', 'ngspice', '本地电路仿真'],
  ['pio', 'PlatformIO', '编译和烧录固件'],
  ['parts', '器件与网表', '器件封装、引脚和网络核对'],
  ['circuit', '电路分析', '解析计算与元件容差分析'],
  ['board', 'PCB 工具', '布线、热分析与电磁仿真'],
  ['assembly', '三维装配', '外壳建模、预览和干涉检查'],
  ['print', 'PrusaSlicer', '打印分件切片'],
  ['emulator', '固件仿真', '运行芯片指令与显示模拟']
] as const

type Tool = (typeof tools)[number][0]
type Report = Record<Tool, string>

export function EnvironmentCheck({ startup = false }: { startup?: boolean }): React.JSX.Element {
  const [report, setReport] = useState<Report>()
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function run(op: string, id?: Tool): Promise<void> {
    const invoke = window.makerMind
    if (!invoke) {
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (op === 'environment-check' || op === 'choose-eda-exe') {
        if (op === 'choose-eda-exe' && !(await invoke(op))) {
          return
        }
        setReport(await invoke('environment-check'))
      } else {
        await invoke(op, { id })
        if (id) {
          setMessage(
            id === 'spice'
              ? '解压后将环境变量 MAKERMIND_NGSPICE 指向 ngspice_con.exe，再重启应用。'
              : '已打开官方下载页。安装完成后，请返回这里重新检查。'
          )
        }
      }
    } catch (cause) {
      setError(String(cause))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void run('environment-check')
  }, [])
  const ordered = [...tools].sort(([a], [b]) => Number(!!report?.[a]) - Number(!!report?.[b]))
  const missing = ordered.filter(([id]) => !report?.[id]).length
  return (
    <section className="mx-auto w-full max-w-xl p-6 text-left">
      <h2 className="text-lg font-semibold">本地环境检查</h2>
      <p className="mt-1 text-sm text-muted-foreground" role="status">
        {!report
          ? busy
            ? '正在查找本机已安装的工具…'
            : '检查未完成，请重试。'
          : missing
            ? '发现 ' + missing + ' 项缺失，已排在最前。安装后请重新检查。'
            : '已找到全部 ' + tools.length + ' 组工具，可以继续连接。'}
      </p>
      <div className="my-4 max-h-[44vh] overflow-y-auto divide-y rounded-lg border px-4">
        {ordered.map(([id, name, description]) => {
          const path = report?.[id]
          const internal = !['eda', 'git', 'spice', 'pio'].includes(id)
          return (
            <div key={id} className="flex flex-wrap items-center gap-3 py-3">
              {path ? (
                <CircleCheck className="size-4" />
              ) : (
                <CircleDashed className="size-4 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1 basis-48">
                <div className="text-sm font-medium">{name}</div>
                <p className="mt-1 text-xs text-muted-foreground">{description}</p>
                {path ? (
                  <p title={path} className="mt-1 truncate text-xs text-muted-foreground">
                    {path.includes('engineering-tools') ? 'MakerMind 随附' : path}
                  </p>
                ) : null}
              </div>
              {path ? (
                <span className="text-xs">已检测到</span>
              ) : report && internal ? (
                <Button size="sm" variant="outline" onClick={() => setMessage(
                  name + '缺少文件。请从完整发布包重新解压 resources/engineering-tools 到应用目录，随后重新检查。'
                )}>修复方法</Button>
              ) : report ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-label={`快速下载 ${name}`}
                  onClick={() => void run('environment-download', id)}
                >
                  <Download />
                  快速下载
                </Button>
              ) : null}
            </div>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {message || '下载会打开官方网站。可先离线进入，稍后在设置中补齐工具。'}
      </p>
      {error ? (
        <p role="alert" className="mt-2 break-words text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void run('environment-check')}
        >
          <RefreshCw className={busy ? 'animate-spin' : ''} />
          重新检查
        </Button>
        <Button
          size="sm"
          variant="ghost-muted"
          disabled={busy}
          onClick={() => void run('choose-eda-exe')}
        >
          选择 EDA 程序
        </Button>
      </div>
      {startup ? (
        <div className="mt-6 flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button variant="ghost-muted" onClick={() => void run('startup-skip')}>
            离线进入
          </Button>
          <Button disabled={busy || !report?.eda} onClick={() => void run('environment-continue')}>
            继续连接
          </Button>
        </div>
      ) : null}
    </section>
  )
}

export function EnvironmentSettings(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <details className="mt-4" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-medium">本地环境检查与下载</summary>
      {open ? <EnvironmentCheck /> : null}
    </details>
  )
}
