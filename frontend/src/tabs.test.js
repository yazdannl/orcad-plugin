import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_TABS, closeTab, openTab, renameTab, replaceTabCode, savedTabs, setTabCode, setTabVar, uniqueName } from './tabs.js'

const fallback = { name: 'Example', code: 'cube(1);' }
const tab = (id, name = id, code = '', vars = {}) => ({ id, name, code, vars })

test('settings from before tabs become one tab holding the saved code', () => {
  const { tabs, activeId } = savedTabs({ code: 'sphere(2);' }, fallback)
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].code, 'sphere(2);')
  assert.equal(tabs[0].name, 'model')
  assert.equal(activeId, tabs[0].id)
})

test('empty settings open the fallback example', () => {
  const { tabs } = savedTabs({}, fallback)
  assert.deepEqual(tabs.map(({ name, code }) => ({ name, code })), [fallback])
  assert.equal(savedTabs({ code: '   ' }, fallback).tabs[0].code, 'cube(1);')
})

test('saved tabs are validated and the active tab restored', () => {
  const saved = {
    tabs: [tab('a', 'One', 'a();'), null, { id: 'b', name: 'Two' }, tab('a', 'Dup'), tab('c', 'one', 'c();'), tab('', 'x')],
    activeTab: 'c',
    code: 'ignored();',
  }
  const { tabs, activeId } = savedTabs(saved, fallback)
  assert.deepEqual(tabs, [tab('a', 'One', 'a();'), tab('c', 'one 2', 'c();')])
  assert.equal(activeId, 'c')
  assert.equal(savedTabs({ tabs: [tab('a')], activeTab: 'gone' }, fallback).activeId, 'a')
})

test('saved tabs are capped', () => {
  const many = Array.from({ length: MAX_TABS + 5 }, (_, i) => tab(`t${i}`))
  assert.equal(savedTabs({ tabs: many }, fallback).tabs.length, MAX_TABS)
})

test('names are made unique, ignoring case', () => {
  const tabs = [tab('a', 'Untitled'), tab('b', 'untitled 2')]
  assert.equal(uniqueName(tabs, ''), 'Untitled 3')
  assert.equal(uniqueName(tabs, '  Bin  '), 'Bin')
  assert.equal(uniqueName(tabs, 'Untitled', 'a'), 'Untitled')
  assert.equal(uniqueName([tab('a', 'x'.repeat(60))], 'x'.repeat(80)).length, 60)
})

test('opening a tab activates it, up to the limit', () => {
  const opened = openTab([tab('a', 'Untitled')], { code: 'x();' }, 'b')
  assert.deepEqual(opened, { tabs: [tab('a', 'Untitled'), tab('b', 'Untitled 2', 'x();')], activeId: 'b' })
  const full = Array.from({ length: MAX_TABS }, (_, i) => tab(`t${i}`))
  assert.equal(openTab(full, {}), null)
})

test('closing the active tab activates a neighbour; the last tab stays', () => {
  const tabs = [tab('a'), tab('b'), tab('c')]
  assert.deepEqual(closeTab(tabs, 'b', 'b'), { tabs: [tab('a'), tab('c')], activeId: 'c' })
  assert.deepEqual(closeTab(tabs, 'c', 'c'), { tabs: [tab('a'), tab('b')], activeId: 'b' })
  assert.deepEqual(closeTab(tabs, 'a', 'c'), { tabs: [tab('a'), tab('b')], activeId: 'a' })
  assert.deepEqual(closeTab([tab('a')], 'a', 'a'), { tabs: [tab('a')], activeId: 'a' })
  assert.deepEqual(closeTab(tabs, 'a', 'zzz'), { tabs, activeId: 'a' })
})

test('code changes touch only their own tab', () => {
  const tabs = [tab('a', 'a', '1'), tab('b', 'b', '2')]
  const next = setTabCode(tabs, 'b', '3')
  assert.equal(next[0], tabs[0])
  assert.equal(next[1].code, '3')
  assert.deepEqual(setTabCode(tabs, 'gone', '9'), tabs)
})

test('renaming keeps names unique and ignores blank names', () => {
  const tabs = [tab('a', 'Bin'), tab('b', 'Lid')]
  assert.equal(renameTab(tabs, 'b', 'bin')[1].name, 'bin 2')
  assert.equal(renameTab(tabs, 'b', '   '), tabs)
})

test('saved overrides are kept and junk is dropped', () => {
  const saved = { tabs: [
    tab('a', 'A', 'w = 1;', { open_w: '3 * in' }),
    tab('b', 'B', '', { 'bad name': '1', ok: 'x\ny', n: 5, $fn: '64', blank: '  ' }),
    { id: 'c', name: 'C', code: '' },
    { id: 'd', name: 'D', code: '', vars: 'nope' },
  ] }
  const { tabs } = savedTabs(saved, fallback)
  assert.deepEqual(tabs.map((t) => t.vars), [{ open_w: '3 * in' }, { $fn: '64' }, {}, {}])
})

test('setting an override, and clearing it with a blank value', () => {
  const tabs = [tab('a'), tab('b')]
  const set = setTabVar(tabs, 'a', 'w', '3')
  assert.deepEqual(set[0].vars, { w: '3' })
  assert.equal(set[1], tabs[1])
  assert.deepEqual(setTabVar(set, 'a', 'w', '  ')[0].vars, {})
  assert.equal(setTabVar(tabs, 'a', 'w', 'x'.repeat(2001)), tabs)
  assert.equal(setTabVar(tabs, 'a', 'w;x', '1'), tabs)
  assert.equal(setTabVar(tabs, 'a', 'w', '1\n2'), tabs)
})

test('replacing the code drops overrides for variables that are gone; editing does not', () => {
  const tabs = [tab('a', 'a', 'w = 1;', { w: '5', gone: '1' })]
  assert.deepEqual(replaceTabCode(tabs, 'a', 'w = 1;\nh = 2;')[0], tab('a', 'a', 'w = 1;\nh = 2;', { w: '5' }))
  assert.deepEqual(setTabCode(tabs, 'a', 'w = 1;\nh = 2;')[0].vars, { w: '5', gone: '1' })
})

test('opened tabs start with no overrides', () => {
  assert.deepEqual(openTab([], { code: 'x = 1;' }, 'n').tabs[0].vars, {})
})

test('replacing with code the parser cannot finish keeps every override', () => {
  const tabs = [tab('a', 'a', 'w = 1;', { w: '5', h: '6' })]
  assert.deepEqual(replaceTabCode(tabs, 'a', 'w = 1;\ncube([1,2,3);\nh = 2;')[0].vars, { w: '5', h: '6' })
})
