import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

const keywords = new Set([
  'assert', 'each', 'else', 'for', 'function', 'if', 'include', 'intersection_for', 'let', 'module', 'use',
])
const atoms = new Set(['false', 'true', 'undef'])
const builtins = new Set(`
  abs acos asin atan atan2 ceil cos exp floor ln log max min pow rands round sign sin sqrt tan
  len norm cross lookup search str chr ord concat version version_num parent_module
  cube sphere cylinder polyhedron square circle polygon text import import_dxf import_stl surface
  union difference intersection group hull minkowski linear_extrude rotate_extrude projection render color
  translate rotate scale resize mirror multmatrix offset children
`.trim().split(/\s+/))

const openScadParser = {
  startState: () => ({ blockComment: false }),
  token(stream, state) {
    if (state.blockComment) {
      if (stream.match(/.*?\*\//)) state.blockComment = false
      else stream.skipToEnd()
      return 'comment'
    }
    if (stream.eatSpace()) return null
    if (stream.match('//')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match('/*')) {
      state.blockComment = !stream.match(/.*?\*\//)
      return 'comment'
    }
    if (stream.match(/"(?:\\.|[^"\\])*"?/)) return 'string'
    if (stream.match(/\$[A-Za-z_]\w*/)) return 'variable-2'
    if (stream.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/)) return 'number'
    if (stream.match(/[A-Za-z_]\w*/)) {
      const word = stream.current()
      return keywords.has(word) ? 'keyword'
        : atoms.has(word) ? 'atom'
          : builtins.has(word) ? 'builtin' : 'variable'
    }
    if (stream.match(/[#!%*]/)) return 'meta'
    if (stream.match(/(?:==|!=|<=|>=|&&|\|\||[+\-/<>=!?:])/)) return 'operator'
    if (stream.match(/[{}()\[\],.;]/)) return 'punctuation'
    stream.next()
    return null
  },
}

// Theme-paired via --code-* tokens in style.css (dark default, light
// overrides), so the palette follows the host theme without reconfiguring
// the editor. Every light value is >= 4.5:1 on the light --field.
const openScadStyle = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--code-keyword)' },
  { tag: t.standard(t.variableName), color: 'var(--code-var)' },
  { tag: t.atom, color: 'var(--code-atom)' },
  { tag: t.string, color: 'var(--code-string)' },
  { tag: t.number, color: 'var(--code-number)' },
  { tag: t.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
  { tag: t.operator, color: 'var(--code-operator)' },
  { tag: t.punctuation, color: 'var(--code-punct)' },
  { tag: t.special(t.variableName), color: 'var(--code-special)' },
])

export const openScadLanguage = StreamLanguage.define(openScadParser)
export const openScadHighlighting = syntaxHighlighting(openScadStyle)
