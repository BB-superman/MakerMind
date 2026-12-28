// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindDesignViewport, zoomViewportAt } from './MakerMindDesignViewport'

afterEach(cleanup)

it('zooms around the pointer so the point under the cursor stays fixed', () => {
  const next = zoomViewportAt(1, { x: 0, y: 0 }, 100, 50, 2)
  expect(next.zoom).toBe(2)
  expect(next.pan).toEqual({ x: -100, y: -50 })
  const screenPointAfter = {
    x: next.pan.x + 100 * next.zoom,
    y: next.pan.y + 50 * next.zoom
  }
  expect(screenPointAfter).toEqual({ x: 100, y: 50 })
})

it('supports wheel zoom, drag panning, zoom buttons, keyboard reset and document change reset', () => {
  const onRefresh = vi.fn()
  const { rerender } = render(
    <MakerMindDesignViewport
      src="data:image/png;base64,aGVsbG8="
      alt="P1 实时画面"
      documentId="page-1"
      onRefresh={onRefresh}
    />
  )
  const viewport = screen.getByRole('region', { name: '实时画面缩放与平移' })
  const image = screen.getByAltText('P1 实时画面') as HTMLImageElement
  expect(screen.getByLabelText('当前缩放 100%')).toBeTruthy()

  fireEvent.click(image)
  expect(onRefresh).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: '放大画面' }))
  expect(onRefresh).toHaveBeenCalledOnce()
  expect(screen.getByLabelText('当前缩放 125%')).toBeTruthy()
  expect(image.style.transform).toContain('scale(1.25)')

  fireEvent.pointerDown(viewport, { button: 0, pointerId: 1, clientX: 100, clientY: 100 })
  fireEvent.pointerMove(viewport, { pointerId: 1, clientX: 130, clientY: 140 })
  fireEvent.pointerUp(viewport, { pointerId: 1, clientX: 130, clientY: 140 })
  expect(image.style.transform).toContain('translate3d(30px, 40px, 0)')

  fireEvent.keyDown(viewport, { key: '0' })
  expect(screen.getByLabelText('当前缩放 100%')).toBeTruthy()
  expect(image.style.transform).toContain('translate3d(0px, 0px, 0)')

  fireEvent.wheel(viewport, { deltaY: -200, clientX: 50, clientY: 50 })
  expect(screen.queryByLabelText('当前缩放 100%')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '复位画面' }))
  expect(screen.getByLabelText('当前缩放 100%')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '放大画面' }))
  rerender(
    <MakerMindDesignViewport
      src="data:image/png;base64,aGVsbG8="
      alt="P2 实时画面"
      documentId="page-2"
    />
  )
  expect(screen.getByLabelText('当前缩放 100%')).toBeTruthy()
})
