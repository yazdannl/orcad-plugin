import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icons.jsx'
import { AI_SUGGESTIONS, conversationTurns, inlineTokens, markdownBlocks, toolInfo } from '../chat.js'

const THINKING_LEVELS = ['off', 'low', 'medium', 'high']

// Focus management for portal dialogs/popovers: focus the first control on
// open, trap Tab inside, Escape runs the cancel action, and focus returns
// to the opener on unmount.
function useDialogFocus(ref, onEscape) {
  const escapeRef = useRef(onEscape)
  escapeRef.current = onEscape
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const previouslyFocused = document.activeElement
    const focusable = () => [...el.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')]
      .filter((node) => node.offsetParent !== null)
    focusable()[0]?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && escapeRef.current) { event.preventDefault(); escapeRef.current(); return }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    el.addEventListener('keydown', onKeyDown)
    return () => { el.removeEventListener('keydown', onKeyDown); previouslyFocused?.focus?.() }
  }, [ref])
}

function useDrawerFocus(open, ref, onClose) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return undefined
    const el = ref.current
    if (!el) return undefined
    const previouslyFocused = document.activeElement
    const focusable = () => [...el.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')]
      .filter((node) => node.offsetParent !== null)
    focusable()[0]?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && closeRef.current) { event.preventDefault(); closeRef.current(); return }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    el.addEventListener('keydown', onKeyDown)
    return () => {
      el.removeEventListener('keydown', onKeyDown)
      previouslyFocused?.focus?.()
    }
  }, [open, ref])
}

function configFrom(status) {
  const config = status?.config || {}
  const models = Array.isArray(status?.models) ? status.models : []
  const provider = config.provider || models[0]?.provider || ''
  return {
    source: config.source === 'pi' ? 'pi' : 'managed',
    provider,
    model: config.model || models.find((model) => model.provider === provider)?.id || '',
    thinking: config.thinking || 'medium',
  }
}

function AuthNotice({ event }) {
  if (event.type === 'device_code') return (
    <div className="ai-auth-notice">
      <strong>Device sign-in</strong>
      <p>Enter this code at <a href={event.verificationUri} target="_blank" rel="noreferrer">{event.verificationUri}</a></p>
      <code className="ai-device-code">{event.userCode}</code>
      {event.expiresInSeconds && <small>Expires in about {Math.ceil(event.expiresInSeconds / 60)} minutes.</small>}
    </div>
  )
  if (event.type === 'auth_url') return (
    <div className="ai-auth-notice"><strong>Continue in your browser</strong>
      {event.instructions && <p>{event.instructions}</p>}
      <a href={event.url} target="_blank" rel="noreferrer">Open sign-in page</a>
    </div>
  )
  return <div className="ai-auth-notice"><p>{event.message}</p>{event.links?.map((link) =>
    <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label || link.url}</a>)}</div>
}

function AuthPromptDialog({ prompt, notices, onSubmit, onCancel }) {
  const [value, setValue] = useState('')
  const [selected, setSelected] = useState(prompt.options?.[0]?.id || '')
  const select = prompt.type === 'select'
  const secret = prompt.type === 'secret'
  const dialogRef = useRef(null)
  useDialogFocus(dialogRef, onCancel)
  return createPortal(
    <div className="ai-modal-scrim" role="presentation">
      <section ref={dialogRef} className="ai-modal" role="dialog" aria-modal="true" aria-labelledby="ai-auth-title">
        <h3 id="ai-auth-title">Provider sign-in</h3>
        {notices.map((notice, index) => <AuthNotice key={`${notice.type}-${index}`} event={notice} />)}
        <p className="ai-modal-copy">{prompt.message}</p>
        {select ? <label className="ai-field"><span>Choose an option</span>
          <select value={selected} onChange={(event) => setSelected(event.target.value)}>
            {(prompt.options || []).map((option) => <option key={option.id} value={option.id}>{option.label}{option.description ? ` — ${option.description}` : ''}</option>)}
          </select></label>
          : <label className="ai-field"><span>{prompt.type === 'manual_code' ? 'Authorization code or redirect URL' : 'Response'}</span>
            <input type={secret ? 'password' : 'text'} value={value} autoComplete="off" spellCheck="false"
              placeholder={prompt.placeholder || ''} onChange={(event) => setValue(event.target.value)} />
          </label>}
        <div className="ai-modal-actions">
          <button type="button" className="btn btn-sm" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-sm btn-primary" disabled={select ? !selected : !value.trim()}
            onClick={() => onSubmit(select ? selected : value)}>Continue</button>
        </div>
      </section>
    </div>, document.body)
}

