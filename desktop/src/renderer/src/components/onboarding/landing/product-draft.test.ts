// @vitest-environment happy-dom
import { renderHook, act, cleanup } from '@testing-library/react'
import { expect, it, afterEach } from 'vitest'
import { productExamples, useProductDraft } from './use-product-draft'
import { confirmDraftTransfer } from './confirm-draft-transfer'

afterEach(() => {
  cleanup()
  sessionStorage.removeItem('makermind.landing.unsent.v1')
})

it('preserves custom constraints when trying examples or reopening home', () => {
  const { result, unmount } = renderHook(useProductDraft)
  act(() => result.current.setText('电池供电'))
  act(() => result.current.choose(productExamples.温湿度计))
  act(() => result.current.choose(productExamples.温湿度计))
  unmount()
  const restored = renderHook(useProductDraft).result
  expect(restored.current.text).toBe('电池供电\n' + productExamples.温湿度计)
  act(() => restored.current.transferred('电池供电'))
  expect(restored.current.text).toContain('温湿度计')
  act(() => restored.current.transferred(restored.current.text))
  expect(renderHook(useProductDraft).result.current.text).toBe('')
})

it('switches unedited examples without combining products', () => {
  const { result } = renderHook(useProductDraft)
  act(() => result.current.choose(productExamples.分压器))
  act(() => result.current.choose(productExamples['RC 滤波器']))
  expect(result.current.text).toBe(productExamples['RC 滤波器'])
})

it('distinguishes chat ownership from unconfirmed delivery', async () => {
  const state = { kind: 'structured' as const, sessionId: 'chat' }
  const failure = { delivered: false, failureNotified: false }
  await expect(confirmDraftTransfer({kind:'cancelled', sessionId:null})).rejects.toThrow('已保留')
  await expect(confirmDraftTransfer({...state, promptDeliveryResult:Promise.resolve(failure)})).rejects.toThrow('重复发送')
  await confirmDraftTransfer({...state, promptDeliveryResult:Promise.resolve({...failure, inComposer:true})})
  await confirmDraftTransfer({...state, promptDeliveryResult:Promise.resolve({...failure, delivered:true})})
})
