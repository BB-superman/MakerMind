import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import makerMindLogo from '../../../../../resources/logo.png'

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
  const ready = state?.stage === 'ready'
  useEffect(() => {
    if (ready) return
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
  }, [ready])
  if (ready) return <>{children}</>
  const run = (op: string): void => {
    if (!window.makerMind || busy) return
    setBusy(true)
    void window.makerMind(op).finally(() => setBusy(false))
  }
  const progress = Math.min(100, Math.max(0, state?.progress || 5))
  return (
    <div className="maker-startup relative grid h-screen w-screen place-items-center overflow-hidden bg-[#0a0c0f] text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(52,211,153,.10),transparent_38%)]" />
      <div className="relative w-full max-w-[420px] px-8 text-center">
        <div className="mx-auto size-24 overflow-hidden rounded-[24px] border border-white/10 bg-[#11151a] shadow-xl shadow-black/35">
          <img src={makerMindLogo} alt="MakerMind" className="size-full object-contain" draggable={false} />
        </div>
        <h1 className="mt-7 text-xl font-semibold tracking-tight">MakerMind</h1>
        <p className="mt-1.5 text-[11px] tracking-wide text-muted-foreground">AI 硬件工程工作台</p>
        <div className="mt-8 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-full rounded-full bg-status-success"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{state?.message || '正在准备 MakerMind…'}</span>
          <span className="tabular-nums">{progress}%</span>
        </div>
        {state?.stage === 'needs-login' ? (
          <Button className="mt-5" disabled={busy} onClick={() => run('startup-login')}>
            登录嘉立创账号
          </Button>
        ) : null}
        {state?.stage === 'failed' || state?.canRetry ? (
          <div className="mt-5 flex justify-center gap-2">
            <Button disabled={busy} onClick={() => run('startup-retry')}>重试</Button>
            {state?.canSkip ? <Button variant="outline" onClick={() => run('startup-skip')}>以未连接状态进入</Button> : null}
          </div>
        ) : null}
        {state?.stage === 'needs-login' && state.canSkip ? (
          <button type="button" className="mt-3 text-xs text-muted-foreground underline" onClick={() => run('startup-skip')}>
            暂不登录，先进入
          </button>
        ) : null}
      </div>
    </div>
  )
}