function AuthWaitDialog({ notices, onCancel }) {
  const dialogRef = useRef(null)
  useDialogFocus(dialogRef, onCancel)
  return createPortal(<div className="ai-modal-scrim" role="presentation">
    <section ref={dialogRef} className="ai-modal" role="dialog" aria-modal="true" aria-labelledby="ai-auth-wait-title">
      <h3 id="ai-auth-wait-title">Provider sign-in</h3>
      {notices.map((event, index) => <AuthNotice key={`${event.type}-${index}`} event={event} />)}
      <p className="ai-modal-copy">Waiting for provider…</p>
      <div className="ai-modal-actions"><button type="button" className="btn btn-sm" onClick={onCancel}>Cancel</button></div>
    </section>
  </div>, document.body)
}

function CustomProviderDialog({ provider, result, detection, sendMessage, dispatch, onClose }) {
  const dialogRef = useRef(null)
  useDialogFocus(dialogRef, onClose)
  const [form, setForm] = useState(() => ({
    id: provider?.id || '', name: provider?.name || '', baseUrl: provider?.baseUrl || '',
    api: provider?.api || 'openai-completions', models: (provider?.models || []).map((model) => model.id).join('\n'),
    api_key: '', remove_key: false,
  }))
  const [detectId, setDetectId] = useState('')
  const [detecting, setDetecting] = useState(false)
  const [notice, setNotice] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)

  useEffect(() => {
    if (detection?.id !== detectId || !detectId) return
    setDetecting(false)
    if (detection.ok) {
      setForm((current) => ({ ...current, models: detection.models.map((model) => model.id).join('\n') }))
      setNotice(`Found ${detection.models.length} model${detection.models.length === 1 ? '' : 's'}.`)
    } else setNotice(detection.error || 'Model discovery failed.')
    dispatch({ type: 'clear-provider-detect' })
  }, [detection, detectId, dispatch])

  useEffect(() => {
    if (!result) return
    if (result.ok) onClose()
    else setNotice(result.error || 'Could not save the provider.')
    dispatch({ type: 'clear-provider-result' })
  }, [result, dispatch, onClose])

  const update = (patch) => setForm((current) => ({ ...current, ...patch }))
  const detect = () => {
    const id = `detect-${Date.now()}`
    setDetectId(id)
    setDetecting(true)
    setNotice('Checking the endpoint…')
    dispatch({ type: 'clear-provider-detect' })
    if (!sendMessage({ type: 'ai_provider_detect', id, baseUrl: form.baseUrl,
      ...(form.api_key ? { api_key: form.api_key } : {}) })) {
      setDetecting(false)
      setNotice('Could not reach the plugin.')
    }
  }
  const save = () => {
    const models = form.models.split(/[\n,]/).map((id) => id.trim()).filter(Boolean).map((id) => ({ id, name: id }))
    const record = { name: form.name, baseUrl: form.baseUrl, api: form.api, models }
    if (form.id) record.id = form.id
    dispatch({ type: 'clear-provider-result' })
    if (!sendMessage({ type: 'ai_provider_save', provider: record,
      ...(form.api_key ? { api_key: form.api_key } : {}), remove_key: form.remove_key })) {
      setNotice('Could not reach the plugin.')
    } else setNotice('Saving provider…')
    update({ api_key: '' })
  }
  const remove = () => {
    if (!confirmRemove) { setConfirmRemove(true); return }
    dispatch({ type: 'clear-provider-result' })
    if (sendMessage({ type: 'ai_provider_remove', id: form.id })) setNotice('Removing provider…')
    else setNotice('Could not reach the plugin.')
  }

  return createPortal(
    <div className="ai-modal-scrim" role="presentation">
      <section ref={dialogRef} className="ai-modal ai-custom-modal" role="dialog" aria-modal="true" aria-labelledby="ai-custom-title">
        <h3 id="ai-custom-title">{form.id ? 'Edit custom endpoint' : 'Add custom endpoint'}</h3>
        <label className="ai-field"><span>Name</span><input value={form.name} maxLength={80} onChange={(event) => update({ name: event.target.value })} /></label>
        <label className="ai-field"><span>API base URL</span><input value={form.baseUrl} placeholder="http://localhost:11434/v1"
          autoComplete="url" onChange={(event) => update({ baseUrl: event.target.value })} /></label>
        <label className="ai-field"><span>API type</span><select value={form.api} onChange={(event) => update({ api: event.target.value })}>
          <option value="openai-completions">OpenAI Completions (Ollama, LM Studio, vLLM)</option>
          <option value="openai-responses">OpenAI Responses</option>
          <option value="anthropic-messages">Anthropic Messages</option>
          <option value="google-generative-ai">Google Generative AI</option>
        </select></label>
        <label className="ai-field"><span>Model IDs (one per line)</span><textarea rows="4" value={form.models}
          onChange={(event) => update({ models: event.target.value })} /></label>
        <label className="ai-field"><span>API key (optional)</span><input type="password" value={form.api_key} autoComplete="new-password"
          placeholder={provider?.has_key ? 'Saved key — leave blank to keep' : 'Leave blank for local/keyless endpoints'}
          onChange={(event) => update({ api_key: event.target.value, remove_key: false })} /></label>
        {provider?.has_key && !form.api_key && <label className="ai-check"><input type="checkbox" checked={form.remove_key}
          onChange={(event) => update({ remove_key: event.target.checked })} /> Remove saved key</label>}
        <div className="ai-custom-tools">
          <button type="button" className="btn btn-sm" onClick={detect} disabled={detecting || !form.baseUrl}>Detect models</button>
          <span role="status" aria-live="polite">{notice}</span>
        </div>
        {confirmRemove && <p className="ai-warning" role="alert">Remove this endpoint and its saved key? Click Remove again to confirm.</p>}
        <div className="ai-modal-actions">
          <button type="button" className="btn btn-sm" onClick={onClose}>Cancel</button>
          {form.id && <button type="button" className="btn btn-sm btn-danger" onClick={remove}>Remove</button>}
          <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={detecting || !form.name.trim() || !form.baseUrl || !form.models.trim()}>Save</button>
        </div>
      </section>
    </div>, document.body)
}

