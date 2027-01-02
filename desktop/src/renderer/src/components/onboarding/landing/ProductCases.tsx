import { useState } from 'react'
import { BookOpen } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { bindMakerMindProject } from '@/lib/makermind-open-project'
import { LANDING_ACTION_BUTTON_CLASS } from './landing-layout'

type Example = {
  name: string
  layers: number
  files: string[]
  preview: string
  idea: string
}

export function ProductCases() {
  const [open, setOpen] = useState(false)
  const [id, setId] = useState('dew')
  const [example, setExample] = useState<Example>()
  const [busy, setBusy] = useState(false)

  async function show(next: string) {
    setBusy(true)
    try {
      if (!window.makerMind) throw Error('本地服务未连接')
      const data = await window.makerMind('browse-case', { id: next })
      setId(next)
      setExample(data)
      setOpen(true)
    } catch (error) {
      toast.error(String(error))
    } finally {
      setBusy(false)
    }
  }

  async function create(action: 'copy' | 'guide') {
    if (!example || busy || !window.makerMind) return
    setBusy(true)
    try {
      const name = example.name + (action === 'copy' ? ' · 副本' : ' · 跟做')
      const project = await window.makerMind('create-project', { name, mode: 'local', example: id, action })
      setOpen(false)
      if (project.warning) toast.warning(project.warning)
      await bindMakerMindProject(project)
      if (action === 'guide') toast.info('在主对话发送你的产品想法，开始第一步。文档中可查看复刻指南。')
    } catch (error) {
      toast.error(String(error))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button disabled={busy} className={LANDING_ACTION_BUTTON_CLASS} onClick={() => show(id)}>
      <BookOpen className="size-3.5" />官方案例
    </button>
    <Dialog open={open} onOpenChange={next => !busy && setOpen(next)}>
      <DialogContent className="max-h-[88vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>官方案例</DialogTitle>
          <DialogDescription>浏览工程目录，或创建自己的可编辑工程。</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {['dew', 'deck'].map(key => <Button key={key} disabled={busy}
            variant={id === key ? 'default' : 'outline'} onClick={() => show(key)}>
            {key === 'dew' ? '晨露 Air · 双层' : 'MakerDeck Mini · 四层'}
          </Button>)}
        </div>
        {example && <>
          <img src={example.preview} alt={example.name} className="max-h-52 w-full rounded-lg object-contain bg-muted" />
          <p className="text-sm">{example.idea}</p>
          <div className="max-h-40 overflow-auto text-sm">
            {['设计','机械','固件','文档'].map(section => {
              const paths = example.files.filter(file => file.startsWith(section))
              return <details key={section} className="border-b py-1.5">
                <summary className="cursor-pointer">{section} · {paths.length}</summary>
                {paths.map(path => <div key={path} className="break-all pl-4 text-xs text-muted-foreground">{path.slice(3)}</div>)}
              </details>
            })}
          </div>
          <div className="flex justify-end gap-2">
            <Button disabled={busy} variant="outline" onClick={() => create('guide')}>从空白跟做</Button>
            <Button disabled={busy} onClick={() => create('copy')}>{busy ? '正在准备…' : '另存为我的工程'}</Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </>
}
