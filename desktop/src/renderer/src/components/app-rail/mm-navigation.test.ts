// @vitest-environment happy-dom
import { it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useNavigation, navigate, togglePage, pages } from './mm-navigation'
it('isolates engineering panels and preserves hidden destinations in the menu', () => {
  const { result } = renderHook(useNavigation)
  act(() => navigate('mmChanges'))
  expect(result.current.page).toBe('mmChanges')
  expect(result.current.hidden).toEqual([])
  act(() => togglePage('mmChanges'))
  expect(result.current.hidden).toEqual(['mmChanges'])
  expect(pages.find((x) => x.id === 'mmChanges')).toBeDefined()
  expect(JSON.parse(localStorage.getItem('makermind.rail.v1')!)).toEqual(['mmChanges'])
  act(() => navigate(undefined, 'scan'))
  expect(result.current.page).toBeUndefined()
  expect(result.current.action).toBe('scan')
  act(() => {
    navigate()
    togglePage('mmChanges')
  })
  expect(result.current.action).toBeUndefined()
})
