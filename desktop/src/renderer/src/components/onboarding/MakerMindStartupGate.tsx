import { EnvironmentCheck } from './EnvironmentCheck'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { MakerMindLogo, MakerMindWordmark } from '@/components/brand/MakerMindLogo'

type StartupState = {
  stage: string
  progress: number
  message: string
  error?: string
  canRetry?: boolean
  canSkip?: boolean
}

export function MakerMindStartupGate({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const [state, setState] = useState<StartupState | null>(null)
  const [busy, setBusy] = useState(false)
  const [connectionAttempt, setConnectionAttempt] = useState(0)
  const needsLogin = state?.stage === 'needs-login'
  const waitingForLogin = needsLogin || (state?.stage === 'account' && state.canSkip)
  const showActions = needsLogin || state?.stage === 'failed' || state?.canRetry
  const ready = state?.stage === 'ready'
  const [exited, setExited] = useState(false)
  const finishExit = useCallback(() => setExited(true), [])
  useEffect(() => {
    if (ready) {
      return
    }
    let alive = true
    let polling = false
    const poll = async (): Promise<void> => {
      if (!window.makerMind || polling) {
        return
      }
      polling = true
      const next = (await window
        .makerMind('startup-state')
        .catch(() => null)) as StartupState | null
      polling = false
      if (alive && next) {
        setState(next)
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 350)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [ready])
  if (exited) {
    return <>{children}</>
  }
  if (state?.stage === 'environment') {
    return (
      <div className="grid h-screen place-items-center overflow-auto bg-background text-foreground">
        <EnvironmentCheck startup />
      </div>
    )
  }
  const run = (op: string): void => {
    if (!window.makerMind || busy) {
      return
    }
    if (op !== 'startup-skip') {
      setState((current) => current && { ...current, stage: 'connecting', canRetry: false })
      setConnectionAttempt((attempt) => attempt + 1)
    }
    setBusy(true)
    void window
      .makerMind(op)
      .catch((error: unknown) => {
        setState((current) => ({
          stage: 'failed',
          progress: current?.progress ?? 0,
          message: String(error),
          canRetry: true,
          canSkip: true
        }))
      })
      .finally(() => setBusy(false))
  }
  const progress = Math.min(100, Math.max(0, state?.progress || 5))
  return (
    <div className="maker-startup relative grid h-screen w-screen place-items-center overflow-auto py-6 bg-background text-foreground">
      <div className="relative w-full max-w-[420px] px-8 text-center">
        <MakerMindLogo
          variant={connectionAttempt ? 'trace' : 'magnet'}
          attempt={connectionAttempt}
          placement="startup"
          onExit={ready ? finishExit : undefined}
          width={108}
          className="mx-auto"
          motion={state?.stage === 'failed' ? 'still' : waitingForLogin ? 'idle' : 'loading'}
        />
        <h1 className="mt-6 flex justify-center">
          <MakerMindWordmark width={166} />
        </h1>
        <p className="mt-3 text-xs tracking-[0.24em] text-muted-foreground">赋形于未有</p>
        <div className="mt-8 h-0.5 overflow-hidden rounded-full bg-muted">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-full rounded-full bg-foreground/80 motion-safe:transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-3 flex items-start justify-between gap-4 text-left text-xs text-muted-foreground">
          <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
            {state?.message || '正在准备 MakerMind…'}
          </span>
          <span className="shrink-0 tabular-nums">{progress}%</span>
        </div>
        {showActions ? (
          <div className="mt-6 flex flex-col items-center gap-2">
            <Button
              className="h-10 w-full max-w-[240px]"
              disabled={busy}
              onClick={() => run(needsLogin ? 'startup-login' : 'startup-retry')}
            >
              {needsLogin ? '登录嘉立创账号' : '重试'}
            </Button>
            {state?.canSkip ? (
              <Button
                variant="ghost-muted"
                className="h-8 w-full max-w-[240px] text-xs"
                disabled={busy}
                onClick={() => run('startup-skip')}
              >
                {needsLogin ? '暂不登录，先进入' : '以未连接状态进入'}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