function Settings({ open, onClose, status, configChoice, onConfigChoice, sendMessage, state, dispatch }) {
  const [choice, setChoice] = useState(() => {
    const initial = configChoice || configFrom(status)
    return { ...initial, source: initial.source === 'pi' ? 'pi' : 'managed' }
  })
  const [notice, setNotice] = useState('')
  const [authType, setAuthType] = useState('')
  const [authProvider, setAuthProvider] = useState('')
  const [custom, setCustom] = useState(undefined)
  const drawerRef = useRef(null)
  useDrawerFocus(open, drawerRef, onClose)
  const models = Array.isArray(status?.models) ? status.models : []
  const providers = Array.isArray(status?.providers) ? status.providers : []
  const customProviders = Array.isArray(status?.custom_providers) ? status.custom_providers : []
  const authProviders = providers.filter((provider) => provider.methods?.includes(authType))
  const configuredProviders = providers.filter((provider) => provider.status !== 'not configured')
  const providerOptions = [...new Set([...models.map((model) => model.provider).filter(Boolean), ...(choice.provider ? [choice.provider] : [])])]
  const availableModels = models.filter((model) => !choice.provider || model.provider === choice.provider)
  const modelValue = `${choice.provider}::${choice.model}`
  const authPrompt = state.authPrompt
  const authNotices = state.authNotices || []
  const customResult = state.providerResult
  const detection = state.providerDetect

  useEffect(() => {
    if (configChoice || !status?.config) return
    const next = configFrom(status)
    setChoice(next)
    onConfigChoice(next)
  }, [configChoice, status?.config, onConfigChoice])

  useEffect(() => {
    if (!state.authResult) return
    setNotice(state.authResult.ok ? 'Provider sign-in complete.' : state.authResult.message || 'Provider sign-in did not complete.')
    dispatch({ type: 'clear-auth-result' })
  }, [state.authResult, dispatch])

  const closeCustom = () => setCustom(undefined)
  const updateChoice = (patch) => {
    const next = { ...choice, ...patch }
    setChoice(next)
    onConfigChoice(next)
  }
  const saveConfig = () => {
    dispatch({ type: 'clear-auth-result' })
    setNotice(sendMessage({ type: 'ai_config', ...choice }) ? 'Settings applied.' : 'Could not reach the plugin.')
  }
  const startAuth = () => {
    if (!authProvider || !authType) return
    dispatch({ type: 'clear-auth-result' })
    setNotice('Starting provider sign-in…')
    if (!sendMessage({ type: 'ai_auth', action: 'login', provider: authProvider, auth_type: authType })) {
      setNotice('Could not reach the plugin.')
    }
  }
  const signOut = (provider) => {
    dispatch({ type: 'clear-auth-result' })
    sendMessage({ type: 'ai_auth', action: 'logout', provider: provider.id })
  }
  const submitAuth = (value) => {
    sendMessage({ type: 'ai_auth_response', id: authPrompt.id, value })
    dispatch({ type: 'clear-auth-prompt' })
  }
  const cancelAuth = () => {
    if (authPrompt) sendMessage({ type: 'ai_auth_response', id: authPrompt.id, cancelled: true })
    sendMessage({ type: 'ai_auth_cancel' })
    dispatch({ type: 'clear-auth-prompt' })
  }

  return (
    <>
      {open && createPortal(
        <div className="ai-drawer-scrim" role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
          <aside ref={drawerRef} className="ai-drawer" role="dialog" aria-modal="true" aria-labelledby="ai-settings-title" tabIndex={-1}>
            <header className="ai-drawer-head">
              <div className="ai-drawer-title">
                <span className="ai-drawer-icon"><Icon name="sliders" size={16} /></span>
                <div>
                  <h3 id="ai-settings-title">AI settings</h3>
                  <p>Model, provider and sign-in</p>
                </div>
              </div>
              <button type="button" className="icon-btn" aria-label="Close AI settings" title="Close" onClick={onClose}>
                <Icon name="close" size={17} />
              </button>
            </header>

            <div className="ai-drawer-body">
              <section className="ai-settings-section">
                <h4 className="ai-settings-heading">Workspace setup</h4>
                <div className="ai-mode-grid" role="radiogroup" aria-label="AI setup mode">
                  {[
                    ['pi', 'Use my pi setup', 'Reuse credentials in ~/.pi/agent'],
                    ['managed', 'Mintplate-managed', 'Isolated sign-ins and custom endpoints'],
                  ].map(([value, title, help]) => (
                    <button key={value} type="button" role="radio" aria-checked={choice.source === value}
                      className={`ai-mode-card${choice.source === value ? ' is-active' : ''}`}
                      onClick={() => updateChoice({ source: value })}>
                      <strong>{title}</strong>
                      <small>{help}</small>
                    </button>
                  ))}
                </div>
                <p className="ai-settings-help">{choice.source === 'pi'
                  ? 'Uses your existing ~/.pi/agent setup. Provider credentials stay there.'
                  : 'Sign-ins and custom providers are isolated in Mintplate’s private pi directory.'}</p>

                <label className="ai-field"><span>Provider</span>
                  <select aria-label="AI provider" value={choice.provider} onChange={(event) => {
                    const provider = event.target.value
                    updateChoice({ provider, model: models.find((item) => item.provider === provider)?.id || '' })
                  }}>
                    {!providerOptions.length && <option value="">No providers available</option>}
                    {providerOptions.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
                  </select>
                </label>
                <label className="ai-field"><span>Model</span>
                  <select aria-label="AI model" value={modelValue} onChange={(event) => {
                    const [provider, ...parts] = event.target.value.split('::')
                    updateChoice({ provider, model: parts.join('::') })
                  }}>
                    {!availableModels.length && <option value="">No models available</option>}
                    {availableModels.map((model) => <option key={`${model.provider}::${model.id}`} value={`${model.provider}::${model.id}`}>
                      {model.name || model.id}
                    </option>)}
                  </select>
                </label>
                <label className="ai-field"><span>Thinking level</span>
                  <select value={choice.thinking} onChange={(event) => updateChoice({ thinking: event.target.value })}>
                    {THINKING_LEVELS.map((level) => <option key={level} value={level}>{level[0].toUpperCase() + level.slice(1)}</option>)}
                  </select>
                </label>
                <button type="button" className="btn btn-primary ai-apply-btn" disabled={Boolean(status?.busy)} onClick={saveConfig}>
                  <Icon name="check" size={15} /><span>Apply model settings</span>
                </button>
              </section>

              <section className="ai-settings-section">
                <div className="ai-section-head">
                  <h4 className="ai-settings-heading">Providers</h4>
                  <span>{choice.source === 'managed' ? 'Mintplate-managed' : 'Pi setup'}</span>
                </div>
                {!configuredProviders.length && !customProviders.length && <p className="ai-settings-help">No providers configured yet.</p>}
                {configuredProviders.map((provider) => <div className="ai-provider-row" key={provider.id}>
                  <span className="ai-provider-name">{provider.name}</span>
                  <span className="ai-provider-status">{provider.status}</span>
                  {choice.source === 'managed'
                    ? <button type="button" className="btn btn-sm" disabled={Boolean(status?.busy)} onClick={() => signOut(provider)}>Sign out</button>
                    : <span className="ai-provider-status">Pi setup</span>}
                </div>)}
                {choice.source === 'managed' ? <>
                  {customProviders.map((provider) => <div className="ai-provider-row" key={`custom-${provider.id}`}>
                    <span className="ai-provider-name">{provider.name}</span>
                    <span className="ai-provider-status">Custom{provider.has_key ? ' · key set' : ''}</span>
                    <button type="button" className="btn btn-sm" disabled={Boolean(status?.busy)} onClick={() => setCustom(provider)}>Edit</button>
                  </div>)}
                  <div className="ai-provider-actions">
                    <button type="button" className="btn btn-sm" disabled={Boolean(status?.busy) || !providers.some((p) => p.methods?.includes('oauth'))}
                      onClick={() => { setAuthType('oauth'); setAuthProvider(providers.find((p) => p.methods?.includes('oauth'))?.id || '') }}>Sign in</button>
                    <button type="button" className="btn btn-sm" disabled={Boolean(status?.busy) || !providers.some((p) => p.methods?.includes('api_key'))}
                      onClick={() => { setAuthType('api_key'); setAuthProvider(providers.find((p) => p.methods?.includes('api_key'))?.id || '') }}>API key</button>
                    <button type="button" className="btn btn-sm" disabled={Boolean(status?.busy)} onClick={() => setCustom(null)}>Custom endpoint</button>
                  </div>
                  {authType && <div className="ai-auth-picker">
                    <label className="ai-field"><span>{authType === 'oauth' ? 'Subscription sign-in' : 'Provider API key'}</span>
                      <select value={authProvider} onChange={(event) => setAuthProvider(event.target.value)}>
                        {authProviders.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}{provider.subscription ? ' (subscription)' : ''}</option>)}
                      </select>
                    </label>
                    <div className="ai-provider-actions">
                      <button type="button" className="btn btn-sm btn-primary" disabled={Boolean(status?.busy) || !authProvider} onClick={startAuth}>Continue</button>
                      <button type="button" className="btn btn-sm" onClick={() => setAuthType('')}>Cancel</button>
                    </div>
                  </div>}
                </> : <p className="ai-settings-help">Sign in and sign out are managed from your existing pi setup.</p>}
                {notice && <p className="ai-settings-notice" role="status" aria-live="polite">{notice}</p>}
              </section>

              <p className="ai-settings-note"><Icon name="info" size={14} /><span>Credentials stay in Pi’s own storage and are never added to chat history.</span></p>
            </div>
          </aside>
        </div>, document.body)}
      {status?.auth_busy && !authPrompt && <AuthWaitDialog notices={authNotices} onCancel={cancelAuth} />}
      {authPrompt && <AuthPromptDialog key={authPrompt.id} prompt={authPrompt.prompt} notices={authNotices}
        onSubmit={submitAuth} onCancel={cancelAuth} />}
      {custom !== undefined && <CustomProviderDialog provider={custom} result={customResult} detection={detection}
        sendMessage={sendMessage} dispatch={dispatch} onClose={closeCustom} />}
    </>
  )
}

