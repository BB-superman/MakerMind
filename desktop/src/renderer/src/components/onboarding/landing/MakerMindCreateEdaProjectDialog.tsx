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
import { bindMakerMindProject } from '@/lib/makermind-open-project'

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
      const result = await window.makerMind('create-project', { name: name.trim() })
      await bindMakerMindProject(result)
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
        <DialogTitle>新建嘉立创工程</DialogTitle>
          <DialogDescription size="compact">
            先创建一个本地空白工程。进入工程后，在 AI 对话里描述你想要的电路，MakerMind
            会调用官方 Skill 生成原理图和 PCB。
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
            许愿生成仅写入这个新建的本地 .eprj3 草稿，不会覆盖已有工程。生成结果会经过本地结构和电气检查，但投产前仍须在嘉立创 EDA 中复核。
          </DialogWarning>
          {error ? <DialogError>{error}</DialogError> : null}
        </div>
        <DialogFooter>
          <DialogCancel disabled={busy}>取消</DialogCancel>
          <Button type="button" size="sm" disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy ? '正在创建草稿…' : '创建工程'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
