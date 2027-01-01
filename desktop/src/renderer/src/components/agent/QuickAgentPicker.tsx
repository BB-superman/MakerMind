import { useAppStore } from '@/store'
import { readNativeDetectedAgents } from '@/store/slices/agent-inventory/local-detected-agent-store-state'
import { TUI_AGENT_CONFIG } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { agentSessionSetupFor } from '../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import { useEffect, useState } from 'react'
import { Check, ChevronDown, RefreshCw } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useChatAgentDetection } from '@/components/onboarding/use-onboarding-agent-surface'
import { appStoreActions } from '@/store/actions'
import {
  quickAgents,
  quickAgentNames,
  setQuickAgent,
  useQuickAgent,
  type QuickAgent
} from '@/lib/makermind-quick-agent'
import { startThread } from '@/components/sidebar/threads/start-thread'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'

export function QuickAgentPicker({
  current,
  worktreeId,
  onSwitch,
  disabled
}: {
  current?: string
  worktreeId?: string
  onSwitch?: (agent: QuickAgent) => Promise<boolean>
  disabled?: boolean
}) {
  const selected = useQuickAgent()
  const shown = quickAgents.find((id) => id === current) ?? selected
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function choose(id: QuickAgent, terminal = false) {
    setPending(true)
    setError('')
    try {
      if (onSwitch) {
        if (terminal || !(await onSwitch(id))) throw Error('无法切换，请检查智能体连接')
      } else if (terminal || (current && id !== current)) {
        await startThread(
          worktreeId ? { id: worktreeId, hostId: LOCAL_EXECUTION_HOST_ID } : null,
          () => false,
          undefined,
          id,
          terminal ? 'terminal' : 'chat'
        )
      }
      if (!terminal && !onSwitch) setQuickAgent(id)
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '接入失败，请检查本机配置')
    } finally {
      setPending(false)
    }
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setError('')
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled || pending}
          aria-label={'快速接入智能体 · ' + quickAgentNames[shown]}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium hover:bg-muted"
        >
          <AgentIcon agent={shown} size={15} />
          {quickAgentNames[shown]}
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[90vw] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-2"
      >
        {open && (
          <AgentChoices
            close={() => setOpen(false)}
            chatOnly={Boolean(onSwitch)}
            selected={selected}
            current={current}
            pending={pending}
            choose={choose}
          />
        )}
        {error && (
          <p role="alert" className="p-2 text-xs text-destructive">
            {error}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}

function AgentChoices({
  chatOnly,
  close,
  selected,
  current,
  pending,
  choose
}: {
  chatOnly: boolean
  close: () => void
  selected: QuickAgent
  current?: string
  pending: boolean
  choose: (id: QuickAgent, terminal?: boolean) => Promise<void>
}) {
  const { chatDetected, chatAgents } = useChatAgentDetection()
  const disabled = useAppStore((state) => state.settings?.disabledTuiAgents)
  const native = useAppStore(readNativeDetectedAgents)
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const agents = quickAgents.filter((id) =>
    [id, quickAgentNames[id], id === 'pi' ? '内置' : ''].some((name) =>
      name.toLowerCase().includes(term)
    )
  )
  const available = (id: QuickAgent) =>
    id === 'pi' || native?.includes(id) || chatDetected?.includes(id)
  agents.sort((a, b) => Number(!!available(b)) - Number(!!available(a)))
  const [checking, setChecking] = useState(true)
  const [failed, setFailed] = useState(false)
  const [guide, setGuide] = useState<Exclude<QuickAgent, 'pi'> | null>(null)
  async function refresh() {
    setChecking(true)
    setFailed(false)
    try {
      await appStoreActions.refreshNativeDetectedAgents()
    } catch {
      setFailed(true)
    } finally {
      setChecking(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  return (
    <>
      <div className="flex items-center justify-between px-2 py-1 text-sm font-medium">
        快速接入智能体
        <button
          type="button"
          aria-label="重新检测本机智能体"
          disabled={checking}
          onClick={refresh}
          className="rounded p-1 hover:bg-muted"
        >
          <RefreshCw className={checking ? 'size-3.5 animate-spin' : 'size-3.5'} />
        </button>
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜索智能体"
        aria-label="搜索智能体"
        className="mb-1 w-full rounded-md border bg-transparent px-2 py-1.5 text-sm"
      />
      <div className="max-h-[min(40vh,320px)] overflow-y-auto">
        {agents.length === 0 && (
          <p className="p-3 text-xs text-muted-foreground">没有匹配的智能体</p>
        )}
        {agents.map((id) => {
          const chat = id === 'pi' || chatAgents.includes(id)
          if (chatOnly && !chat) return null
          const off = disabled?.includes(id)
          const cli = !off && id !== 'pi' && native?.includes(id)
          const ready = !off && available(id)
          const unsupported =
            TUI_AGENT_CONFIG[id].detectUnsupportedRuntimes?.includes('win32') && !chat
          const info = agentSessionSetupFor(id)
          return (
            <div key={id}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={pending || (!ready && checking)}
                  onClick={() => {
                    if (id !== 'pi' && !ready) setGuide(guide === id ? null : id)
                    else void choose(id, !chat)
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                >
                  <AgentIcon agent={id} size={16} />
                  <span className="truncate">{quickAgentNames[id]}</span>
                  {id === (current ?? selected) && <Check className="size-3.5 shrink-0" />}
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {off
                      ? '已停用'
                      : id === 'pi'
                        ? '内置'
                        : ready
                          ? chat
                            ? '对话'
                            : '打开终端'
                          : checking
                            ? '检测中…'
                            : unsupported
                              ? '平台限制'
                              : '接入方法'}
                  </span>
                </button>
                {!chatOnly && cli && chat && (
                  <button
                    type="button"
                    disabled={pending}
                    className="rounded px-2 py-1 text-xs hover:bg-muted"
                    onClick={() => void choose(id, true)}
                    aria-label={'在终端打开 ' + quickAgentNames[id]}
                  >
                    终端
                  </button>
                )}
              </div>
              {guide === id && !ready && (
                <div className="select-text rounded-md bg-muted p-2 text-xs leading-5">
                  {off ? (
                    '请在智能体设置中启用。'
                  ) : unsupported ? (
                    '此启动方式不支持本机 Windows 环境。'
                  ) : (
                    <>
                      {chat ? '可在新对话中完成安装或登录。' : '配置本机命令后重新检测。'}
                      <code className="block break-all">
                        {id === 'dsh' ? 'dsh' : TUI_AGENT_CONFIG[id].detectCmd}
                      </code>
                      {info && 'loginCommand' in info && (
                        <code className="block break-all">{info.loginCommand?.join(' ')}</code>
                      )}
                      {chat && (
                        <button
                          type="button"
                          disabled={pending}
                          className="mt-1 rounded border px-2 py-1"
                          onClick={() => void choose(id)}
                        >
                          使用 {quickAgentNames[id]} 对话
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {failed && (
        <p role="alert" className="p-2 text-xs text-destructive">
          检测失败，请重试。
        </p>
      )}
      <div className="mt-1 flex gap-3 border-t px-2 pt-2 text-xs">
        <button
          type="button"
          onClick={() => {
            close()
            appStoreActions.openSettingsTarget({ pane: 'agents', repoId: null })
            appStoreActions.openSettingsPage()
          }}
        >
          智能体设置
        </button>
        <button
          type="button"
          onClick={() => {
            close()
            appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
            appStoreActions.openSettingsPage()
          }}
        >
          模型账号
        </button>
      </div>
      <p className="px-2 pt-2 text-xs text-muted-foreground">
        {chatOnly ? '下一条消息使用所选智能体，沿用当前主对话。' : current ? '切换会新建对话，保留原会话。' : '选择对话助手，或单独打开终端。'}
      </p>
    </>
  )
}
