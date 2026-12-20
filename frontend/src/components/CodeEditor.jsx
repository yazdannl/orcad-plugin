import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { EditorState } from '@codemirror/state'
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands'
import { bracketMatching, indentUnit } from '@codemirror/language'
import { EditorView, drawSelection, highlightActiveLine, keymap } from '@codemirror/view'
import { replacesWholeDocument, widenNativeSelectAll } from '../editorSelection.js'
import { openScadHighlighting, openScadLanguage } from '../openscadLanguage.js'

const editorTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--text)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--mono)', lineHeight: '1.62' },
  '.cm-content': { padding: '10px 12px', caretColor: 'var(--focus)' },
  '.cm-cursor': { borderLeftColor: 'var(--focus)' },
  '.cm-activeLine': { backgroundColor: 'rgba(148, 163, 184, .07)' },
}, { dark: true })

const selectionSpansLines = (editorView) => {
  const sel = editorView.state.selection
  const doc = editorView.state.doc
  return sel.ranges.length > 1
    || sel.ranges.some((r) => doc.lineAt(r.from).number !== doc.lineAt(r.to).number)
}

const nativeSelectAll = EditorView.updateListener.of((update) => {
  if (update.docChanged || !update.selectionSet) return
  if (update.transactions.some((tr) => tr.isUserEvent('select.pointer'))) return
  const { selection, doc } = update.state
  if (!widenNativeSelectAll(selection, update.view.viewport, doc.length)) return
  queueMicrotask(() => {
    const view = update.view
    if (view.state.selection.eq(selection)) {
      view.dispatch({ selection: { anchor: 0, head: view.state.doc.length }, userEvent: 'select' })
    }
  })
})

// Each tab keeps its own editor state (undo history, selection) and scroll
// position, so switching tabs never mixes one file's history into another's.
export const CodeEditor = forwardRef(function CodeEditor({ docId, docIds, value, onChange, onRun, errorLine }, ref) {
  const host = useRef(null)
  const gutter = useRef(null)
  const view = useRef(null)
  const docs = useRef(new Map()) // docId -> { state, scroll } of tabs not on screen
  const shown = useRef(docId)
  const callbacks = useRef({ onChange, onRun })
  const lines = useMemo(() => value.split('\n').length, [value])
  callbacks.current = { onChange, onRun }

  const extensions = useMemo(() => [
    openScadLanguage,
    openScadHighlighting,
    history(),
    bracketMatching(),
    drawSelection(),
    highlightActiveLine(),
    EditorState.tabSize.of(2),
    indentUnit.of('  '),
    EditorView.contentAttributes.of({
      'aria-label': 'OpenSCAD code', spellcheck: 'false', autocapitalize: 'off',
      autocomplete: 'off', autocorrect: 'off',
    }),
    keymap.of([
      { key: 'Mod-Enter', run: () => { callbacks.current.onRun(); return true } },
      { key: 'Tab', run: (editorView) => {
        // Indent only with a selection; a bare cursor lets Tab move
        // focus out of the editor like any other control.
        if (editorView.state.selection.main.empty && !selectionSpansLines(editorView)) return false
        return indentMore(editorView)
      } },
      { key: 'Shift-Tab', run: (editorView) => {
        if (editorView.state.selection.main.empty && !selectionSpansLines(editorView)) return false
        return indentLess(editorView)
      } },
      // Keep any Tab binding out of the defaults too, so the bare-cursor
      // focus-out above cannot be overridden by a later keymap entry.
      ...defaultKeymap.filter((binding) => binding.key !== 'Tab' && binding.key !== 'Shift-Tab'),
      ...historyKeymap,
    ]),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged) return
      const replaced = update.transactions.some(replacesWholeDocument)
      callbacks.current.onChange(update.state.doc.toString(), { replaced })
    }),
    nativeSelectAll,
    editorTheme,
  ], [])

  useEffect(() => {
    const editor = new EditorView({ state: EditorState.create({ doc: value, extensions }), parent: host.current })
    view.current = editor
    const syncGutter = () => {
      if (gutter.current) gutter.current.scrollTop = editor.scrollDOM.scrollTop
    }
    editor.scrollDOM.addEventListener('scroll', syncGutter, { passive: true })
    syncGutter()

    return () => {
      editor.scrollDOM.removeEventListener('scroll', syncGutter)
      editor.destroy()
      view.current = null
    }
  }, [])

  // One effect for both, in this order: a tab switch first swaps in that tab's
  // state, and only then is the text compared with the tab's code (which an AI
  // run or an example may have changed while the tab was in the background).
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    if (shown.current !== docId) {
      docs.current.set(shown.current, { state: editor.state, scroll: editor.scrollDOM.scrollTop })
      const next = docs.current.get(docId)
      docs.current.delete(docId)
      editor.setState(next?.state ?? EditorState.create({ doc: value, extensions }))
      editor.scrollDOM.scrollTop = next?.scroll ?? 0
      shown.current = docId
    }
    if (editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } })
    }
  }, [docId, value])

  // Drop the saved states of closed tabs.
  useEffect(() => {
    const open = new Set(docIds)
    for (const id of docs.current.keys()) if (!open.has(id)) docs.current.delete(id)
  }, [docIds])

  useImperativeHandle(ref, () => ({
    goToLine(line) {
      const editor = view.current
      const lineNumber = Math.floor(Number(line))
      if (!editor || !Number.isFinite(lineNumber) || lineNumber < 1) return
      const target = editor.state.doc.line(Math.min(lineNumber, editor.state.doc.lines))
      editor.dispatch({ selection: { anchor: target.from }, scrollIntoView: true })
      editor.focus()
    },
  }), [])

  return (
    <div className="editor">
      <div className="editor-gutter" ref={gutter} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className={i + 1 === Math.min(errorLine, lines) ? 'is-error' : ''}>{i + 1}</div>
        ))}
      </div>
      <div className="editor-input" ref={host} />
    </div>
  )
})
