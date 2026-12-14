import { useEffect, useId, useMemo, useState } from 'react'
import { kindOf, matchesQuery, overrideFor, parseVariables, quoteString, stringValue } from '../variables.js'
import { Icon } from './Icons.jsx'

// One variable. The field starts from the user's value if there is one, else
// the code's own text, so editing always continues from what renders. Setting
// it back to the code's text (or clearing it) removes the override.
function VariableRow({ variable, override, error, onChange }) {
  const id = useId()
  const kind = kindOf(variable.expr)
  const effective = override ?? variable.expr
  const shown = kind === 'string' && kindOf(effective) === 'string' ? stringValue(effective) : effective
  const [text, setText] = useState(shown)
  useEffect(() => { setText(shown) }, [shown])

  const commit = (value) => onChange(value === variable.expr ? '' : value)
  const edit = (raw) => {
    setText(raw)
    if (kind === 'string') commit(quoteString(raw))
    else if (raw.trim()) commit(raw)
  }
  const overridden = override !== undefined
  // A value written over several lines (often with comments) cannot be edited
  // in a one-line field without breaking it.
  const multiline = variable.expr.includes('\n')

  return (
    <div className={`field var-row${overridden ? ' is-overridden' : ''}${error ? ' is-invalid' : ''}`}>
      <div className="field-head">
        <label htmlFor={id} className="var-name">{variable.name}</label>
        {overridden && <span className="var-dot" title="Your value" />}
        {overridden && (
          <button type="button" className="var-reset" aria-label="Use the code's value"
            title={`Use the code's value: ${variable.expr}`} onClick={() => onChange('')}>
            <Icon name="reset" size={13} />
          </button>
        )}
        {kind === 'bool' && (
          <button id={id} type="button" role="switch" aria-checked={effective.trim() === 'true'} className="switch var-switch"
            onClick={() => commit(effective.trim() === 'true' ? 'false' : 'true')}><span /></button>
        )}
      </div>
      {multiline && !overridden && <p className="field-help">Written over several lines: edit it in the code.</p>}
      {kind !== 'bool' && (!multiline || overridden) && (
        <input id={id} className="text-input var-input" type="text" value={text} spellCheck="false"
          autoComplete="off" aria-invalid={Boolean(error)} onChange={(e) => edit(e.target.value)}
          onBlur={() => { if (kind !== 'string' && !text.trim()) setText(shown) }} />
      )}
      {variable.description && <p className="field-help">{variable.description}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  )
}

export function VariablesPanel({ code, vars, errors, onChange, onCopy }) {
  const { variables, sections } = useMemo(() => parseVariables(code), [code])
  const [query, setQuery] = useState('')
  const groups = sections
    .map((section) => ({ ...section, variables: variables.filter((v) => !v.hidden && v.section === section.name) }))
    .filter((group) => group.variables.length)
  const shown = groups
    .map((group) => ({ ...group, variables: group.variables.filter((v) => matchesQuery(v, query)) }))
    .filter((group) => group.variables.length)
  const count = Object.keys(vars || {}).filter((name) => variables.some((v) => v.name === name)).length

  return (
    <section className="vars-panel" id="vars-panel" aria-label="Variables">
      <div className="vars-head">
        <h2>Variables</h2>
        {count > 0 && <span className="muted vars-count">{count} changed</span>}
        <button type="button" className="btn btn-sm" onClick={onCopy} disabled={!groups.length}
          title="Copy the code with your values written into it">
          <Icon name="copy" size={14} /><span>Copy with my values</span>
        </button>
      </div>
      {groups.length > 0 && (
        <label className="param-search vars-search">
          <Icon name="search" size={14} />
          <input type="search" placeholder="Find a variable" value={query} spellCheck="false"
            onChange={(e) => setQuery(e.target.value)} aria-label="Find a variable" />
        </label>
      )}
      {groups.length > 0 && !shown.length && (
        <p className="muted vars-empty">No variables match “{query.trim()}”.</p>
      )}
      {shown.length ? (
        <div className="vars-list">
          {shown.map((group) => (
            <details key={group.name ?? ''} className="param-group" open>
              <summary><span>{group.name ?? 'Parameters'}</span><Icon name="chevron" size={16} /></summary>
              {group.note && <p className="field-help vars-note">{group.note}</p>}
              <div className="param-list">
                {group.variables.map((variable) => (
                  <VariableRow key={variable.name} variable={variable} override={overrideFor(vars, variable.name)}
                    error={overrideFor(errors, variable.name)} onChange={(value) => onChange(variable.name, value)} />
                ))}
              </div>
            </details>
          ))}
        </div>
      ) : !groups.length && (
        <p className="muted vars-empty">
          No top-level variables found. Write them as <code>name = value;</code> at the top of the file.
        </p>
      )}
    </section>
  )
}
