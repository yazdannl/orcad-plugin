// Finds the top-level settings in OpenSCAD code, the way the Customizer does:
// `name = value;` outside any module, function or block, grouped by
// `/* [Section] */` headers, with the trailing `//` comment as the description.
// The panel shows these; the user's values are applied at render time, so the
// code itself is never rewritten.

const ASSIGN = /(\$?[A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/y
const IMPORT = /(?:include|use)\s*</y
const HEADER = /^\[(.+)\]$/

function lineStarts(code) {
  const starts = [0]
  for (let i = 0; i < code.length; i += 1) if (code[i] === '\n') starts.push(i + 1)
  return starts
}

function lineOf(starts, offset) {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

// Index just past a string, comment, or the single character at i.
function skipToken(code, i) {
  if (code[i] === '"') {
    let j = i + 1
    while (j < code.length && code[j] !== '"') j += code[j] === '\\' ? 2 : 1
    return Math.min(j + 1, code.length)
  }
  if (code.startsWith('//', i)) {
    const end = code.indexOf('\n', i)
    return end < 0 ? code.length : end
  }
  if (code.startsWith('/*', i)) {
    const end = code.indexOf('*/', i + 2)
    return end < 0 ? code.length : end + 2
  }
  return i + 1
}

// The end of a statement starting at i: just past its `;` at depth 0, or past
// the `}` that closes its block. -1 if the code ends first.
function statementEnd(code, i) {
  let depth = 0
  while (i < code.length) {
    const c = code[i]
    if (c === '(' || c === '[' || c === '{') depth += 1
    else if (c === ')' || c === ']') depth -= 1
    else if (c === '}') {
      depth -= 1
      if (depth <= 0) return i + 1
    } else if (c === ';' && depth <= 0) return i + 1
    i = skipToken(code, i)
  }
  return -1
}

function lineText(code, starts, line) {
  const start = starts[line - 1]
  if (start === undefined) return null
  const end = code.indexOf('\n', start)
  return code.slice(start, end < 0 ? code.length : end)
}

const commentText = (text) => text.trim().replace(/^\/\/+/, '').trim()

// Comment-only lines starting at `line`, joined into one string.
function commentLines(code, starts, line) {
  const parts = []
  for (let text = lineText(code, starts, line); text !== null && /^\s*\/\//.test(text); text = lineText(code, starts, ++line)) {
    parts.push(commentText(text))
  }
  return parts.filter(Boolean).join(' ')
}

export function parseVariables(code) {
  const starts = lineStarts(code)
  const variables = []
  const sections = []
  const seen = new Set()
  let section = null
  let hidden = false
  let i = 0

  while (i < code.length) {
    if (/\s/.test(code[i])) { i += 1; continue }
    if (code.startsWith('//', i)) { i = skipToken(code, i); continue }
    if (code.startsWith('/*', i)) {
      const end = skipToken(code, i)
      const header = code.slice(i + 2, code.endsWith('*/', end) ? end - 2 : end).trim().match(HEADER)
      if (header) {
        section = header[1].trim()
        hidden = section.toLowerCase() === 'hidden'
        let next = lineOf(starts, end) + 1
        while (lineText(code, starts, next)?.trim() === '') next += 1
        sections.push({ name: section, note: commentLines(code, starts, next) })
      }
      i = end
      continue
    }

    IMPORT.lastIndex = i
    if (IMPORT.test(code)) {
      const close = code.indexOf('>', i)
      i = close < 0 ? code.length : close + 1
      continue
    }

    ASSIGN.lastIndex = i
    const assign = ASSIGN.exec(code)
    if (assign) {
      const end = statementEnd(code, ASSIGN.lastIndex)
      if (end < 0 || code[end - 1] !== ';') return { variables, sections, complete: false }
      const raw = code.slice(ASSIGN.lastIndex, end - 1)
      const from = ASSIGN.lastIndex + raw.length - raw.trimStart().length
      const expr = raw.trim()
      const name = assign[1]
      const line = lineOf(starts, i)
      const span = { from, to: from + expr.length, line, endLine: lineOf(starts, from + expr.length) }
      if (seen.has(name)) variables.find((v) => v.name === name).spans.push(span)
      else {
        seen.add(name)
        const lineEnd = code.indexOf('\n', end)
        const rest = code.slice(end, lineEnd < 0 ? code.length : lineEnd)
        let description = ''
        if (/^\s*\/\//.test(rest)) {
          const more = commentLines(code, starts, lineOf(starts, end) + 1)
          description = [commentText(rest), more].filter(Boolean).join(' ')
        }
        if (section === null && !sections.length) sections.push({ name: null, note: '' })
        variables.push({ name, expr, from, to: from + expr.length, line, description, section, hidden,
          spans: [span] })
      }
      i = end
      continue
    }

    const end = statementEnd(code, i)
    if (end < 0) return { variables, sections, complete: false }
    i = end
  }
  return { variables, sections, complete: true }
}

export function kindOf(expr) {
  const text = expr.trim()
  if (text === 'true' || text === 'false') return 'bool'
  if (/^"(?:[^"\\]|\\.)*"$/s.test(text)) return 'string'
  return 'expr'
}

const UNESCAPE = { n: '\n', t: '\t', r: '\r' }
export function stringValue(expr) {
  return expr.trim().slice(1, -1).replace(/\\(.)/gs, (_, c) => UNESCAPE[c] ?? c)
}

export function quoteString(text) {
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r')}"`
}

export const MAX_OVERRIDE = 2000
const VAR_NAME = /^\$?[A-Za-z_][A-Za-z0-9_]*$/

// True if the text has a // or /* outside a string: appended after the code it
// would comment out the lines that follow it.
function hasComment(text) {
  for (let i = 0; i < text.length; i = skipToken(text, i)) {
    if (text.startsWith('//', i) || text.startsWith('/*', i)) return true
  }
  return false
}

// A value the user typed for a variable: OpenSCAD expression text on one line.
export function validOverride(name, value) {
  return typeof name === 'string' && VAR_NAME.test(name) && typeof value === 'string'
    && value.trim() !== '' && value.length <= MAX_OVERRIDE && !/[\n\r]/.test(value) && !hasComment(value)
}

// The user's value for a variable, ignoring what plain objects inherit (a
// variable may be called `constructor` or `toString`).
export function overrideFor(vars, name) {
  return vars && Object.hasOwn(vars, name) ? vars[name] : undefined
}

// The overrides that apply to this code: variables it still has and shows.
export function activeOverrides(variables, vars) {
  const out = {}
  for (const variable of variables) {
    if (!variable.hidden && vars && Object.hasOwn(vars, variable.name)) out[variable.name] = vars[variable.name]
  }
  return out
}

// The code with each overridden value written into every top-level assignment
// of its name, so the user's value wins even where the code reassigns it. With
// keepLines, a value that spanned several lines is followed by as many newlines,
// so every later line keeps its number and OpenSCAD's error lines still match.
export function withOverrides(code, variables, vars, { keepLines = false } = {}) {
  const edits = variables
    .filter((variable) => vars && Object.hasOwn(vars, variable.name))
    .flatMap((variable) => variable.spans.map((span) => ({ ...span, value: vars[variable.name].trim() })))
    .sort((a, b) => b.from - a.from)
  let out = code
  for (const { from, to, value } of edits) {
    const pad = keepLines ? '\n'.repeat(newlines(code.slice(from, to))) : ''
    out = out.slice(0, from) + value + pad + out.slice(to)
  }
  return out
}

function newlines(text) {
  let count = 0
  for (const c of text) if (c === '\n') count += 1
  return count
}

// True if the value opens a string it never closes.
function unterminatedString(value) {
  for (let i = 0; i < value.length; i = skipToken(value, i)) {
    if (value[i] === '"') {
      let j = i + 1
      while (j < value.length && value[j] !== '"') j += value[j] === '\\' ? 2 : 1
      if (j >= value.length) return true
    }
  }
  return false
}

// The overridden variables to blame for an OpenSCAD error at `line` in the
// code written by withOverrides(..., { keepLines: true }). An unclosed string
// runs on past its own line, so it is blamed wherever the error lands.
export function overrideFields(variables, vars, line) {
  const overridden = variables.filter((variable) => vars && Object.hasOwn(vars, variable.name))
  const open = overridden.filter((variable) => unterminatedString(vars[variable.name]))
  if (open.length) return open.map((variable) => variable.name)
  if (!Number.isInteger(line)) return []
  return overridden
    .filter((variable) => variable.spans.some((span) => line >= span.line && line <= span.endLine))
    .map((variable) => variable.name)
}

// The Variables search: a query matches a variable's name or its description,
// ignoring case. An empty query matches everything.
export function matchesQuery(variable, query) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return variable.name.toLowerCase().includes(needle) || (variable.description || '').toLowerCase().includes(needle)
}

// Where to show an OpenSCAD error at `line` for code written by withOverrides
// with keepLines. The blamed fields get it, and the editor still marks the line
// so the error stays visible when a search or a closed drawer hides the field,
// or when other code shares the line. An unclosed string makes OpenSCAD report
// some later line, so then no line is marked.
export function overrideBlame(variables, vars, line) {
  const fields = overrideFields(variables, vars, line)
  const open = fields.some((name) => unterminatedString(vars[name]))
  return { fields, line: open || !Number.isInteger(line) ? null : line }
}
