// Adapted from Orca, Copyright (c) 2026 Lovecast Inc., MIT. See ORCA-LICENSE.txt
const APP_RAIL_WIDTH = 40
function selectLeftColumnWidth(open,width){return APP_RAIL_WIDTH+(open?width:0)}
const RIGHT_SIDEBAR_MIN_WIDTH = 220
/** Kept for the chat, terminal or editor between the two sidebars. */
const RIGHT_SIDEBAR_MIN_NON_SIDEBAR_AREA = 320
const RIGHT_SIDEBAR_ABSOLUTE_FALLBACK_MAX_WIDTH = 2000
/** The activity bar beside the panel when it sits on the side. */
const RIGHT_SIDEBAR_SIDE_ACTIVITY_BAR_WIDTH = 40

/** `occupiedWidth` is what else takes window width: the left column and a side activity bar. */
function computeMaxRightSidebarPanelWidth(
  windowWidth,
  occupiedWidth
) {
  if (typeof windowWidth !== 'number' || !Number.isFinite(windowWidth)) {
    return RIGHT_SIDEBAR_ABSOLUTE_FALLBACK_MAX_WIDTH
  }

  return Math.max(
    RIGHT_SIDEBAR_MIN_WIDTH,
    windowWidth - RIGHT_SIDEBAR_MIN_NON_SIDEBAR_AREA - occupiedWidth
  )
}

function clampRightSidebarPanelWidth(
  width,
  windowWidth,
  occupiedWidth
) {
  return Math.min(
    computeMaxRightSidebarPanelWidth(windowWidth, occupiedWidth),
    Math.max(RIGHT_SIDEBAR_MIN_WIDTH, width)
  )
}

