import type { StructuredAgentLaunchSettlement } from '@/lib/agent-session/launch/continuation/structured-agent-launch-settlement'

export async function confirmDraftTransfer(result: StructuredAgentLaunchSettlement | undefined) {
  if (result?.kind !== 'structured') throw Error('未确认聊天已打开，想法已保留。请先检查会话。')
  const delivery = await result.promptDeliveryResult
  if (delivery?.delivered || delivery?.inComposer || delivery?.recipientOwned) return
  throw Error('未确认消息已送达，想法已保留。请先查看聊天记录，避免重复发送。')
}
