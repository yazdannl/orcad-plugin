import { useEffect, useRef, useState } from 'react'
import { MAX_NAME } from '../tabs.js'
import { Icon } from './Icons.jsx'

// The open files of the code editor. Double-click a tab to rename it.
export function CodeTabs({ tabs, activeId, busyId, onSelect, onAdd, onClose, onRename }) {
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState('')
  const strip = useRef(null)

  useEffect(() => {
    strip.current?.querySelector('.code-tab.is-active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeId, tabs.length])

  const startRename = (tab) => {
    setEditing(tab.id)
    setDraft(tab.name)
  }
  const finishRename = (commit) => {
    if (commit && editing) onRename(editing, draft)
    setEditing(null)
  }

  return (
    <div className="code-tabs">
      <div className="code-tab-strip" role="tablist" aria-label="Open files" ref={strip}>
        {tabs.map((tab) => {
          const active = tab.id === activeId
          return (
            <div key={tab.id} className={`code-tab${active ? ' is-active' : ''}`}>
              {editing === tab.id ? (
                <input className="code-tab-name" value={draft} maxLength={MAX_NAME} autoFocus
                  aria-label="Tab name" onChange={(e) => setDraft(e.target.value)}
                  onFocus={(e) => e.target.select()} onBlur={() => finishRename(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') finishRename(true)
                    else if (e.key === 'Escape') finishRename(false)
                  }} />
              ) : (
                <button type="button" role="tab" aria-selected={active} className="code-tab-name"
                  title={`${tab.name} (double-click to rename)`}
                  onClick={() => onSelect(tab.id)} onDoubleClick={() => startRename(tab)}>
                  {busyId === tab.id && <span className="code-tab-busy" aria-label="AI is editing" />}
                  <span>{tab.name}</span>
                </button>
              )}
              {tabs.length > 1 && editing !== tab.id && (
                <button type="button" className="code-tab-close" aria-label={`Close ${tab.name}`} title="Close tab"
                  onClick={() => onClose(tab.id)}>
                  <Icon name="close" size={12} />
                </button>
              )}
            </div>
          )
        })}
      </div>
      <button type="button" className="icon-btn code-tab-add" aria-label="New tab" title="New tab" onClick={() => onAdd()}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  )
}
