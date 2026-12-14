// Open files in the code editor. Each tab holds its own OpenSCAD source; only
// the active one is rendered. Saved tabs come from localStorage, so they are
// checked before use, and settings from before tabs (a single `code` string)
// become one tab.

export const MAX_TABS = 20
export const MAX_NAME = 60
const UNTITLED = 'Untitled'

function cleanName(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : ''
}

export function tabId(random = Math.random) {
  return `tab-${Date.now().toString(36)}-${Math.floor(random() * 1e9).toString(36)}`
}

// A name not already used by another tab: "Untitled", "Untitled 2", ...
export function uniqueName(tabs, wanted, exceptId = null) {
  const base = cleanName(wanted) || UNTITLED
  const taken = new Set(tabs.filter((tab) => tab.id !== exceptId).map((tab) => tab.name.toLowerCase()))
  if (!taken.has(base.toLowerCase())) return base
  for (let n = 2; ; n += 1) {
    const name = `${base.slice(0, MAX_NAME - String(n).length - 1)} ${n}`
    if (!taken.has(name.toLowerCase())) return name
  }
}

export function savedTabs(saved, fallback) {
  const tabs = []
  const ids = new Set()
  for (const entry of Array.isArray(saved?.tabs) ? saved.tabs : []) {
    if (tabs.length >= MAX_TABS) break
    if (!entry || typeof entry !== 'object' || typeof entry.code !== 'string') continue
    if (typeof entry.id !== 'string' || !entry.id || entry.id.length > 100 || ids.has(entry.id)) continue
    ids.add(entry.id)
    tabs.push({ id: entry.id, name: uniqueName(tabs, entry.name), code: entry.code })
  }
  if (!tabs.length) {
    const legacy = typeof saved?.code === 'string' && saved.code.trim() ? saved.code : null
    tabs.push({ id: tabId(), name: legacy ? 'model' : fallback.name, code: legacy ?? fallback.code })
  }
  const activeId = tabs.some((tab) => tab.id === saved?.activeTab) ? saved.activeTab : tabs[0].id
  return { tabs, activeId }
}

export function openTab(tabs, { name, code = '' } = {}, id = tabId()) {
  if (tabs.length >= MAX_TABS) return null
  const tab = { id, name: uniqueName(tabs, name), code }
  return { tabs: [...tabs, tab], activeId: id }
}

// Closing the active tab activates its right-hand neighbour (or the left one at
// the end). The last tab cannot be closed.
export function closeTab(tabs, activeId, id) {
  const index = tabs.findIndex((tab) => tab.id === id)
  if (index < 0 || tabs.length < 2) return { tabs, activeId }
  const next = tabs.filter((tab) => tab.id !== id)
  if (activeId !== id) return { tabs: next, activeId }
  return { tabs: next, activeId: next[Math.min(index, next.length - 1)].id }
}

export function setTabCode(tabs, id, code) {
  return tabs.map((tab) => (tab.id === id && tab.code !== code ? { ...tab, code } : tab))
}

export function renameTab(tabs, id, name) {
  if (!cleanName(name)) return tabs
  return tabs.map((tab) => (tab.id === id ? { ...tab, name: uniqueName(tabs, name, id) } : tab))
}
