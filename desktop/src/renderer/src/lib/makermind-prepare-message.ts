export async function prepareMakerMindMessage(draftScopeKey: string, text: string) {
  if (!window.makerMind) throw new Error('MakerMind 本地服务不可用')
  const id = await window.makerMind('chat-prepare', { scope: draftScopeKey, text })
  if (typeof id !== 'string') throw new Error('请求标识无效')
  // The local gateway removes Unicode tags before forwarding native chat history.
  return String.fromCodePoint(0xe0001, ...Array.from(id, (c) => 0xe0000 + c.charCodeAt(0)), 0xe007f)
}
