import React from 'react'
import { Keyboard, RotateCw } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import type { HelpMenuDividers, SetupMilestones } from './help-menu-controller'

export function MilestonesMenuItemContent({
  milestones,
  progress = 'ring'
}: {
  milestones: SetupMilestones
  progress?: 'ring' | 'badge'
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuItem
      onSelect={() => appStoreActions.openModal('setup-guide', { telemetrySource: 'help_menu' })}
    >
      <span className="size-3.5 rounded-sm bg-primary/70" aria-hidden="true" />
      {t('auto.components.sidebar.SidebarSettingsHelpMenu.f8a2c91d4e', 'Milestones')}
      {progress === 'badge' ? (
        <span className="ml-auto text-xs text-muted-foreground">
          {milestones.done}/{milestones.total}
        </span>
      ) : null}
    </DropdownMenuItem>
  )
}

export function HelpMenuItems({
  milestones,
  dividers,
  isRestartingOrca,
  onRestartOrca
}: {
  milestones: SetupMilestones | null
  dividers: HelpMenuDividers
  isRestartingOrca: boolean
  onRestartOrca: () => void
  onOpenFeedback: () => void
  lastShowOnboardingAtRef: React.RefObject<number>
}): React.JSX.Element {
  const t = useTranslate()
  const openShortcuts = (): void => {
    appStoreActions.openSettingsTarget({ pane: 'shortcuts', repoId: null })
    appStoreActions.openSettingsPage()
  }

  return (
    <>
      <DropdownMenuItem onSelect={openShortcuts}>
        <Keyboard className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.e565171a7c', 'Keyboard Shortcuts')}
      </DropdownMenuItem>
      {milestones ? <MilestonesMenuItemContent milestones={milestones} /> : null}
      {dividers === 'default' ? <DropdownMenuSeparator /> : null}
      <DropdownMenuItem onSelect={onRestartOrca} disabled={isRestartingOrca}>
        <RotateCw className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.ad3d3ed7f1', 'Restart MakerMind')}
      </DropdownMenuItem>
    </>
  )
}
