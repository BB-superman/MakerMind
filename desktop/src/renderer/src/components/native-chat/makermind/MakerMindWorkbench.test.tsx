// @vitest-environment happy-dom

import { useEffect } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  resetMakerMindWorkbenchLayoutForTests,
  updateMakerMindWorkbenchLayout
} from '@/lib/makermind-workbench-layout'

// The split layout requires an open design and a chat tab in the active workspace.
vi.mock('@/store/use-app-store-keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/store/use-app-store-keys')>()),
  useAppStoreKey: (key: string, select?: (value: unknown) => unknown) => {
    if (key === 'activeWorktreeId') {
      return 'workspace'
    }
    if (key === 'unifiedTabsByWorktree') {
      return select?.({ workspace: [{ contentType: 'agent-session' }] })
    }
    return undefined
  }
}))

vi.mock('./MakerMindDesignWorkspace', () => ({
  MakerMindDesignWorkspace: (props: { onDesignChange: (open: boolean) => void; onCollapse: () => void }) => {
    const { onDesignChange } = props
    useEffect(() => {
      onDesignChange(true)
    }, [onDesignChange])
    return (
      <div data-testid="fake-design">
        <button type="button" onClick={props.onCollapse}>
          收起测试设计区
        </button>
      </div>
    )
  }
}))

import { MakerMindWorkbench } from './MakerMindWorkbench'

afterEach(() => {
  cleanup()
  resetMakerMindWorkbenchLayoutForTests()
  window.localStorage.clear()
})

it('independently hides and restores the design and native chat areas without unmounting state', async () => {
  updateMakerMindWorkbenchLayout({ chatOpen: true, designOpen: true })
  render(<MakerMindWorkbench chat={<div>native chat stays alive</div>} chatVisible />)
  expect(await screen.findByTestId('fake-design')).toBeTruthy()
  expect(screen.getByText('native chat stays alive')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: '收起 AI 对话' }))
  expect(
    screen.getByText('native chat stays alive').closest('[data-terminal-workbench-container]')
      ?.className
  ).toContain('hidden')
  expect(screen.getByTestId('fake-design')).toBeTruthy()
  expect(screen.getByTestId('fake-design').parentElement?.className).toContain('flex-1')

  fireEvent.click(screen.getByRole('button', { name: '展开 AI 对话' }))
  expect(
    screen.getByText('native chat stays alive').closest('[data-terminal-workbench-container]')
      ?.className
  ).toContain('flex')
  expect(screen.getByTestId('fake-design').parentElement?.className).toContain('shrink-0')
  fireEvent.click(screen.getByRole('button', { name: '收起测试设计区' }))
  expect(screen.getByTestId('fake-design').parentElement?.className).toContain('hidden')
  expect(screen.getByRole('button', { name: '展开设计工作区' })).toBeTruthy()
  await waitFor(() => expect(screen.getByRole('button', { name: '收起 AI 对话' })).toBeTruthy())
})
