import type { AgentType } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { isMakerMindPiAgent } from '../../../../../shared/makermind/makermind-runtime'

export function structuredAgentLabel(agent: AgentType): string {
  if (isMakerMindPiAgent(agent)) {
    return 'MakerMind'
  }
  return getAgentCatalog().find((entry) => entry.id === agent)?.label ?? agent
}
