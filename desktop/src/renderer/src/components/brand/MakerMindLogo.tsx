import { useLayoutEffect, useRef } from 'react'
import { paint, type Entry } from './paint-mark'
import './brand.css'

type Motion = 'loading' | 'idle' | 'still' | 'micro' | 'once'
type LogoProps = {
  onExit?: () => void
  attempt?: number
  variant?: Entry
  width: number
  motion?: Motion
  delay?: number
  placement?: 'startup' | 'home' | 'chat' | 'about'
  className?: string
}

export function MakerMindBadge({ size, className = '' }: { size: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={'mm-badge ' + className}
      style={{ width: size, height: size }}
    />
  )
}

export function MakerMindWordmark({ width }: { width: number }) {
  return <span role="img" aria-label="MakerMind" className="mm-wordmark" style={{ width }} />
}

export function MakerMindLogo({
  variant,
  onExit,
  attempt,
  width,
  motion = 'loading',
  placement,
  delay = 0,
  className = ''
}: LogoProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const requestExit = useRef<((done: () => void) => void) | null>(null)
  useLayoutEffect(() => {
    requestExit.current = null
    const host = ref.current
    if (!host) {
      return
    }
    if (!variant) {
      const pause = () => {
        host.toggleAttribute('data-hidden', document.hidden)
      }
      pause()
      document.addEventListener('visibilitychange', pause)
      return () => document.removeEventListener('visibilitychange', pause)
    }
    const canvas = host.querySelector('canvas')
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) {
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let position = 0
    let start = performance.now() + delay
    let hiddenAt = document.hidden ? performance.now() : null
    const style = getComputedStyle(host)
    const accent = style.getPropertyValue('--status-success').trim() || style.color
    const entryMs = placement === 'startup' ? 2200 : 1600
    let done: (() => void) | undefined
    let exitStart: number | undefined
    const finish = () => {
      cancelAnimationFrame(frame)
      done?.()
      done = undefined
    }
    const settle = () => {
      cancelAnimationFrame(frame)
      position = 1
      host.dataset.phase = 'rest'
      finish()
    }
    const tick = (now: number) => {
      if (reduced.matches || !host.getClientRects().length || host.dataset.motion === 'still') {
        settle()
        return
      }
      if (placement === 'startup' && !position && now > start) {
        start = now - 1
      }
      if (exitStart !== undefined) {
        position = Math.min(1, 1 - (now - exitStart) / 1100)
        if (position <= 0) {
          finish()
          return
        }
      } else {
        position = Math.max(0, Math.min(1, (now - start) / entryMs))
        if (position >= 1) {
          if (!done) {
            settle()
            return
          }
          exitStart = now
        }
      }
      try {
        paint(ctx, variant, position, style.color, accent)
      } catch {
        settle()
        return
      }
      frame = requestAnimationFrame(tick)
    }
    requestExit.current = (complete) => {
      done = complete
      if (document.hidden || reduced.matches) {
        finish()
        return
      }
      if (position >= 1) {
        exitStart = performance.now()
        const opacity = getComputedStyle(host).opacity
        host.dataset.phase = 'enter'
        host.animate([{ opacity }, { opacity: 1 }], { duration: 240 })
        tick(exitStart)
      }
    }
    const visibility = () => {
      if (document.hidden && done) {
        finish()
        return
      }
      if (document.hidden) {
        hiddenAt = performance.now()
        cancelAnimationFrame(frame)
      } else if (hiddenAt !== null) {
        start += performance.now() - hiddenAt
        hiddenAt = null
        if (position < 1) {
          frame = requestAnimationFrame(tick)
        }
      }
      host.toggleAttribute('data-hidden', document.hidden)
    }
    const inputArea = host.closest('[data-mm-landing], [data-mm-welcome]')
    let idleTimer: number | undefined
    const editing = () => {
      host.toggleAttribute('data-editing', true)
      window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => host.removeAttribute('data-editing'), 5000)
    }
    inputArea?.addEventListener('input', editing)
    host.dataset.phase = 'enter'
    document.addEventListener('visibilitychange', visibility)
    reduced.addEventListener('change', settle)
    if (!document.hidden) {
      frame = requestAnimationFrame(tick)
    } else {
      host.toggleAttribute('data-hidden', true)
    }
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', visibility)
      reduced.removeEventListener('change', settle)
      inputArea?.removeEventListener('input', editing)
      window.clearTimeout(idleTimer)
      host.removeAttribute('data-editing')
      if (placement === 'about' || placement === 'startup') {
        return
      }
      const rect = host.getBoundingClientRect()
      if (
        !rect.width ||
        document.hidden ||
        reduced.matches ||
        !position ||
        host.dataset.motion === 'still'
      ) {
        return
      }
      const opacity = getComputedStyle(host).opacity
      // React may reconnect the same node under StrictMode. Only animate a real removal.
      queueMicrotask(() => {
        if (host.isConnected || document.hidden || reduced.matches) {
          return
        }
        // Let the next view mount immediately while the outgoing mark retraces its path.
        const ghost = document.createElement('canvas')
        ghost.width = canvas.width
        ghost.height = canvas.height
        const context = ghost.getContext('2d')
        if (!context) {
          return
        }
        ghost.setAttribute('aria-hidden', 'true')
        Object.assign(ghost.style, {
          position: 'fixed',
          pointerEvents: 'none',
          left: `${rect.left - rect.width / 2}px`,
          top: `${rect.top - rect.height / 2}px`,
          width: `${rect.width * 2}px`,
          height: `${rect.height * 2}px`,
          zIndex: '50',
          opacity
        })
        document.body.append(ghost)
        const began = performance.now()
        const reverse = (now: number) => {
          const progress = position - Math.max(0, now - began) / 650
          if (progress <= 0 || document.hidden || reduced.matches) {
            ghost.remove()
            return
          }
          try {
            paint(context, variant, progress, style.color, accent)
            requestAnimationFrame(reverse)
          } catch {
            ghost.remove()
          }
        }
        reverse(began)
      })
    }
  }, [attempt, delay, placement, variant])
  useLayoutEffect(() => {
    if (onExit) {
      if (requestExit.current) {
        requestExit.current(onExit)
      } else {
        onExit()
      }
    }
  }, [attempt, delay, onExit, placement, variant])
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`mm-logo ${className}`}
      data-motion={motion}
      data-mm-destination={placement === 'home' || placement === 'chat' ? placement : undefined}
      style={{ width, animationDelay: variant ? undefined : `${delay}ms` }}
    >
      {variant && <canvas width="900" height="528" />}
    </span>
  )
}
