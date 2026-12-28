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
      <style>{`
        @keyframes maker-startup-logo { 0% { opacity: 0; transform: scale(.82) translateY(10px); } 60% { opacity: 1; transform: scale(1.03) translateY(0); } 100% { opacity: 1; transform: scale(1); } }
        @keyframes maker-startup-orbit { to { transform: rotate(360deg); } }
        @keyframes maker-startup-shimmer { 0% { transform: translateX(-120%); } 100% { transform: translateX(320%); } }
        @keyframes maker-startup-pulse { 0%,100% { opacity: .45; transform: scale(.92); } 50% { opacity: 1; transform: scale(1.06); } }
      `}</style>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(52,211,153,.10),transparent_38%)]" />
      <div className="relative w-full max-w-[420px] px-8 text-center">
        <div className="relative mx-auto size-28">
          <div className="absolute inset-[-10px] rounded-[34px] border border-white/[0.06]" style={{ animation: 'maker-startup-pulse 2.4s ease-in-out infinite' }} />
          <div className="absolute inset-[-5px] overflow-hidden rounded-[32px]">
            <div className="absolute inset-[-40%] bg-[conic-gradient(from_0deg,transparent_0deg,rgba(52,211,153,.65)_55deg,transparent_120deg,transparent_360deg)]" style={{ animation: 'maker-startup-orbit 2.8s linear infinite' }} />
          </div>
          <div className="absolute inset-0 overflow-hidden rounded-[28px] border border-white/10 bg-[#11151a] shadow-2xl shadow-black/50" style={{ animation: 'maker-startup-logo .65s cubic-bezier(.2,.8,.2,1) both' }}>
            <img src={makerMindLogo} alt="MakerMind" className="size-full object-contain" draggable={false} />
          </div>
        </div>
        <h1 className="mt-7 text-xl font-semibold tracking-tight">MakerMind</h1>
        <p className="mt-1.5 text-[11px] tracking-wide text-muted-foreground">AI 硬件工程工作台</p>
        <div className="mt-8 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="relative h-full overflow-hidden rounded-full bg-status-success transition-[width] duration-500 ease-out"
            style={{ width: `${progress}%` }}
          >
            <span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent" style={{ animation: 'maker-startup-shimmer 1.35s ease-in-out infinite' }} />
          </div>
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
