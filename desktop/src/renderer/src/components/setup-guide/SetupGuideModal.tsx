import { useCallback, useEffect, useMemo, useState, type JSX } from 'react'
import {
  FEATURE_WALL_SETUP_STEP_IDS,
  getFirstIncompleteFeatureWallSetupStepId,
  getFeatureWallSetupSteps
} from '../../../../shared/feature-education/explore/feature-wall-setup-steps'
import type { FeatureWallSetupStepId } from '../../../../shared/feature-education/explore/feature-wall-setup-steps'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { FeatureWallSetupChecklist } from '../feature-wall/setup/FeatureWallSetupChecklist'
import { useSetupGuideProgress } from './use-setup-guide-progress'
import { useSetupGuideOpenCloseTelemetry } from './use-setup-guide-telemetry'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { isMakerMindChatOnly } from '@/lib/makermind-product-policy'

const SETUP_GUIDE_CLOSE_LINGER_MS = 300

export default function SetupGuideModal(): JSX.Element | null {
  const open = useAppStoreKey('activeModal', (activeModal) => activeModal === 'setup-guide')
  const [lingering, setLingering] = useState(open)
  useEffect(() => {
    if (open) {
      setLingering(true)
      return
    }
    const timer = window.setTimeout(() => setLingering(false), SETUP_GUIDE_CLOSE_LINGER_MS)
    return () => window.clearTimeout(timer)
  }, [open])

  if (!open && !lingering) {
    return null
  }
  if (isMakerMindChatOnly()) {
    return <MakerMindMilestonesModalContent open={open} />
  }
  return <SetupGuideModalContent open={open} lingering={lingering} />
}

type MakerMindMilestoneStatus = {
  models?: unknown[]
  selected?: string
  project?: string
  fault?: string
}

