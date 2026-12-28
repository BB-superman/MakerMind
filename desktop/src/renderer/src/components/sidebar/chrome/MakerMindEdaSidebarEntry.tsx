import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { MakerMindProjectPickerDialog } from '@/components/onboarding/landing/MakerMindProjectPickerDialog'
import { SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME } from './sidebar-nav-controls'

export function MakerMindEdaSidebarEntry(): React.JSX.Element {
  const t = useTranslate()
  const [pickerOpen, setPickerOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setPickerOpen(true)}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight text-worktree-sidebar-foreground/75 transition-colors hover:bg-worktree-sidebar-foreground/8'
        )}
        aria-label={t('makermind.sidebar.openEdaProject', 'Open EasyEDA project')}
      >
        <FolderOpen
          className={cn('size-4 shrink-0', SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME)}
          strokeWidth={1.75}
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate">
          {t('makermind.sidebar.openEdaProject', '打开嘉立创工程')}
        </span>
      </button>
      <MakerMindProjectPickerDialog open={pickerOpen} onOpenChange={setPickerOpen} />
    </>
  )
}
