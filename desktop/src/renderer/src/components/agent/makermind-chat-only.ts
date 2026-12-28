import type { AgentPickerEntry } from '../../../../shared/agent-launch/picker/agent-launch-picker'
import { isMakerMindChatOnly } from '../../lib/makermind-product-policy'

/** MakerMind presents chat-capable agents only and normalizes them to the chat launch surface. */
export function makerMindChatEntries(entries: readonly AgentPickerEntry[]): AgentPickerEntry[] {
  if (!isMakerMindChatOnly()) {
    return [...entries]
  }
  return entries.flatMap((entry) =>
    entry.surfaces.includes('chat')
      ? [{ ...entry, surfaces: ['chat'], defaultSurface: 'chat' }]
      : []
  )
}
