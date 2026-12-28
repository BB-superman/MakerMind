import { createCmdJOpenSession } from '@/lib/workspace/search/palette/cmd-j-open-session'
import type { UISlice, UISliceGet, UISliceSet } from './ui-slice-contract'
import { settleEvictedModalData } from './modal-slot-dismissal'
import { isMakerMindChatOnly } from '@/lib/makermind-product-policy'
import { translate } from '@/i18n/i18n'
import { toast } from 'sonner'

export function createUiModalActions(set: UISliceSet, get: UISliceGet): Partial<UISlice> {
  return {
    activeModal: 'none',
    modalData: {},
    openModal: (modal, data = {}) => {
      if (
        isMakerMindChatOnly() &&
        (modal === 'new-workspace-composer' || modal === 'add-repo' || modal === 'create-worktree')
      ) {
        toast.info(
          translate(
            'makermind.workspace.createInEasyEDA',
            '请先在嘉立创 EDA 中创建工程，再从 MakerMind 打开该工程。'
          )
        )
        return
      }
      if (modal === 'add-repo' || modal === 'create-worktree') {
        get().recordFeatureInteraction?.('workspace-creation')
      }
      const evicted = get().modalData
      set({
        activeModal: modal,
        // Each palette opening owns its selection and buffered shortcuts, even with a reused seed.
        modalData: modal === 'worktree-palette' ? createCmdJOpenSession(data) : data
      })
      settleEvictedModalData(evicted)
    },
    closeModal: () => {
      const evicted = get().modalData
      set({ activeModal: 'none', modalData: {} })
      settleEvictedModalData(evicted)
    }
  }
}
