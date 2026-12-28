import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME } from './sidebar-nav-controls'
import { openMakerMindProject } from '@/lib/makermind-open-project'

export function MakerMindEdaSidebarEntry(): React.JSX.Element {
  const t = useTranslate()
  const [opening, setOpening] = useState(false)

  const openProject = async (): Promise<void> => {
    if (!window.makerMind || opening) {
      return
    }
    setOpening(true)
    try {
      const status = await openMakerMindProject()
      if (status?.project) {
        toast.success(`已打开嘉立创工程：${status.project}`)
      }
    } catch (error) {
      toast.error(String(error).replace(/^.*Error: /, ''))
    } finally {
      setOpening(false)
    }
  }

  return (
    <button
      type="button"
      onClick={() => void openProject()}
      disabled={opening}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight text-worktree-sidebar-foreground/75 transition-colors hover:bg-worktree-sidebar-foreground/8 disabled:opacity-60'
      )}
      aria-label={t('makermind.sidebar.openEdaProject', 'Open EasyEDA project')}
    >
      <FolderOpen
        className={cn('size-4 shrink-0', !opening && SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME)}
        strokeWidth={1.75}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">
        {opening
          ? t('makermind.sidebar.openingEdaProject', 'Opening EasyEDA project…')
          : t('makermind.sidebar.openEdaProject', '打开嘉立创工程')}
      </span>
    </button>
  )
}
