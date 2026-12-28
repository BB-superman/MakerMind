import { useState } from 'react'
import { FolderOpen, Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { DialogError } from '@/components/ui/dialog-parts'
import {
  LANDING_ACTION_BUTTON_CLASS,
  LandingBrand
} from './landing-layout'
import { MakerMindCreateEdaProjectDialog } from './MakerMindCreateEdaProjectDialog'
import { openMakerMindProject } from '@/lib/makermind-open-project'

export default function Landing(): React.JSX.Element {
  const t = useTranslate()
  const [createOpen, setCreateOpen] = useState(false)
  const [error, setError] = useState('')

  const openProject = async (): Promise<void> => {
    setError('')
    try {
      await openMakerMindProject()
    } catch (cause) {
      setError(String(cause).replace(/^.*Error: /, ''))
    }
  }

  return (
    <div className="absolute inset-0 @container grid grid-cols-1 grid-rows-[1fr_auto_1fr] justify-items-center scrollbar-sleek overflow-auto bg-background wrap-anywhere">
      <div className="row-start-2 w-full min-w-0 max-w-lg px-6 @max-xs:px-2">
        <div className="flex flex-col items-center gap-4 py-8 @max-xs:gap-3 @max-xs:py-4">
          <LandingBrand />
          <p className="text-sm text-muted-foreground text-center">
            {t('makerMind.landing.description', '打开嘉立创 EDA 工程后，可在这里围绕当前设计进行 AI 对话。')}
          </p>
          <div className="flex max-w-full flex-wrap items-center justify-center gap-2.5 @max-xs:w-full @max-xs:flex-col">
            <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => void openProject()}>
              <FolderOpen className="size-3.5" />
              {t('makerMind.landing.openProject', '打开嘉立创工程')}
            </button>
            <button className={LANDING_ACTION_BUTTON_CLASS} onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              {t('makerMind.landing.createProject', '新建嘉立创工程（实验功能）')}
            </button>
          </div>
          {error ? <DialogError className="max-w-lg text-center">{error}</DialogError> : null}
        </div>
      </div>
      <MakerMindCreateEdaProjectDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  )
}
