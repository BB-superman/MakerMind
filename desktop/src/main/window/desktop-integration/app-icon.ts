import { app, BrowserWindow, nativeImage } from 'electron'
import classicIcon from '../../../../resources/icon.png?asset'
import classicDevIcon from '../../../../resources/icon-dev.png?asset'
import watercolorIcon from '../../../../resources/app-icons/orca-watercolor.png?asset'
import blueIcon from '../../../../resources/app-icons/orca-blue.png?asset'
import {
  CUSTOM_APP_ICON_ID,
  normalizeAppIconId,
  type BuiltInAppIconId
} from '../../../shared/app-lifecycle/identity/app-icon'
import { getCustomAppIconPath, getCustomAppIconRevision, hasCustomAppIcon } from './custom-app-icon'
import { fitAppIconToPlatformShape } from './platform-app-icon-shape'


const APP_ICON_PATHS = {
  classic: app.isPackaged ? classicIcon : classicDevIcon,
  watercolor: watercolorIcon,
  blue: blueIcon
} satisfies Record<BuiltInAppIconId, string>

export function getAppIconPath(value: unknown): string {
  const iconId = normalizeAppIconId(value)
  if (iconId === CUSTOM_APP_ICON_ID) {
    // A missing import (removed file, copied settings) falls back instead of showing a blank tile.
    return hasCustomAppIcon() ? getCustomAppIconPath() : APP_ICON_PATHS.classic
  }
  return APP_ICON_PATHS[iconId]
}

let customAppIconImageCache: { revision: number; image: Electron.NativeImage } | null = null

export function createAppIconImage(value: unknown): Electron.NativeImage {
  const iconPath = getAppIconPath(value)
  // Built-in assets already follow each platform's icon shape; only imported art needs fitting.
  if (iconPath !== getCustomAppIconPath()) {
    return nativeImage.createFromPath(iconPath)
  }
  const revision = getCustomAppIconRevision()
  if (customAppIconImageCache?.revision !== revision) {
    // Shaping is a full-size pixel pass, so run it once per imported file.
    const image = fitAppIconToPlatformShape(nativeImage.createFromPath(iconPath))
    customAppIconImageCache = { revision, image }
  }
  return customAppIconImageCache.image
}

export function applyAppIcon(value: unknown): void {
  const image = createAppIconImage(value)
  if (image.isEmpty()) {
    return
  }
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.setIcon(image)
    }
  }
}
