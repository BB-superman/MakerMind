import { Menu, Tray, type NativeImage } from 'electron'
import { createAppIconImage } from '../window/desktop-integration/app-icon'
import { buildTrayMenu, safeMenuAction } from './system-tray-menu'
import { composeTrayAttentionIcon } from './tray-attention-icon'

export type SystemTray = Tray

export type SystemTrayOptions = {
  /** App icon id from settings; the tray reuses the app icon image. */
  appIcon: unknown
  /** True for dev/unpackaged instances; shows a DEV marker on the tray. */
  isDevInstance: boolean
  /** Worktree/branch label identifying the dev instance, when known. */
  devInstanceLabel: string | null
  /** Restore + show + focus the main window (recreating it if needed). */
  onOpen: () => void
  /** Restore the main window and open its Settings surface. */
  onOpenSettings: () => void
  /** Caller must mark quit intent; serve-mode user Quit may close only desktop windows. */
  onQuit: () => void
  /** Confirm, then quit with every terminal session stopped; omitted where the item must not show (serve mode). */
  onQuitAndStopAllSessions?: () => void
  /** Buckets the macOS menu-bar helper rollout. */
  installId: string | null
  onCreated?: () => void
}

// Keep a live reference or Electron GC removes the tray icon.
let tray: SystemTray | null = null
let trayOptions: SystemTrayOptions | null = null

// Cache the plain icon so attention changes do not reload the app PNG.
let baseTrayImage: NativeImage | null = null

// Remember attention before deferred tray creation so its first image is current.
let attentionActive = false

// Keep dev identity across attention-triggered tooltip rebuilds.
let devIndicator: { label: string | null } | null = null

// Per-worktree tooltips distinguish concurrent dev instances.
function baseTooltip(): string {
  if (!devIndicator) {
    return 'MakerMind'
  }
  return devIndicator.label ? `MakerMind DEV (${devIndicator.label})` : 'MakerMind DEV'
}

// Downscale the app image for Windows' 16px notification-area slot.
const TRAY_ICON_SIZE = 16

function applyTrayImage(): void {
  if (!tray || tray.isDestroyed() || !baseTrayImage) {
    return
  }

  tray.setImage(attentionActive ? composeTrayAttentionIcon(baseTrayImage) : baseTrayImage)
}

export function createSystemTray(opts: SystemTrayOptions): SystemTray {
  if (tray && !tray.isDestroyed()) {
    return tray
  }
  devIndicator = opts.isDevInstance ? { label: opts.devInstanceLabel } : null
  baseTrayImage = createAppIconImage(opts.appIcon).resize({
    width: TRAY_ICON_SIZE,
    height: TRAY_ICON_SIZE
  })
  tray = new Tray(baseTrayImage)
  tray.on('click', safeMenuAction(() => opts.onOpen()))
  trayOptions = opts
  tray.setToolTip(baseTooltip())
  rebuildSystemTrayMenu()
  return tray
}

export function rebuildSystemTrayMenu(): void {
  if (!tray || tray.isDestroyed() || !trayOptions) {
    return
  }
  const menu = buildTrayMenu(trayOptions, devIndicator ? baseTooltip() : null)
  tray.setContextMenu(Menu.buildFromTemplate(menu))
  applyTrayImage()
}

export function setTrayAttention(active: boolean): void {
  if (attentionActive === active) {
    return
  }
  attentionActive = active
  applyTrayImage()
}

export async function destroySystemTray(): Promise<void> {
  if (tray && !tray.isDestroyed()) {
    tray.destroy()
  }
  tray = null
  trayOptions = null
  baseTrayImage = null
}

export async function canHideToSystemTray(): Promise<boolean> {
  return !!tray && !tray.isDestroyed()
}
