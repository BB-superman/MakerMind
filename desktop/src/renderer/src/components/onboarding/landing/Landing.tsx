import { productExamples, useProductDraft } from './use-product-draft'
import { updateMakerMindWorkbenchLayout } from '@/lib/makermind-workbench-layout'
import { startThread } from '@/components/sidebar/threads/start-thread'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { FolderOpen, Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { LANDING_ACTION_BUTTON_CLASS, LandingBrand } from './landing-layout'
import { MakerMindCreateEdaProjectDialog } from './MakerMindCreateEdaProjectDialog'
import { MakerMindProjectPickerDialog } from './MakerMindProjectPickerDialog'

export default function Landing(): React.JSX.Element {
  const { text, setText, choose, transferred } = useProductDraft()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const t = useTranslate()
  const [createOpen, setCreateOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)

  return (
    <div className="absolute inset-0 @container grid grid-cols-1 grid-rows-[1fr_auto_1fr] justify-items-center scrollbar-sleek overflow-auto bg-background wrap-anywhere">
      <div className="row-start-2 w-full min-w-0 max-w-lg px-6 @max-xs:px-2">
        <div className="flex flex-col items-center gap-4 py-8 @max-xs:gap-3 @max-xs:py-4">
          <LandingBrand />
          <h1 className="text-xl font-semibold">今天，你想创造什么？</h1>
          <p className="text-sm text-muted-foreground">说说想实现的功能，AI 会推荐器件和参数。确认方案后再生成工程。</p>
          <form
            className="w-full space-y-2"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!text.trim() || busy) return
              setBusy(true)
              setError('')
              try {
                updateMakerMindWorkbenchLayout({ chatOpen:true })
                await startThread(null, () => false, text.trim())
                transferred(text)
              } catch (cause) {
                setError(String(cause))
              } finally {
                setBusy(false)
              }
            }}
          >
            <textarea
              className="w-full rounded-lg border bg-background p-3 text-sm"
              rows={3}
              aria-label="描述你的想法"
              placeholder="可以先讨论，确认需求后再生成工程"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-1">
              {Object.entries(productExamples).map(([label, value]) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => choose(value)}
                >
                  {label}
                </Button>
              ))}
              <Button type="submit" className="ml-auto" size="sm" disabled={busy || !text.trim()}>
                带入对话
              </Button>
            </div>
            {error && <p role="alert">{error}</p>}
          </form>
          <div className="flex max-w-full flex-wrap items-center justify-center gap-2.5 @max-xs:w-full @max-xs:flex-col">
            <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => setProjectsOpen(true)}>
              <FolderOpen className="size-3.5" />
              {t('makerMind.landing.openProject', '打开嘉立创工程')}
            </button>
            <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              {t('makerMind.landing.createProject', '新建嘉立创工程')}
            </button>
          </div>
        </div>
      </div>
      <MakerMindCreateEdaProjectDialog open={createOpen} onOpenChange={setCreateOpen} />
      <MakerMindProjectPickerDialog open={projectsOpen} onOpenChange={setProjectsOpen} />
    </div>
  )
}
