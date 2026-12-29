// @vitest-environment happy-dom

import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAppStore } from '@/store'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import type * as AppRailMoreMenu from './AppRailMoreMenu'

const rail = vi.hoisted(() => ({ capacity: Number.POSITIVE_INFINITY }))
const originalMakerMind = window.makerMind

// happy-dom lays nothing out, so the measured slot count is driven directly.
vi.mock('./AppRailMoreMenu', async (importActual) => ({
  ...(await importActual<typeof AppRailMoreMenu>()),
  useAppRailSlotCapacity: () => rail.capacity
}))

import { AppRail } from './AppRail'

beforeEach(() => {
  window.makerMind = async () => undefined
  // Focus recovery runs in a requestAnimationFrame; fake timers drive it without waiting on the clock.
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame']
  })
  rail.capacity = Number.POSITIVE_INFINITY
  useAppStore.setState({
    settings: { ...getDefaultSettings('/home/test'), experimentalAppRail: true },
    activeView: 'terminal',
    sidebarBody: 'workspaces',
    sidebarOpen: true
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  useAppStore.setState(useAppStore.getInitialState(), true)
  window.makerMind = originalMakerMind
})

function renderRail(): void {
  render(
    <TooltipProvider>
      <AppRail listVisible />
    </TooltipProvider>
  )
}

const item = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-app-rail-item="${id}"]`)
const railItemCount = (): number => document.querySelectorAll('[data-app-rail-item]').length

async function settle(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(50)
  })
}

it('hides the workspace-only Reveal current and board controls in MakerMind', () => {
  renderRail()
  expect(item('revealCurrent')).toBeNull()
  expect(item('workspaceBoard')).toBeNull()
  expect(item('account')).not.toBeNull()
  act(() => useAppStore.setState({ activeView: 'tasks' }))
  expect(item('revealCurrent')).toBeNull()
  expect(item('workspaceBoard')).toBeNull()
})

it('keeps the settings menu reachable from the MakerMind rail', () => {
  renderRail()
  act(() => item('account')?.focus())
  expect(document.activeElement).toBe(item('account'))
})

it('keeps only MakerMind rail actions visible regardless of workspace focus', async () => {
  // Measure how many slots the rail needs off Workspaces, then give it exactly that many.
  act(() => useAppStore.setState({ activeView: 'tasks' }))
  renderRail()
  expect(item('more')).not.toBeNull()
  rail.capacity = railItemCount()
  act(() => useAppStore.setState({ activeView: 'terminal' }))
  expect(item('customize')).toBeNull()
  expect(item('more')).not.toBeNull()
  act(() => item('more')?.focus())

  act(() => useAppStore.setState({ activeView: 'tasks' }))
  await settle()
  expect(document.activeElement).toBe(item('more'))
})

it('does not keep a focus sample from a list-state change that moved nothing on the rail', async () => {
  // List hidden: Reveal current never shows, so leaving Workspaces changes the list state but no rail item.
  const { rerender } = render(
    <TooltipProvider>
      <AppRail listVisible={false} />
    </TooltipProvider>
  )
  const itemsBefore = railItemCount()
  act(() => item('mmTasks')?.focus())
  act(() => useAppStore.setState({ activeView: 'tasks' }))
  await settle()
  expect(railItemCount()).toBe(itemsBefore)

  // Focus leaves the rail (e.g. a click into the page) ...
  act(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) {
      active.blur()
    }
  })
  expect(document.activeElement).toBe(document.body)
  // ... and a later, unrelated fold must not pull it back onto the rail with that old sample.
  rail.capacity = 3
  rerender(
    <TooltipProvider>
      <AppRail listVisible={false} />
    </TooltipProvider>
  )
  await settle()
  expect(item('more')).not.toBeNull()
  expect(document.activeElement).toBe(document.body)
})

it('keeps focus on the rail when closing the workspace list', async () => {
  // Measure the slots the rail needs with the list closed (no Reveal current), then give it exactly that many.
  const railWithList = (listVisible: boolean): React.JSX.Element => (
    <TooltipProvider>
      <AppRail listVisible={listVisible} />
    </TooltipProvider>
  )
  const { rerender } = render(railWithList(false))
  expect(item('more')).not.toBeNull()
  rail.capacity = railItemCount()
  rerender(railWithList(true))
  expect(item('customize')).toBeNull()
  expect(item('more')).not.toBeNull()
  act(() => item('more')?.focus())

  // Mod+B: the store closes the list, then the shell re-renders the rail with the list hidden.
  act(() => useAppStore.setState({ sidebarOpen: false }))
  rerender(railWithList(false))
  await settle()
  expect(document.activeElement).toBe(item('more'))
})

it('does not keep a focus sample from a list toggle off Workspaces', async () => {
  // On Settings the list column is hidden, so Mod+B flips the saved list state but moves nothing on the rail.
  act(() => useAppStore.setState({ activeView: 'settings' }))
  const railOnSettings = (): React.JSX.Element => (
    <TooltipProvider>
      <AppRail listVisible={false} />
    </TooltipProvider>
  )
  const { rerender } = render(railOnSettings())
  const itemsBefore = railItemCount()
  act(() => item('mmTasks')?.focus())
  act(() => useAppStore.setState({ sidebarOpen: false }))
  await settle()
  expect(railItemCount()).toBe(itemsBefore)

  // Focus leaves the rail, and a later, unrelated fold must not pull it back with a sample from the toggle.
  act(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) {
      active.blur()
    }
  })
  rail.capacity = 3
  rerender(railOnSettings())
  await settle()
  expect(item('more')).not.toBeNull()
  expect(document.activeElement).toBe(document.body)
})

it('shows hardware tools and folds them on short windows without exposing generic tasks', () => {
  const { rerender } = render(
    <TooltipProvider>
      <AppRail listVisible />
    </TooltipProvider>
  )
  for (const id of ['mmChats', 'mmChanges', 'mmTasks', 'mmReview', 'mmModules'])
    expect(item(id)).not.toBeNull()
  expect(item('tasks')).toBeNull()
  rail.capacity = 5
  rerender(
    <TooltipProvider>
      <AppRail listVisible />
    </TooltipProvider>
  )
  expect(item('mmChats')).not.toBeNull()
  expect(item('mmChanges')).toBeNull()
  expect(item('more')).not.toBeNull()
})
