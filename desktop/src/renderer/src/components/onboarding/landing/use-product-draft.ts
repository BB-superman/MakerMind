import { useState } from 'react'

export const productExamples = {
  温湿度计: '做一个桌面温湿度计，让我一眼看到室内温度和湿度',
  分压器: '设计一个无主控分压器，把 5V 信号降到 2.5V 供采样',
  'RC 滤波器': '设计一个 RC 低通滤波器，滤除传感器信号中的高频噪声'
}

const key = 'makermind.landing.unsent.v1'

export function useProductDraft() {
  const [text, update] = useState(() => sessionStorage.getItem(key) ?? '')
  function setText(value: string) {
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
    update(value)
  }
  function choose(example: string) {
    const previous = text.trim()
    if (!previous || Object.values(productExamples).includes(previous)) setText(example)
    else if (!previous.split('\n').includes(example)) setText(text.trimEnd() + '\n' + example)
  }
  function transferred(value: string) {
    // Opening native chat can unmount the landing page before the handoff settles.
    if (sessionStorage.getItem(key) === value) setText('')
  }
  return { text, setText, choose, transferred }
}
