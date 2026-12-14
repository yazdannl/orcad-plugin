export const SIDEBAR_DEFAULT = 370
export const SIDEBAR_MIN = 260
export const SIDEBAR_MAX = 720

// Keep the sidebar usable next to the viewport and the output panel: it may take
// 60% of the window at most, and never less than SIDEBAR_MIN.
export function clampSidebarWidth(width, viewportWidth) {
  const room = Number.isFinite(viewportWidth) ? Math.round(viewportWidth * 0.6) : SIDEBAR_MAX
  const widest = Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, room))
  const value = Number.isFinite(width) ? Math.round(width) : SIDEBAR_DEFAULT
  return Math.min(widest, Math.max(SIDEBAR_MIN, value))
}

export const VARS_DEFAULT = 340
export const VARS_MIN = 260

// The Variables drawer beside the preview: at least VARS_MIN, and at most half
// the preview so the model keeps the larger share. An unknown preview width
// (before it is measured) leaves only the minimum.
export function clampVarsWidth(width, stageWidth) {
  const value = Number.isFinite(width) ? Math.round(width) : VARS_DEFAULT
  const widest = Number.isFinite(stageWidth) ? Math.max(VARS_MIN, Math.floor(stageWidth / 2)) : Infinity
  return Math.min(widest, Math.max(VARS_MIN, value))
}

// The drawer width after moving its edge by `delta` (positive = wider), from
// the width actually drawn: a stored width wider than half the preview would
// otherwise swallow the first part of the move.
export function resizeVars(width, delta, stageWidth) {
  return clampVarsWidth(clampVarsWidth(width, stageWidth) + delta, stageWidth)
}