function MakerMindMilestonesModalContent({ open }: { open: boolean }): JSX.Element {
  const closeModal = appStoreActions.closeModal
  const [status, setStatus] = useState<MakerMindMilestoneStatus | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    let stale = false
    setFailed(false)
    void window.makerMind?.('status')
      .then((next) => {
        if (!stale) {
          setStatus(next as MakerMindMilestoneStatus)
        }
      })
      .catch(() => {
        if (!stale) {
          setFailed(true)
        }
      })
    return () => {
      stale = true
    }
  }, [open])

  const milestones = [
    {
      title: '配置模型连接',
      description: '在“模型”设置中添加模型供应商，并保存至少一个可用模型。',
      done: (status?.models?.length ?? 0) > 0
    },
    {
      title: '连接嘉立创 EDA',
      description: '启动新版客户端，并通过官方 CLI 建立本机会话。',
      done: Boolean(status?.selected)
    },
    {
      title: '打开一个硬件工程',
      description: '在客户端中打开工程后，就可以在聊天中查询工程、器件和网络。',
      done: Boolean(status?.project)
    }
  ]
  const completed = milestones.filter((milestone) => milestone.done).length

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && closeModal()}>
      <DialogContent className="w-[min(560px,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle>里程碑</DialogTitle>
          <DialogDescription>
            完成这些步骤后，MakerMind 就能读取并分析当前硬件工程。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="text-xs text-muted-foreground">
            已完成 {completed}/{milestones.length}
          </div>
          {milestones.map((milestone) => (
            <div
              key={milestone.title}
              className="flex items-start gap-3 rounded-lg border border-border p-3"
            >
              <span
                aria-hidden="true"
                className={`mt-1 size-2.5 shrink-0 rounded-full ${
                  milestone.done ? 'bg-status-success' : 'bg-muted-foreground/35'
                }`}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium">{milestone.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {milestone.description}
                </p>
              </div>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                {milestone.done ? '已完成' : '待完成'}
              </span>
            </div>
          ))}
          {failed ? (
            <p role="alert" className="text-xs text-destructive">
              暂时无法读取 MakerMind 本地状态，请稍后重试。
            </p>
          ) : null}
          {status?.fault ? (
            <p role="alert" className="text-xs text-destructive">
              {status.fault}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function SetupGuideModalContent({
  open,
  lingering
}: {
  open: boolean
  lingering: boolean
}): JSX.Element {
  const t = useTranslate()
  const modalData = useAppStoreKey('modalData')
  const closeModal = appStoreActions.closeModal
  const setupGuideSidebarDismissed = useAppStoreKey('setupGuideSidebarDismissed')
  const setSetupGuideSidebarDismissed = appStoreActions.setSetupGuideSidebarDismissed
  const setupSteps = useMemo(() => getFeatureWallSetupSteps(), [])
  const [userSelectedStep, setUserSelectedStep] = useState(false)
  const [orchestrationSkillInstalled, setOrchestrationSkillInstalled] = useState(false)
  const [browserUseSkillInstalled, setBrowserUseSkillInstalled] = useState(false)
  // Keep progress inputs live through the closing fade so completed rows cannot flash incomplete.
  const progressInputsActive = open || lingering
  const progress = useSetupGuideProgress(
    progressInputsActive,
    orchestrationSkillInstalled,
    browserUseSkillInstalled
  )
  const [activeStepId, setActiveStepId] = useState<FeatureWallSetupStepId>(() =>
    getFirstIncompleteFeatureWallSetupStepId(progress.stepDone)
  )
  const requestedStepId = isFeatureWallSetupStepId(modalData.setupStepId)
    ? modalData.setupStepId
    : null
  const telemetrySource =
    typeof modalData.setupGuideSource === 'string'
      ? modalData.setupGuideSource
      : typeof modalData.telemetrySource === 'string'
        ? modalData.telemetrySource
        : 'unknown'
  const activeStep = setupSteps.find((step) => step.id === activeStepId) ?? setupSteps[0] ?? null

  useSetupGuideOpenCloseTelemetry({
    isOpen: open,
    source: telemetrySource,
    progress,
    activeStepId: activeStep?.id ?? null
  })

  useEffect(() => {
    if (!open) {
      setUserSelectedStep(false)
      return
    }
    if (requestedStepId === null) {
      return
    }
    setUserSelectedStep(false)
    setActiveStepId(requestedStepId)
  }, [open, requestedStepId])

  useEffect(() => {
    if (!open || userSelectedStep || requestedStepId !== null) {
      return
    }
    setActiveStepId(getFirstIncompleteFeatureWallSetupStepId(progress.stepDone))
  }, [open, progress.stepDone, requestedStepId, userSelectedStep])

  useEffect(() => {
    if (
      !open ||
      userSelectedStep ||
      requestedStepId === null ||
      activeStep?.id !== requestedStepId ||
      !progress.stepDone[activeStep.id]
    ) {
      return
    }
    const nextUnfinishedCoreStepId = getFirstIncompleteFeatureWallSetupStepId(progress.stepDone)
    if (nextUnfinishedCoreStepId !== activeStep.id) {
      setActiveStepId(nextUnfinishedCoreStepId)
    }
  }, [activeStep, open, progress.stepDone, requestedStepId, userSelectedStep])

  const handleSelectStep = (id: FeatureWallSetupStepId): void => {
    setUserSelectedStep(true)
    setActiveStepId(id)
  }

  const handleOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen) {
      closeModal()
    }
  }

  const handleHideFromSidebar = useCallback((): void => {
    setSetupGuideSidebarDismissed(true)
    closeModal()
  }, [closeModal, setSetupGuideSidebarDismissed])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="grid h-[min(780px,calc(100vh-2rem))] w-[min(1080px,calc(100vw-2rem))] max-w-none grid-rows-[auto_minmax(0,1fr)] gap-0 p-0 sm:max-w-none"
        tabIndex={-1}
      >
        {/* Label Hide separately from Close; small layouts retain the sidebar’s hide control. */}
        {setupGuideSidebarDismissed ? null : (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleHideFromSidebar}
            className="absolute right-11 top-3.5 hidden sm:inline-flex"
          >
            {t('auto.components.setup.guide.SetupGuideModal.f3b5ffb2a6', 'Hide checklist')}
          </Button>
        )}
        <DialogHeader className="gap-1 border-b border-border px-7 py-4">
          <DialogTitle className="text-lg">
            {t('auto.components.setup.guide.SetupGuideModal.48a9e5ef2d', 'Getting started')}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {t(
              'auto.components.setup.guide.SetupGuideModal.3598a3ca0c',
              'Finish the core workflows that make Orca useful for parallel agent work.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-hidden px-7 py-6">
          <FeatureWallSetupChecklist
            activeStep={activeStep}
            progress={progress}
            onSelectStep={handleSelectStep}
            onOrchestrationSkillInstalledChange={setOrchestrationSkillInstalled}
            onBrowserUseSkillInstalledChange={setBrowserUseSkillInstalled}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

function isFeatureWallSetupStepId(value: unknown): value is FeatureWallSetupStepId {
  return (
    typeof value === 'string' &&
    FEATURE_WALL_SETUP_STEP_IDS.includes(value as FeatureWallSetupStepId)
  )
}
