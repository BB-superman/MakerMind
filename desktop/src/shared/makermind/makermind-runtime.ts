/** Shared brand-facing runtime detection for the main and renderer processes. */

export const MAKERMIND_DISPLAY_NAME = 'MakerMind'

type MakerMindWindow = Window & { makerMind?: unknown }

/**
 * The preload bridge identifies the renderer. The runtime server sets its home
 * variable in the Electron main process before it creates any chat sessions.
 */
export function isMakerMindRuntime(): boolean {
  if (
    typeof window !== 'undefined' &&
    typeof (window as MakerMindWindow).makerMind === 'function'
  ) {
    return true
  }
  return typeof process !== 'undefined' && Boolean(process.env?.MAKERMIND_PI_HOME)
}

/** Pi is the internal conversation runtime; MakerMind is the user-facing product name. */
export function isMakerMindPiAgent(agent: string | null | undefined): boolean {
  return agent === 'pi' && isMakerMindRuntime()
}

/** Replace the runtime name inside user-facing sentences, keeping internal identifiers intact. */
export function makerMindAgentName(name: string): string {
  return name === 'Pi' && isMakerMindRuntime() ? MAKERMIND_DISPLAY_NAME : name
}
