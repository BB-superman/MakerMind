/** Whether this renderer is running in the MakerMind desktop shell. */
export function isMakerMindDesktop(): boolean {
  return typeof window !== 'undefined' && typeof window.makerMind === 'function'
}

/** MakerMind's product surface is chat-only even though shared session infrastructure still uses PTYs. */
export function isMakerMindChatOnly(): boolean {
  return isMakerMindDesktop()
}
