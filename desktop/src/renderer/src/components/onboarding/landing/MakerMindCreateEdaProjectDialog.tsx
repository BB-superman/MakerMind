import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError, DialogWarning } from '@/components/ui/dialog-parts'

export function MakerMindCreateEdaProjectDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const create = async (): Promise<void> => {
    if (!name.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      if (!window.makerMind) throw Error('MakerMind 本地服务不可用，请重启应用')
      await window.makerMind('create-project', { name: name.trim() })
      onOpenChange(false)
      setName('')
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size="form">
        <DialogHeader>
          <DialogTitle>新建嘉立创 EDA 工程</DialogTitle>
          <DialogDescription size="compact">
            使用当前嘉立创 EDA 客户端创建工程。创建能力取决于本机客户端提供的官方接口。
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <label htmlFor="makermind-eda-project-name" className="text-[13px] font-medium">
            工程名称
          </label>
          <Input
            id="makermind-eda-project-name"
            autoFocus
            maxLength={100}
            value={name}
            disabled={busy}
            placeholder="例如：桌面传感器控制板"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void create()
            }}
          />
          <DialogWarning>
            官方工程创建接口仍为 Beta，执行结果以嘉立创 EDA 客户端实际返回为准。若创建失败，请在客户端中创建工程后返回 MakerMind 打开。
          </DialogWarning>
          {error ? <DialogError>{error}</DialogError> : null}
        </div>
        <DialogFooter>
          <DialogCancel disabled={busy}>取消</DialogCancel>
          <Button type="button" size="sm" disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy ? '正在创建…' : '创建工程'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
