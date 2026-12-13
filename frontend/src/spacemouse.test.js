import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bridge } from './bridge.js'
import { mountSpaceMouse } from './spacemouse.js'

function setup(t, available = true, initial = []) {
  const saved = new Map(initial)
  const messages = [], enabledChanges = [], projectionChanges = []
  let sendOK = true
  let listener, tick
  let orthographic = false
  function element() {
    return { style: {}, children: [], events: new Map(),
      appendChild(child) { this.children.push(child); return child },
      append(...children) { this.children.push(...children) },
      addEventListener(name, fn) { this.events.set(name, fn) },
      removeEventListener(name) { this.events.delete(name) },
      setAttribute(name, value) { this[name] = value },
      getAttribute(name) { return this[name] },
      remove() { this.removed = true } }
  }
  const el = element(), canvas = element(), win = element(), doc = element()
  Object.assign(doc, { hidden: false, hasFocus: () => true, createElement: element, createTextNode: x => x })
  const restore = []
  const replace = (obj, key, value) => {
    const old = Object.getOwnPropertyDescriptor(obj, key)
    Object.defineProperty(obj, key, { configurable: true, writable: true, value })
    restore.push(() => old ? Object.defineProperty(obj, key, old) : delete obj[key])
  }
  replace(globalThis, 'window', win)
  replace(globalThis, 'document', doc)
  replace(globalThis, 'localStorage', { getItem: k => saved.get(k) ?? null, setItem: (k,v) => saved.set(k,v) })
  replace(globalThis, 'setInterval', fn => { tick = fn; return 1 })
  replace(globalThis, 'clearInterval', () => { tick = undefined })
  replace(bridge, 'available', available)
  replace(bridge, 'send', msg => { messages.push(msg.type); return sendOK })
  replace(bridge, 'subscribe', fn => { listener = fn; return () => { listener = undefined } })
  const dispose = mountSpaceMouse({ el, canvas,
    onEnabledChange: enabled => enabledChanges.push(enabled),
    getOrthographic: () => orthographic,
    onProjectionChange: next => { projectionChanges.push(next); orthographic = next } })
  let disposed = false
  const cleanup = () => { if (!disposed) { disposed = true; dispose() } }
  t.after(() => { try { cleanup() } finally { restore.reverse().forEach(fn => fn()) } })
  const gear = el.children[0], panel = el.children[1]
  const smButton = () => panel?.children.find(c => /^SpaceMouse:/.test(c.textContent || ''))
  const projButton = () => panel?.children.find(c => ['Perspective', 'Orthographic'].includes(c.textContent))
  return { el, canvas, win, doc, saved, messages, enabledChanges, projectionChanges, gear, panel, smButton, projButton,
    failSend: () => { sendOK = false }, dispose: cleanup, poll: () => tick?.(), reply: msg => listener?.(msg), active: () => Boolean(tick || listener) }
}

test('no host bridge leaves the viewport untouched', t => {
  const s = setup(t, false)
  assert.equal(s.el.children.length, 0)
  assert.equal(s.active(), false)
  assert.deepEqual(s.messages, [])
})

test('polling is opt-in and stops on pointer leave', t => {
  const s = setup(t)
  s.poll()
  assert.deepEqual(s.messages, [])
  s.smButton().onclick()
  s.poll()
  s.poll()
  assert.deepEqual(s.messages, ['spacemouse_poll'])
  s.el.events.get('pointerleave')()
  s.poll()
  assert.deepEqual(s.messages, ['spacemouse_poll', 'spacemouse_stop'])
})

test('device error disables polling', t => {
  const s = setup(t)
  const button = s.smButton()
  button.onclick()
  s.poll()
  s.reply({ type: 'spacemouse_sample', ok: false, error: 'disconnected' })
  s.poll()
  assert.deepEqual(s.messages, ['spacemouse_poll', 'spacemouse_stop'])
  assert.equal(button.textContent, "SpaceMouse: OFF (error)")
  assert.match(button.title, /disconnected/)
  assert.equal(button.getAttribute('aria-checked'), 'false')
})

