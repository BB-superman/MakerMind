import { WorktreeJumpPalette } from '@/components/worktree-jump/worktree-jump-palette-preload'
import { NewWorkspaceComposerModal } from '@/components/new-workspace/composer/new-workspace-composer-modal-preload'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { usePreloadAfterInputQuiet } from '../startup/use-preload-after-input-quiet'
import { isMakerMindChatOnly } from '@/lib/makermind-product-policy'

/** Warm the Cmd+J palette and Cmd+N composer so their shortcuts open instantly. */
export function useWorkspaceDialogPreloads(persistedUIReady: boolean): void {
  const makerMindChatOnly = isMakerMindChatOnly()
  // A profile with no workspaces has nothing to jump to; warm the palette once one exists.
  const hasRepos = useAppStoreKey('repos', (repos) => repos.length > 0)
  const hasFolderWorkspaces = useAppStoreKey(
    'folderWorkspaces',
    (folderWorkspaces) => folderWorkspaces.length > 0
  )
  usePreloadAfterInputQuiet(
    WorktreeJumpPalette.preload,
    !makerMindChatOnly && persistedUIReady && (hasRepos || hasFolderWorkspaces)
  )
  usePreloadAfterInputQuiet(
    NewWorkspaceComposerModal.preload,
    !makerMindChatOnly && persistedUIReady
  )
}
