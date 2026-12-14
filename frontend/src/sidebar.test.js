import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN, clampSidebarWidth, clampVarsWidth, resizeVars } from './sidebar.js'

test('the sidebar keeps the default width when nothing is stored', () => {
  assert.equal(clampSidebarWidth(undefined, 1280), SIDEBAR_DEFAULT)
  assert.equal(clampSidebarWidth(Number.NaN, 1280), SIDEBAR_DEFAULT)
})

test('the sidebar stops at its bounds', () => {
  assert.equal(clampSidebarWidth(10, 1600), SIDEBAR_MIN)
  assert.equal(clampSidebarWidth(5000, 1600), SIDEBAR_MAX)
  assert.equal(clampSidebarWidth(480.4, 1600), 480)
})

test('a narrow window caps the sidebar at 60% of it', () => {
  assert.equal(clampSidebarWidth(700, 700), 420)
  assert.equal(clampSidebarWidth(700, 400), SIDEBAR_MIN)
})

test('drawer width stays between 260px and half the preview', () => {
  assert.equal(clampVarsWidth(undefined, 1200), 340)
  assert.equal(clampVarsWidth(100, 1200), 260)
  assert.equal(clampVarsWidth(900, 1200), 600)
  assert.equal(clampVarsWidth(500, 400), 260)
  assert.equal(clampVarsWidth(500, NaN), 500)
})

test('resizing starts from the drawn width, not a stale wider one', () => {
  // stored 600 but the 800px preview only draws 400: dragging right 20px narrows at once
  assert.equal(resizeVars(600, -20, 800), 380)
  assert.equal(resizeVars(300, 40, 1200), 340)
})
