import { useState } from 'react'
import { Button } from '../../ui/button'
import { SettingsGroup } from '../section-layout/SettingsGroup'

type ModelEntry = { id: string; name: string; model: string; enabled: boolean }

export function MakerMindModelPool({
  models,
  enabled
}: {
  models: readonly ModelEntry[]
  enabled: boolean
}): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const activeModels = models.filter((model) => model.enabled)

  const update = async (op: string, args: unknown): Promise<void> => {
    if (!window.makerMind) {
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await window.makerMind(op, args)
      setMessage('已保存；列表状态会自动刷新。')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const move = (index: number, offset: -1 | 1): void => {
    const target = index + offset
    if (target < 0 || target >= models.length) {
      return
    }
    const ids = models.map((model) => model.id)
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    void update('reorder', { ids })
  }

  return (
    <SettingsGroup title="模型连接顺序">
      <div className="grid gap-3 p-3 text-sm">
        <p className="text-muted-foreground">
          已保存的兼容供应商和自定义端点组成候选池。每个端点的模型 ID 就是它的模型映射。请求遇到
          429、额度限制或 5xx 时，MakerMind 会按下方顺序尝试下一个端点。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={enabled ? 'default' : 'outline'}
            disabled={busy || activeModels.length === 0}
            onClick={() => void update('set-pool', { enabled: !enabled })}
          >
            {enabled ? '关闭自动故障切换' : '开启自动故障切换'}
          </Button>
          <span className="text-muted-foreground">
            {models.length === 0
              ? '请先添加至少一个模型端点'
              : enabled
                ? '已启用；每个新请求仍从首选端点开始'
                : '已关闭；请求只使用首选端点'}
          </span>
        </div>
        <div className="grid gap-2">
          {models.map((model, index) => {
            const activeIndex = activeModels.findIndex((entry) => entry.id === model.id)
            return (
              <div
                key={model.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2"
              >
                <span className="min-w-0 flex-1">
                  {activeIndex !== -1 ? `${activeIndex + 1}. ` : '— '}
                  {model.name} / {model.model}
                  {activeIndex === 0 ? ' · 首选' : ''}
                  {!model.enabled ? ' · 已停用' : ''}
                </span>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant={model.enabled ? 'outline' : 'default'}
                    disabled={busy}
                    onClick={() =>
                      void update('set-model-enabled', { id: model.id, enabled: !model.enabled })
                    }
                  >
                    {model.enabled ? '停用' : '启用'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || index === 0}
                    onClick={() => move(index, -1)}
                  >
                    上移
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || index === models.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    下移
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
        {message && <span role="status">{message}</span>}
      </div>
    </SettingsGroup>
  )
}
