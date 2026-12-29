// @vitest-environment happy-dom
import { it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useNavigation, navigate, togglePage, pages } from './mm-navigation'
it('isolates engineering panels and preserves hidden destinations in the menu', () => {
  const { result } = renderHook(useNavigation)
  act(() => navigate('mmTasks'))
  expect(result.current.page).toBe('mmTasks')
  act(() => togglePage('mmChats'))
  expect(result.current.hidden).toEqual([])
  act(() => togglePage('mmTasks'))
  expect(result.current.hidden).toEqual(['mmTasks'])
  expect(pages.find((x) => x.id === 'mmTasks')).toBeDefined()
  expect(JSON.parse(localStorage.getItem('makermind.rail.v1')!)).toEqual(['mmTasks'])
  act(() => navigate(undefined, 'scan'))
  expect(result.current.page).toBeUndefined()
  expect(result.current.action).toBe('scan')
  act(() => {
    navigate()
    togglePage('mmTasks')
  })
  expect(result.current.action).toBeUndefined()
})
