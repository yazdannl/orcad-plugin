// Open files in the code editor. Each tab holds its own OpenSCAD source; only
// the active one is rendered. Saved tabs come from localStorage, so they are
// checked before use, and settings from before tabs (a single `code` string)
// become one tab. Each tab also keeps the user's values for its variables
// (`vars`), which are applied at render time; see variables.js.

import { parseVariables, validOverride } from './variables.js'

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
    tabs.push({ id: entry.id, name: uniqueName(tabs, entry.name), code: entry.code, vars: cleanVars(entry.vars) })
  }
  if (!tabs.length) {
    const legacy = typeof saved?.code === 'string' && saved.code.trim() ? saved.code : null
    tabs.push({ id: tabId(), name: legacy ? 'model' : fallback.name, code: legacy ?? fallback.code, vars: {} })
  }
  const activeId = tabs.some((tab) => tab.id === saved?.activeTab) ? saved.activeTab : tabs[0].id
  return { tabs, activeId }
}

export function openTab(tabs, { name, code = '' } = {}, id = tabId()) {
  if (tabs.length >= MAX_TABS) return null
  const tab = { id, name: uniqueName(tabs, name), code, vars: {} }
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

export function cleanVars(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([name, expr]) => validOverride(name, expr)))
}

// Typing: the code changes, the overrides stay, even for a variable that is
// briefly missing mid-edit.
export function setTabCode(tabs, id, code) {
  return tabs.map((tab) => (tab.id === id && tab.code !== code ? { ...tab, code } : tab))
}

export function renameTab(tabs, id, name) {
  if (!cleanName(name)) return tabs
  return tabs.map((tab) => (tab.id === id ? { ...tab, name: uniqueName(tabs, name, id) } : tab))
}

// The whole code was replaced (a paste over everything, an AI edit, an
// example): overrides for variables the new code no longer has are dropped.
export function replaceTabCode(tabs, id, code) {
  const parsed = parseVariables(code)
  const names = new Set(parsed.variables.map((variable) => variable.name))
  return tabs.map((tab) => {
    if (tab.id !== id) return tab
    // Code the parser could not finish (a missing ; or bracket) hides the
    // variables after the error; keep their values until the code is fixed.
    if (!parsed.complete) return { ...tab, code }
    const vars = Object.fromEntries(Object.entries(tab.vars || {}).filter(([name]) => names.has(name)))
    return { ...tab, code, vars }
  })
}

// A blank value removes the override; an invalid one changes nothing.
export function setTabVar(tabs, id, name, value) {
  const clear = typeof value === 'string' && value.trim() === ''
  if (!clear && !validOverride(name, value)) return tabs
  return tabs.map((tab) => {
    if (tab.id !== id) return tab
    const { [name]: _old, ...rest } = tab.vars || {}
    return { ...tab, vars: clear ? rest : { ...rest, [name]: value } }
  })
}
