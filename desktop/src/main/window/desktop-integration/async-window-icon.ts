import { access } from 'node:fs/promises'
import { app, type BrowserWindow } from 'electron'
import classicIcon from '../../../../resources/icon.png?asset'
import classicDevIcon from '../../../../resources/icon-dev.png?asset'
import watercolorIcon from '../../../../resources/app-icons/orca-watercolor.png?asset'
import blueIcon from '../../../../resources/app-icons/orca-blue.png?asset'
import {
  CUSTOM_APP_ICON_ID,
  normalizeAppIconId,
  type BuiltInAppIconId
} from '../../../shared/app-lifecycle/identity/app-icon'
import { getCustomAppIconPath } from './custom-app-icon'


function builtinIconPath(iconId: BuiltInAppIconId): string {
  const paths: Record<BuiltInAppIconId, string> = {
    classic: app?.isPackaged ? classicIcon : classicDevIcon,
    watercolor: watercolorIcon,
    blue: blueIcon
  }
  return paths[iconId]
}

/** Resolve the window icon path without synchronous fs calls. */
export async function resolveAsyncWindowIconPath(value: unknown): Promise<string> {
  const iconId = normalizeAppIconId(value)
  if (iconId !== CUSTOM_APP_ICON_ID) {
    return builtinIconPath(iconId)
  }
  const customPath = getCustomAppIconPath()
  try {
    await access(customPath)
    return customPath
  } catch {
    return builtinIconPath('classic')
  }
}

/** Apply the configured app icon to a newly created non-macOS window asynchronously. */
export function applyAsyncWindowIcon(window: BrowserWindow, value: unknown): void {
  void resolveAsyncWindowIconPath(value)
    .then((iconPath) => {
      if (!window.isDestroyed()) {
        window.setIcon(iconPath)
      }
    })
    .catch(() => {})
}
