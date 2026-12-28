import { useEffect, useState } from 'react'
import { CircuitBoard } from 'lucide-react'
import { Button } from '@/components/ui/button'

type StartupState = {
  stage: string
  progress: number
  message: string
  error?: string
  canRetry?: boolean
  canSkip?: boolean
}

export function MakerMindStartupGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [state, setState] = useState<StartupState | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    const poll = async (): Promise<void> => {
      if (!window.makerMind) return
      const next = (await window.makerMind('startup-state').catch(() => null)) as StartupState | null
      if (alive && next) setState(next)
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 350)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])
  if (!state || state.stage === 'ready') return <>{children}</>
  const run = (op: string): void => {
    if (!window.makerMind || busy) return
    setBusy(true)
    void window.makerMind(op).finally(() => setBusy(false))
  }
  const progress = Math.min(100, Math.max(0, state.progress || 0))
  return (
    <div className="grid h-screen w-screen place-items-center bg-background text-foreground">
      <div className="w-full max-w-md px-8 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-border bg-card">
          <CircuitBoard className="size-7 text-status-success" />
        </div>
        <h1 className="mt-5 text-lg font-semibold">MakerMind</h1>
        <p className="mt-2 text-xs text-muted-foreground">{state.message}</p>
        <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-full rounded-full bg-status-success transition-[width] duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-2 text-2xs tabular-nums text-muted-foreground">{progress}%</div>
        {state.stage === 'needs-login' ? (
          <Button className="mt-5" disabled={busy} onClick={() => run('startup-login')}>
            登录嘉立创账号
          </Button>
        ) : null}
        {state.stage === 'failed' || state.canRetry ? (
          <div className="mt-5 flex justify-center gap-2">
            <Button disabled={busy} onClick={() => run('startup-retry')}>重试</Button>
            {state.canSkip ? <Button variant="outline" onClick={() => run('startup-skip')}>以未连接状态进入</Button> : null}
          </div>
        ) : null}
        {state.stage === 'needs-login' && state.canSkip ? (
          <button type="button" className="mt-3 text-xs text-muted-foreground underline" onClick={() => run('startup-skip')}>
            暂不登录，先进入
          </button>
        ) : null}
      </div>
    </div>
  )
}
