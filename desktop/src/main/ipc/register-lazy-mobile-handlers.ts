import type { OrcaRuntimeRpcServer } from '../runtime/rpc/server/runtime-rpc'
import { registerLazyIpcHandleGroup } from './lazy-ipc-handle-group'

const LAZY_MOBILE_CHANNELS = [
  'mobile:listNetworkInterfaces',
  'mobile:getRuntimePairingUrl',
  'mobile:listRuntimeAccessGrants',
  'mobile:revokeRuntimeAccess',
] as const

export function registerLazyMobileHandlers(
  rpcServer: OrcaRuntimeRpcServer
): void {
  registerLazyIpcHandleGroup(LAZY_MOBILE_CHANNELS, async (ipc) => {
    const { registerMobileHandlers } = await import('./mobile')
    registerMobileHandlers(rpcServer, {}, ipc)
  })
}