function TokenList({ tokens }) {
  return tokens.map((token, index) => {
    if (token.type === 'code') return <code key={index}>{token.text}</code>
    if (token.type === 'strong') return <strong key={index}><TokenList tokens={token.children} /></strong>
    if (token.type === 'em') return <em key={index}><TokenList tokens={token.children} /></em>
    if (token.type === 'link') return <a key={index} href={token.url} target="_blank" rel="noreferrer noopener">{token.text}</a>
    return token.text
  })
}

function Inline({ text }) {
  const tokens = useMemo(() => inlineTokens(text), [text])
  return <TokenList tokens={tokens} />
}

function Markdown({ text, onOpenCode, streaming = false }) {
  const blocks = useMemo(() => markdownBlocks(text), [text])
  return (
    <div className={`ai-md${streaming ? ' is-streaming' : ''}`}>
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          const Tag = ['h3', 'h4', 'h5'][Math.min(block.level, 3) - 1] || 'h4'
          return <Tag key={index} className="ai-md-heading"><Inline text={block.text} /></Tag>
        }
        if (block.type === 'paragraph') {
          return <p key={index}><Inline text={block.text} /></p>
        }
        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul'
          return <List key={index}>{block.items.map((item, itemIndex) =>
            <li key={itemIndex}><Inline text={item} /></li>)}</List>
        }
        if (block.type === 'quote') {
          return <blockquote key={index}><Inline text={block.text} /></blockquote>
        }
        if (block.type === 'hr') return <hr key={index} className="ai-md-hr" />
        return (
          <div key={index} className="ai-code-hidden">
            <span className="ai-code-hidden-icon"><Icon name="code" size={15} /></span>
            <div className="ai-code-hidden-copy">
              <strong>Code hidden in AI view</strong>
              <small>The shared file always holds the latest code — open Code to inspect it.</small>
            </div>
            <button type="button" className="ai-code-hidden-btn" onClick={onOpenCode}>
              <span>Open Code</span><Icon name="arrowRight" size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

function ToolRow({ message }) {
  const info = toolInfo(message)
  return (
    <div className={`ai-tool is-${info.state}`} title={info.summary || info.label}>
      <span className="ai-tool-icon"><Icon name={info.icon} size={14} /></span>
      <span className="ai-tool-copy">
        <span className="ai-tool-label">{info.label}</span>
        {info.summary && <span className="ai-tool-summary">{info.summary}</span>}
      </span>
      <span className="ai-tool-state" aria-label={info.state}>
        {info.state === 'running' ? <span className="ai-spinner" /> : <Icon name={info.state === 'error' ? 'alert' : 'check'} size={14} />}
      </span>
    </div>
  )
}

function AssistantTurn({ turn, live, onOpenCode }) {
  const items = turn.items
  const lastItem = items[items.length - 1]
  const showDots = live && (lastItem?.role !== 'tool') && !(lastItem?.role === 'assistant' && lastItem.text)
  return (
    <div className="ai-turn ai-turn-ai">
      <div className="ai-avatar" aria-hidden="true"><Icon name="sparkles" size={15} /></div>
      <div className="ai-turn-body">
        <div className="ai-turn-name">Orca AI</div>
        {items.map((item, index) => {
          if (item.role === 'tool') return <ToolRow key={`tool-${item.callId || index}`} message={item} />
          const streaming = live && index === items.length - 1
          return (
            <div key={`assistant-${item.id || index}-${index}`} className="ai-assistant-piece">
              {item.thinking && (
                <details className="ai-think">
                  <summary>
                    <Icon name="sparkles" size={13} />
                    <span>Thinking process</span>
                    <Icon name="chevron" size={14} className="ai-think-chev" />
                  </summary>
                  <div className="ai-think-body"><Inline text={item.thinking} /></div>
                </details>
              )}
              {item.text && (
                <div className="ai-bubble">
                  <Markdown text={item.text} onOpenCode={onOpenCode} streaming={streaming} />
                </div>
              )}
            </div>
          )
        })}
        {showDots && <div className="ai-typing" aria-label="Orca AI is thinking"><span /><span /><span /></div>}
      </div>
    </div>
  )
}

function SetupHero({ status, setupState, onSetup }) {
  const installing = setupState === 'installing'
  const heading = !status ? 'Checking AI setup'
    : installing ? 'Setting up the AI runtime'
      : setupState === 'error' ? 'AI setup needs attention'
        : 'Meet your AI CAD copilot'
  const copy = status?.message || (!status
    ? 'Looking for Node.js and the pi coding agent.'
    : installing ? 'Installing Node.js and the pi coding agent.'
      : setupState === 'error' ? 'Setup did not finish. Try again to retry the installation.'
        : 'Install the pi coding agent to design and refine OpenSCAD models from a conversation.')
  const button = !status ? 'Please wait'
    : installing ? 'Setting up…'
      : setupState === 'error' ? 'Retry setup' : 'Install pi agent'
  const pct = typeof status?.progress === 'number' ? Math.max(0, Math.min(1, status.progress)) : null
  const showProgress = installing && pct !== null
  return (
    <div className={`ai-setup-hero${setupState === 'error' ? ' is-error' : ''}`}>
      <div className={`ai-hero-orb${installing ? ' is-pulsing' : ''}`}><Icon name="sparkles" size={30} /></div>
      <h3>{heading}</h3>
      <p>{copy}</p>
      {showProgress && (
        <div className="ai-setup-progress" role="progressbar" aria-label="AI setup progress" aria-valuemin="0" aria-valuemax="100"
          aria-valuenow={Math.round(pct * 100)}>
          <span style={{ width: `${pct * 100}%` }} />
        </div>
      )}
      {showProgress && <small className="ai-setup-pct">{Math.round(pct * 100)}% complete</small>}
      <button type="button" className="btn btn-primary ai-setup-btn" disabled={!status || installing} onClick={onSetup}>
        <Icon name={setupState === 'error' ? 'reset' : 'download'} size={15} /><span>{button}</span>
      </button>
      <p className="ai-setup-note">Renders locally with OpenSCAD · your designs stay on this computer</p>
    </div>
  )
}

export function AiPanel({ state, dispatch, code, tabId, tabs, activeTabId, onSelectTab, draftRef, configChoice, onConfigChoice, onRevert, onRender, onOpenCode, sendMessage }) {
  const [prompt, setPrompt] = useState(() => draftRef?.current || '')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const nextId = useRef(1)
  const transcript = useRef(null)
  const promptRef = useRef(null)
  const stickBottom = useRef(true)
  const status = state.status
  const setupState = status?.state
  const ready = setupState === 'ready'
  const running = Boolean(state.activeId)
  const busy = running || Boolean(status?.busy)
  const turns = useMemo(() => conversationTurns(state.messages), [state.messages])
  const busyTabId = running ? state.tabId : null
  const runTab = state.tabId ? tabs.find((tab) => tab.id === state.tabId) : null
  const config = status?.config || {}
  const modelEntry = (status?.models || []).find((model) => model.provider === config.provider && model.id === config.model)
  const modelLabel = modelEntry?.name || config.model || config.provider || 'Choose model'
  const lastRunningTool = useMemo(() => {
    for (let i = state.messages.length - 1; i >= 0; i -= 1) {
      const message = state.messages[i]
      if (message.role === 'user') break
      if (message.role === 'tool' && message.phase !== 'end') return message
    }
    return null
  }, [state.messages])
  const liveText = running
    ? (lastRunningTool ? `${toolInfo(lastRunningTool).label}…` : 'Orca AI is thinking…')
    : status?.busy ? (status.auth_busy ? 'Completing provider sign-in…' : 'Applying AI settings…')
      : state.changed ? `Changes ready in ${runTab?.name || 'the shared file'} — review in Code.` : ''
  const statusTone = !status ? 'idle'
    : setupState === 'error' ? 'bad'
      : setupState === 'installing' ? 'busy'
        : setupState === 'missing' ? 'idle'
          : running || status.busy ? 'busy' : 'ok'
  const statusLabel = !status ? 'Checking setup'
    : setupState === 'installing' ? `Setting up${typeof status.progress === 'number' ? ` ${Math.round(status.progress * 100)}%` : ''}`
      : setupState === 'error' ? 'Setup failed'
        : setupState === 'missing' ? 'Setup needed'
          : running ? 'Working'
            : status.auth_busy ? 'Signing in…'
              : status.busy ? 'Applying…' : 'Ready'

  useEffect(() => {
    const el = transcript.current
    if (el && stickBottom.current) el.scrollTop = el.scrollHeight
  }, [state.messages])

  useEffect(() => {
    const el = promptRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`
  }, [prompt])

  const changePrompt = (text) => {
    if (draftRef) draftRef.current = text
    setPrompt(text)
  }

  const scrollToLatest = useCallback((smooth = false) => {
    const el = transcript.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    stickBottom.current = true
    setAtBottom(true)
  }, [])

  const sendPrompt = () => {
    const text = prompt.trim()
    if (!text || !ready || busy) return
    const id = `orcad-ai-${Date.now()}-${nextId.current++}`
    changePrompt('')
    stickBottom.current = true
    setAtBottom(true)
    dispatch({ type: 'prompt', id, text, code, tabId })
    if (!sendMessage({ type: 'ai_prompt', id, text, code })) {
      dispatch({ type: 'done', id, ok: false, error: 'Could not reach the plugin.' })
    }
  }

  const startSetup = () => sendMessage({ type: 'ai_setup' })
  const stop = () => {
    if (state.activeId) sendMessage({ type: 'ai_abort', id: state.activeId })
  }
  const newChat = () => {
    sendMessage({ type: 'ai_reset' })
    dispatch({ type: 'new-chat' })
    changePrompt('')
    stickBottom.current = true
    setAtBottom(true)
    requestAnimationFrame(() => promptRef.current?.focus())
  }
  const revert = () => {
    if (typeof state.beforeCode !== 'string') return
    if (!onRevert(state.beforeCode)) return
    dispatch({ type: 'revert' })
    onRender()
  }
  const useSuggestion = (suggestion) => {
    if (!ready || busy) return
    changePrompt(suggestion.prompt)
    requestAnimationFrame(() => {
      const el = promptRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(suggestion.prompt.length, suggestion.prompt.length)
    })
  }

  return (
    <section className="panel ai-workspace" id="ai-workspace" aria-label="AI OpenSCAD assistant">
      <header className="ai-header">
        <div className="ai-identity">
          <span className="ai-orb" aria-hidden="true"><Icon name="sparkles" size={19} /></span>
          <div className="ai-identity-copy">
            <h2>Orca AI</h2>
            <div className="ai-sub">
              <span className={`ai-status-dot is-${statusTone}`} aria-hidden="true" />
              <span>{statusLabel}</span>
              <span className="ai-sub-sep" aria-hidden="true">·</span>
              <span className="ai-sub-tag">OpenSCAD copilot</span>
            </div>
          </div>
        </div>
        <div className="ai-head-actions">
          {state.changed && (
            <>
              <button type="button" className="btn btn-sm ai-review-btn" onClick={onOpenCode}
                title="Review the shared code in the Code tab">
                <Icon name="code" size={14} /><span>Review</span>
              </button>
              <button type="button" className="btn btn-sm" onClick={revert} disabled={busy}
                title="Undo the AI’s changes to the shared file">
                <Icon name="reset" size={14} /><span>Revert</span>
              </button>
            </>
          )}
          {running
            ? <button type="button" className="btn btn-sm ai-stop-btn" onClick={stop} title="Stop the current AI run">
              <Icon name="stop" size={13} /><span>Stop</span>
            </button>
            : <button type="button" className="btn btn-sm" onClick={newChat} disabled={!ready || busy}
              title="Start a fresh conversation">
              <Icon name="plus" size={14} /><span>New chat</span>
            </button>}
          <button type="button" className="ai-model-pill" onClick={() => setSettingsOpen(true)}
            title={`AI settings — ${config.provider || 'provider'} / ${config.model || 'model'}`}
            aria-haspopup="dialog">
            <Icon name="settings" size={14} />
            <span>{modelLabel}</span>
          </button>
        </div>
      </header>

      <div className="ai-filebar">
        <span className="ai-filebar-label" title="Orca AI edits the same files as the Code tab">
          <Icon name="code" size={13} /><span>Shared code</span>
        </span>
        <div className="ai-file-chips" role="tablist" aria-label="Open code files">
          {tabs.map((tab) => (
            <button key={tab.id} type="button" role="tab" aria-selected={tab.id === activeTabId}
              className={`ai-file-chip${tab.id === activeTabId ? ' is-active' : ''}`}
              title={`${tab.name}${tab.id === busyTabId ? ' — AI is editing this file' : ''}`}
              onClick={() => onSelectTab(tab.id)}>
              {tab.id === busyTabId && <span className="ai-file-chip-busy" aria-label="AI is editing" />}
              <span className="ai-file-chip-name">{tab.name}</span>
            </button>
          ))}
        </div>
        <button type="button" className="ai-open-code" onClick={onOpenCode} title="Open the shared file in the Code tab">
          <span>Code</span><Icon name="arrowRight" size={13} />
        </button>
      </div>

      {!ready ? (
        <>
          <div className="ai-chat-wrap">
            <div className="ai-chat is-setup" ref={transcript}>
              <SetupHero status={status} setupState={setupState} onSetup={startSetup} />
            </div>
          </div>
          <div className="ai-live" aria-hidden="true" />
        </>
      ) : (
        <div className="ai-chat-wrap">
          <div className={`ai-chat${turns.length ? '' : ' is-empty'}`} ref={transcript} role="log"
            aria-label="AI conversation" aria-live="off"
            onScroll={(event) => {
              const el = event.currentTarget
              const near = el.scrollHeight - el.scrollTop - el.clientHeight < 110
              stickBottom.current = near
              setAtBottom(near)
            }}>
            {!turns.length && (
              <div className="ai-hero">
                <div className="ai-hero-orb"><Icon name="sparkles" size={30} /></div>
                <h3>What should we build?</h3>
                <p>Describe a model or a change. Orca AI edits your shared OpenSCAD file, renders it locally, and iterates until it builds cleanly.</p>
                <div className="ai-suggestions" aria-label="Prompt ideas">
                  {AI_SUGGESTIONS.map((suggestion) => (
                    <button key={suggestion.title} type="button" className="ai-suggestion"
                      disabled={busy} onClick={() => useSuggestion(suggestion)}>
                      <span className="ai-suggestion-icon"><Icon name={suggestion.icon} size={15} /></span>
                      <span className="ai-suggestion-copy">
                        <strong>{suggestion.title}</strong>
                        <small>{suggestion.description}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {turns.map((turn, index) => {
              if (turn.kind === 'user') {
                return (
                  <div key={`user-${turn.id || index}`} className="ai-turn ai-turn-user">
                    <div className="ai-user-bubble"><Inline text={turn.message.text} /></div>
                  </div>
                )
              }
              if (turn.kind === 'error') {
                return (
                  <div key={`error-${turn.id || index}`} className="ai-turn ai-turn-error">
                    <div className="ai-error-bubble" role="alert">
                      <Icon name="alert" size={15} />
                      <span>{turn.message.text}</span>
                    </div>
                  </div>
                )
              }
              return <AssistantTurn key={`assistant-${turn.id || index}`} turn={turn}
                live={running && index === turns.length - 1} onOpenCode={onOpenCode} />
            })}
          </div>
          {!atBottom && turns.length > 0 && (
            <button type="button" className="ai-jump" onClick={() => scrollToLatest(true)} aria-label="Jump to latest message">
              <span>Latest</span><Icon name="chevron" size={14} />
            </button>
          )}
        </div>
      )}

      {ready && (
        <div className={`ai-live${running || status?.busy ? ' is-busy' : state.changed ? ' is-changed' : ''}`}
          role="status" aria-live="polite">
          {(running || status?.busy) && <span className="ai-live-spinner" aria-hidden="true" />}
          {!running && !status?.busy && state.changed && <Icon name="check" size={13} />}
          <span>{liveText}</span>
        </div>
      )}

      <form className={`ai-composer${!ready ? ' is-disabled' : ''}`}
        onSubmit={(event) => { event.preventDefault(); sendPrompt() }}>
        <div className="ai-composer-box">
          <label className="sr-only" htmlFor="ai-prompt-input">Message Orca AI</label>
          <textarea id="ai-prompt-input" ref={promptRef} value={prompt} rows="1"
            placeholder={ready ? 'Describe a model or a change…' : setupState === 'installing' ? 'Setting up AI…' : 'Finish setup to start chatting'}
            disabled={!ready || busy}
            onChange={(event) => changePrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                sendPrompt()
              }
            }} />
          <div className="ai-composer-foot">
            <span className="ai-composer-hint">Enter to send · Shift+Enter for a new line</span>
            {running ? (
              <button type="button" className="ai-send is-stop" onClick={stop}>
                <Icon name="stop" size={13} /><span>Stop</span>
              </button>
            ) : (
              <button type="submit" className="ai-send" disabled={!ready || busy || !prompt.trim()}>
                <Icon name="send" size={15} /><span>Send</span>
              </button>
            )}
          </div>
        </div>
        <p className="ai-footnote">Orca AI edits the shared OpenSCAD file directly. Generated code can be unsafe — review it in Code before rendering or printing.</p>
      </form>

      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} status={status}
        configChoice={configChoice} onConfigChoice={onConfigChoice} sendMessage={sendMessage}
        state={state} dispatch={dispatch} />
    </section>
  )
}
