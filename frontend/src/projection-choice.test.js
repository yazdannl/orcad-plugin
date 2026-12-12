import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountProjectionChoice } from './projection-choice.js'

function setup(t) {
  const changes = []
  const button = { style: {}, setAttribute(k, v) { this[k] = v }, remove() { this.removed = true } }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => button } })
  t.after(() => previous ? Object.defineProperty(globalThis, 'document', previous) : delete globalThis.document)
  const choice = mountProjectionChoice({ appendChild() {} }, next => changes.push(next))
  return { button, changes, choice }
}

test('perspective is default; both projections are selectable with SpaceMouse off', t => {
  const { button, changes } = setup(t)
  assert.equal(button.textContent, 'Perspective')
  assert.deepEqual(changes, [])
  button.onclick()
  assert.equal(button.textContent, 'Orthographic')
  button.onclick()
  assert.equal(button.textContent, 'Perspective')
  assert.deepEqual(changes, [true, false])
})

test('enabling SpaceMouse does not change projection; disabling restores perspective', t => {
  const { button, changes, choice } = setup(t)
  choice.onSpaceMouseEnabledChange(true)
  assert.deepEqual(changes, [])
  button.onclick()
  choice.onSpaceMouseEnabledChange(false)
  assert.equal(button.textContent, 'Perspective')
  assert.deepEqual(changes, [true, false])
  button.onclick()
  choice.onSpaceMouseEnabledChange(true)
  assert.equal(button.textContent, 'Orthographic')
  choice.onSpaceMouseEnabledChange(false)
  assert.deepEqual(changes, [true, false, true, false])
  choice.dispose()
  assert.ok(button.removed)
})
