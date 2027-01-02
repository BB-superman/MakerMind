import { MakerMindLogo } from '@/components/brand/MakerMindLogo'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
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
  const [mode, setMode] = useState('online')
  const [layers, setLayers] = useState(2)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const creating = useRef(false)

  const create = async (): Promise<void> => {
    if (!name.trim() || creating.current) return
    creating.current = true
    setBusy(true)
    setError('')
    try {
      if (!window.makerMind) throw Error('MakerMind 本地服务不可用，请重启应用')
      const result = await window.makerMind('create-project', { name: name.trim(), mode, layers })
      if (result.warning) toast.warning(result.warning)
      onOpenChange(false)
      setName('')
      setMode('online')
      try {
        await bindMakerMindProject(result)
      } catch (cause) {
        toast.error('工程已创建，请从工程列表重开对话。' + String(cause))
      }
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    } finally {
      creating.current = false
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size="form">
        <DialogHeader>
        <DialogTitle>新建嘉立创工程</DialogTitle>
          <DialogDescription size="compact">
            默认在已登录的嘉立创工作区创建全在线工程。
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <label htmlFor="eda-mode">工程模式</label>
          <select id="eda-mode" className="rounded border bg-background p-2 text-sm"
            disabled={busy} value={mode} onChange={event => setMode(event.target.value)}>
            <option value="online">全在线 · 嘉立创云端工程</option>
            <option value="local">半离线 · 本地许愿草稿</option>
          </select>
          <fieldset disabled={busy}>
            <legend className="mb-1.5 text-[13px] font-medium">PCB 铜层数</legend>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
              {[2, 4, 6, 8].map(count => (
                <button key={count} type="button" aria-pressed={layers === count}
                  className="rounded-md py-1.5 text-sm text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
                  onClick={() => setLayers(count)}>
                  {count} 层
                </button>
              ))}
            </div>
          </fieldset>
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
            {mode === 'online'
              ? '确认后将在当前嘉立创账号中创建云端工程。自动许愿生成目前仅支持本地草稿。'
              : '本地 .eprj3 草稿需要半离线模式。许愿生成不会上传该工程。'}
          </DialogWarning>
          {busy && <MakerMindLogo variant="layers" width={56} delay={200} className="mx-auto" />}
          {error ? <DialogError>{error}</DialogError> : null}
        </div>
        <DialogFooter>
          <DialogCancel disabled={busy}>取消</DialogCancel>
          <Button type="button" size="sm" disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy ? '正在创建工程…' : mode === 'online' ? '创建全在线工程' : '创建本地草稿'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