test('disposal removes listeners, controls and polling', t => {
  const s = setup(t)
  s.dispose()
  assert.equal(s.active(), false)
  for (const target of [s.el, s.canvas, s.win, s.doc]) assert.equal(target.events.size, 0)
  assert.ok(s.el.children.every(child => child.removed))
})

test('axis inversion and sensitivity are saved and reset', t => {
  const s = setup(t)
  const panel = s.panel
  const checkbox = panel.children[4].children[0]
  checkbox.checked = true
  checkbox.onchange()
  const slider = panel.children[11]
  slider.value = '2.5'
  slider.oninput()
  const config = () => JSON.parse(s.saved.get('orcad.spacemouse.config.v3'))
  assert.deepEqual(config(), { reverse: [true,false,false,false,false,false], speed: 2.5 })
  panel.children[12].onclick()
  assert.deepEqual(config(), { reverse: [false,false,false,false,false,false], speed: 1 })
})


test('legacy settings migrate without changing the old storage entry', t => {
  const legacy = JSON.stringify({ reverse: [true,false,true,false,true,true], speed: 2.5 })
  const s = setup(t, true, [['orcad.spacemouse.config.v2', legacy]])
  const panel = s.panel
  const checks = panel.children.slice(4, 10).map(label => label.children[0])
  assert.deepEqual(checks.map(cb => cb.checked), [true,false,true,false,false,true])
  assert.equal(panel.children[11].value, '2.5')
  checks[0].onchange()
  assert.deepEqual(JSON.parse(s.saved.get('orcad.spacemouse.config.v3')), { reverse: [true,false,true,false,false,true], speed: 2.5 })
  assert.equal(s.saved.get('orcad.spacemouse.config.v2'), legacy)
})

test('new settings take precedence over legacy settings without reinverting the fifth axis', t => {
  const s = setup(t, true, [
    ['orcad.spacemouse.config.v2', JSON.stringify({ reverse: [false,false,false,false,true,false], speed: 1 })],
    ['orcad.spacemouse.config.v3', JSON.stringify({ reverse: [false,true,false,false,true,false], speed: 1.7 })],
  ])
  const panel = s.panel
  assert.deepEqual(panel.children.slice(4, 10).map(label => label.children[0].checked), [false,true,false,false,true,false])
  assert.equal(panel.children[11].value, '1.7')
})

test('missing optional hidapi leaves SpaceMouse off until explicit retry', t => {
  const s = setup(t)
  const button = s.smButton()
  button.onclick()
  s.poll()
  s.reply({ type: 'spacemouse_sample', ok: false, error: "ModuleNotFoundError: No module named 'hid'" })
  assert.equal(button.textContent, 'SpaceMouse: OFF (hidapi missing)')
  assert.match(button.title, /README/)
  s.poll(); s.poll()
  assert.deepEqual(s.messages, ['spacemouse_poll', 'spacemouse_stop'])
  button.onclick()
  s.poll()
  assert.equal(s.messages.at(-1), 'spacemouse_poll')
})


test('activation changes are opt-in and focus loss does not disable', t => {
  const s = setup(t)
  assert.deepEqual(s.enabledChanges, [])
  assert.equal(s.smButton().getAttribute('role'), 'switch')
  assert.equal(s.smButton().getAttribute('aria-checked'), 'false')
  s.smButton().onclick()
  assert.deepEqual(s.enabledChanges, [true])
  assert.equal(s.smButton().getAttribute('aria-checked'), 'true')
  s.el.events.get('pointerleave')()
  s.win.events.get('blur')()
  assert.deepEqual(s.enabledChanges, [true])
  assert.equal(s.smButton().getAttribute('aria-checked'), 'true')
  s.smButton().onclick()
  assert.deepEqual(s.enabledChanges, [true, false])
  assert.equal(s.smButton().getAttribute('aria-checked'), 'false')
})

