// CodeMirror renders only the lines near the visible area. A native Select All
// (the host app's Edit menu, which takes Cmd+A before the page sees it) selects
// just those rendered lines. CodeMirror widens such a selection to the whole
// document on Chrome and iOS but not on desktop WebKit, so do the same here.
export function widenNativeSelectAll(selection, viewport, docLength) {
  if (selection.ranges.length > 1) return false
  const { from, to } = selection.main
  if (from === to || (from === 0 && to === docLength)) return false
  if (viewport.from === 0 && viewport.to === docLength) return false
  const startsAtTop = from === 0 || viewport.from - from === 0 || viewport.from - from === 1
  const endsAtBottom = to === docLength || viewport.to - to === 0 || viewport.to - to === -1
  return startsAtTop && endsAtBottom
}

// A paste that replaces everything (select all, then paste a new version of the
// file). The variables panel drops overrides for variables that are gone only
// then, never while the user is typing.
export function replacesWholeDocument(transaction) {
  if (!transaction.docChanged || !transaction.isUserEvent('input.paste')) return false
  const length = transaction.startState.doc.length
  const ranges = []
  transaction.changes.iterChangedRanges((fromA, toA) => ranges.push([fromA, toA]))
  return ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === length
}
