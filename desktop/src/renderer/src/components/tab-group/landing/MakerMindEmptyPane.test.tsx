// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MakerMindEmptyPane } from './MakerMindEmptyPane'

afterEach(cleanup)

it('fills and centers the empty split pane while allowing the extra pane to be closed', () => {
  const onClose = vi.fn()
  const { container } = render(<MakerMindEmptyPane canClose onClose={onClose} />)
  const pane = container.querySelector('[data-maker-mind-empty-pane]')
  expect(pane?.className).toContain('absolute inset-0')
  expect(pane?.className).toContain('items-center justify-center')
  fireEvent.click(screen.getByRole('button', { name: '关闭拆分窗格' }))
  expect(onClose).toHaveBeenCalledOnce()
})

it('does not offer a close action for the workspace primary chat pane', () => {
  render(<MakerMindEmptyPane canClose={false} onClose={() => undefined} />)
  expect(screen.queryByRole('button', { name: '关闭拆分窗格' })).toBeNull()
  expect(screen.getByText('还没有对话')).toBeTruthy()
})
