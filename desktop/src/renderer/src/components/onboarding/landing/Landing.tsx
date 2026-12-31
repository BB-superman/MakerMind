import { QuickAgentPicker } from '@/components/agent/QuickAgentPicker'
import { productExamples, useProductDraft } from './use-product-draft'
import { updateMakerMindWorkbenchLayout } from '@/lib/makermind-workbench-layout'
import { startThread } from '@/components/sidebar/threads/start-thread'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { ArrowUp, FolderOpen, Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { LANDING_ACTION_BUTTON_CLASS, LandingBrand } from './landing-layout'
import { MakerMindCreateEdaProjectDialog } from './MakerMindCreateEdaProjectDialog'
import { MakerMindProjectPickerDialog } from './MakerMindProjectPickerDialog'

export function ProjectActions() {
  const t = useTranslate()
  const [createOpen, setCreateOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  return (
    <>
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

      <MakerMindCreateEdaProjectDialog open={createOpen} onOpenChange={setCreateOpen} />
      <MakerMindProjectPickerDialog open={projectsOpen} onOpenChange={setProjectsOpen} />
    </>
  )
}

export function HomeExamples({ choose }: { choose: (value: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {Object.entries(productExamples).map(([label, value]) => (
        <Button
          key={label}
          type="button"
          size="sm"
          variant="outline"
          className="rounded-full text-muted-foreground"
          onClick={() => choose(value)}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}

export function HomeHeading({ chat = false, busy = false }: { chat?: boolean; busy?: boolean } = {}) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <LandingBrand chat={chat} busy={busy} />
      <p className="text-xl font-semibold">今天，你想创造什么？</p>
      <p className="text-sm text-muted-foreground">说说想实现的功能，AI 会推荐器件和参数。确认方案后再生成工程。</p>
    </div>
  )
}

export default function Landing(): React.JSX.Element {
  const { text, setText, choose, transferred } = useProductDraft()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div data-mm-landing="" className="absolute inset-0 @container flex flex-col overflow-auto bg-background px-4 py-12">
      <div className="mx-auto my-auto flex w-full max-w-2xl flex-col items-center gap-5">
        <HomeHeading busy={busy} />
        <form
          className="w-full rounded-2xl border border-border bg-card p-3 focus-within:ring-1 focus-within:ring-ring"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!text.trim() || busy) return
            setBusy(true)
            setError('')
            try {
              updateMakerMindWorkbenchLayout({ chatOpen: true })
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
            className="block w-full resize-none bg-transparent p-1 text-sm outline-none placeholder:text-muted-foreground"
            rows={3}
            disabled={busy}
            aria-label="描述你的想法"
            placeholder="描述你的想法，或提出一个硬件问题…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229
              ) {
                e.preventDefault()
                if (!e.repeat) e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <QuickAgentPicker disabled={busy} />
            <span className="hidden flex-1 text-xs text-muted-foreground @md:block">
              Enter 发送 · Shift + Enter 换行
            </span>
            <Button
              type="submit"
              size="icon"
              className="rounded-full"
              disabled={busy || !text.trim()}
              aria-label="发送"
            >
              <ArrowUp className="size-4" />
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
        <HomeExamples choose={choose} />
        <ProjectActions />
      </div>
    </div>
  )
}