test('projection defaults to perspective and toggles from the gear panel', t => {
  const s = setup(t)
  const proj = s.projButton()
  assert.equal(proj.textContent, 'Perspective')
  assert.equal(proj.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(s.projectionChanges, [])
  proj.onclick()
  assert.deepEqual(s.projectionChanges, [true])
  assert.equal(proj.textContent, 'Orthographic')
  assert.equal(proj.getAttribute('aria-pressed'), 'true')
  proj.onclick()
  assert.deepEqual(s.projectionChanges, [true, false])
  assert.equal(proj.textContent, 'Perspective')
  assert.equal(proj.getAttribute('aria-pressed'), 'false')
})

test('gear button opens and closes the settings panel', t => {
  const s = setup(t)
  assert.equal(s.gear.getAttribute('aria-label'), 'Viewport and SpaceMouse settings')
  assert.match(s.gear.innerHTML, /<svg/)
  assert.equal(s.gear.getAttribute('aria-expanded'), 'false')
  s.gear.onclick()
  assert.equal(s.panel.style.display, 'block')
  assert.equal(s.gear.getAttribute('aria-expanded'), 'true')
  s.gear.onclick()
  assert.equal(s.panel.style.display, 'none')
  assert.equal(s.gear.getAttribute('aria-expanded'), 'false')
})

test('Escape and outside pointerdown close the panel and sync aria-expanded', t => {
  const s = setup(t)
  s.gear.onclick()
  assert.equal(s.panel.style.display, 'block')
  s.doc.events.get('keydown')({ key: 'Escape' })
  assert.equal(s.panel.style.display, 'none')
  assert.equal(s.gear.getAttribute('aria-expanded'), 'false')
  s.gear.onclick()
  assert.equal(s.gear.getAttribute('aria-expanded'), 'true')
  s.doc.events.get('pointerdown')({ target: {} })
  assert.equal(s.panel.style.display, 'none')
  assert.equal(s.gear.getAttribute('aria-expanded'), 'false')
  s.doc.events.get('keydown')({ key: 'Escape' })
  assert.equal(s.panel.style.display, 'none')
})

test('enabling SpaceMouse does not change projection; disabling restores perspective', t => {
  const s = setup(t)
  s.smButton().onclick()
  assert.deepEqual(s.projectionChanges, [])
  s.projButton().onclick()
  assert.deepEqual(s.projectionChanges, [true])
  s.smButton().onclick()
  assert.deepEqual(s.projectionChanges, [true, false])
  assert.equal(s.projButton().textContent, 'Perspective')
})

test('HID errors restore perspective and retry is explicit', t => {
  const s = setup(t)
  s.smButton().onclick()
  s.projButton().onclick()
  s.poll()
  s.reply({ type: 'spacemouse_sample', ok: false, error: 'disconnected' })
  assert.deepEqual(s.enabledChanges, [true, false])
  assert.deepEqual(s.projectionChanges, [true, false])
  assert.equal(s.projButton().textContent, 'Perspective')
  s.smButton().onclick()
  s.reply({ type: 'spacemouse_sample', ok: false, error: "ModuleNotFoundError: No module named 'hid'" })
  assert.deepEqual(s.enabledChanges, [true, false, true, false])
  assert.deepEqual(s.projectionChanges, [true, false])
})

test('bridge failure restores perspective', t => {
  const s = setup(t)
  s.projButton().onclick()
  s.smButton().onclick()
  s.failSend()
  s.poll()
  assert.deepEqual(s.enabledChanges, [true, false])
  assert.deepEqual(s.projectionChanges, [true, false])
  assert.equal(s.smButton().textContent, 'SpaceMouse: OFF (bridge error)')
  assert.equal(s.smButton().getAttribute('aria-checked'), 'false')
})
