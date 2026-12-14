import assert from 'node:assert/strict'
import test from 'node:test'
import { activeOverrides, kindOf, matchesQuery, overrideBlame, overrideFields, overrideFor, parseVariables, quoteString, stringValue, validOverride, withOverrides } from './variables.js'

const SAMPLE = `$fn = 96;
in = 25.4;

/* [Opening in the panel] */
open_w   = 2.5 * in;    // cutout width
overlap_y = 0.4375 * in; // lap past the cutout, top/bottom (plate 4-7/8" tall)

/* [Plate] */
plate_thick  = 3.0;     // nominal plate thickness (grows automatically if the
                        // box pocket below needs more depth)
corner_r     = 3.0;

/* [Per-saddle overrides] */
// Default to the shared values above; set a number to move one saddle on its own.
rib_x_top   = rib_x;    // top saddle rib centerline (mm, + = right)

/* [What to print] */
part        = "plate";  // "plate" = one-piece cover

/* [Hidden] */
eps = 0.01;

module saddle(w = 3) { inner = w * 2; cube(inner); }
function twice(x) = x * 2;
open_w = 99; // reassigned: first one is shown
`

const byName = (code) => Object.fromEntries(parseVariables(code).variables.map((v) => [v.name, v]))
const names = (code) => parseVariables(code).variables.map((v) => v.name)

test('finds top-level variables in order with sections', () => {
  assert.deepEqual(names(SAMPLE), ['$fn', 'in', 'open_w', 'overlap_y', 'plate_thick', 'corner_r', 'rib_x_top', 'part', 'eps'])
  const vars = byName(SAMPLE)
  assert.equal(vars.open_w.section, 'Opening in the panel')
  assert.equal(vars.$fn.section, null)
  assert.equal(vars.eps.hidden, true)
  assert.equal(vars.part.hidden, false)
  assert.equal(vars.$fn.hidden, false)
})

test('expr and offsets point into the source', () => {
  for (const v of parseVariables(SAMPLE).variables) assert.equal(SAMPLE.slice(v.from, v.to), v.expr)
  const vars = byName(SAMPLE)
  assert.equal(vars.open_w.expr, '2.5 * in')
  assert.equal(vars.part.expr, '"plate"')
  assert.equal(vars.open_w.line, 5)
})

test('descriptions join continuation comment lines', () => {
  const vars = byName(SAMPLE)
  assert.equal(vars.plate_thick.description, 'nominal plate thickness (grows automatically if the box pocket below needs more depth)')
  assert.equal(vars.corner_r.description, '')
  assert.match(vars.overlap_y.description, /4-7\/8" tall/)
})

test('a comment right after a header is the section note', () => {
  const { sections } = parseVariables(SAMPLE)
  assert.equal(sections[0].name, null)
  const saddle = sections.find((s) => s.name === 'Per-saddle overrides')
  assert.equal(saddle.note, 'Default to the shared values above; set a number to move one saddle on its own.')
  assert.equal(sections.find((s) => s.name === 'Plate').note, '')
})

test('module and function bodies are skipped', () => {
  const found = names(SAMPLE)
  for (const name of ['inner', 'w', 'twice', 'x', 'saddle']) assert.ok(!found.includes(name), name)
})

test('strings and comments do not split assignments', () => {
  const code = 'a = "x;y = 2"; // b = 3;\n/* c = 4; */ d = 5;'
  assert.deepEqual(names(code), ['a', 'd'])
  assert.equal(byName(code).a.expr, '"x;y = 2"')
})

test('comparison and other statements are not assignments', () => {
  assert.deepEqual(names('if (a == 1) cube(1);\ncube(2);\nb=1;'), ['b'])
  assert.deepEqual(names('for (i = [0:3]) { j = i; }\nk = [1, 2];'), ['k'])
})

test('include and use lines without a semicolon do not swallow the next variable', () => {
  assert.deepEqual(names('include <src/a.scad>\nuse <b.scad>\nw = 1;'), ['w'])
})

test('a half-typed assignment at the end is ignored', () => {
  assert.deepEqual(names('w = 1;\nh = 2'), ['w'])
})

test('no variables before the first header means no unnamed section', () => {
  const { sections } = parseVariables('/* [Size] */\nw = 1;')
  assert.deepEqual(sections.map((s) => s.name), ['Size'])
})

test('kinds', () => {
  assert.equal(kindOf('true'), 'bool')
  assert.equal(kindOf(' false '), 'bool')
  assert.equal(kindOf('"a\\"b"'), 'string')
  assert.equal(kindOf('2.5 * in'), 'expr')
  assert.equal(kindOf('"a" + "b"'), 'expr')
})

test('string round trip', () => {
  assert.equal(stringValue(quoteString('say "hi"\\n')), 'say "hi"\\n')
  assert.equal(quoteString('a"b'), '"a\\"b"')
  assert.equal(stringValue('"plate"'), 'plate')
})

test('only overrides for visible variables in the code are applied', () => {
  const { variables } = parseVariables('a = 1;\n/* [Hidden] */\nh = 2;')
  assert.deepEqual(activeOverrides(variables, { a: '3', h: '4', gone: '5' }), { a: '3' })
  assert.deepEqual(activeOverrides(variables, undefined), {})
})

test('copying with overrides writes them into the assignments', () => {
  const code = 'a = 1; // x\nb = "p";\nc = 3;'
  const { variables } = parseVariables(code)
  assert.equal(withOverrides(code, variables, { a: '2 * 3', b: '"q"' }), 'a = 2 * 3; // x\nb = "q";\nc = 3;')
  assert.equal(withOverrides(code, variables, {}), code)
})

test('override validity', () => {
  assert.equal(validOverride('$fn', '64'), true)
  assert.equal(validOverride('w', '"a;b"'), true)
  assert.equal(validOverride('w', ''), false)
  assert.equal(validOverride('1w', '1'), false)
  assert.equal(validOverride('w', '1\r'), false)
  assert.equal(validOverride('w', 'x'.repeat(2001)), false)
  assert.equal(validOverride('w', 5), false)
})

test('variables named like Object built-ins have no override unless set', () => {
  assert.equal(overrideFor({}, 'constructor'), undefined)
  assert.equal(overrideFor({ toString: '3' }, 'toString'), '3')
  assert.equal(overrideFor(undefined, 'valueOf'), undefined)
})

test('the parser says when broken code stopped it early', () => {
  assert.equal(parseVariables('w = 1;\nh = 2;').complete, true)
  assert.equal(parseVariables('w = 1;\ncube([1,2,3);\nh = 2;').complete, false)
  assert.equal(parseVariables('a = 1\nmodule m() { }\nb = 2;').complete, false)
})

test('overrides with comments are refused, comment marks inside strings are fine', () => {
  assert.equal(validOverride('w', '[1, // first 2]'), false)
  assert.equal(validOverride('w', '1 /* x */'), false)
  assert.equal(validOverride('w', '"http://x"'), true)
  assert.equal(validOverride('w', '"a/*b"'), true)
})

test('rewrites every top-level assignment of the name', () => {
  const code = 'a = 1;\nb = 2;\na = 99;\n'
  const { variables } = parseVariables(code)
  assert.deepEqual(byName(code).a.spans.map((s) => s.line), [1, 3])
  assert.equal(withOverrides(code, variables, { a: '5' }), 'a = 5;\nb = 2;\na = 5;\n')
})

test('keeps line numbers when a multi-line value shrinks', () => {
  const code = 'plate = [\n  1,\n  2];\ncube(plate);\n'
  const { variables } = parseVariables(code)
  const out = withOverrides(code, variables, { plate: '5' }, { keepLines: true })
  assert.equal(out, 'plate = 5\n\n;\ncube(plate);\n')
  assert.equal(out.split('\n').length, code.split('\n').length)
  assert.equal(withOverrides(code, variables, { plate: '5' }), 'plate = 5;\ncube(plate);\n')
})

test('an error on an overridden line names the variable', () => {
  const code = 'a = 1;\nplate = [\n  1,\n  2];\ncube(a);\n'
  const { variables } = parseVariables(code)
  assert.deepEqual(overrideFields(variables, { a: '3 *' }, 1), ['a'])
  assert.deepEqual(overrideFields(variables, { plate: '9 +' }, 4), ['plate'])
  assert.deepEqual(overrideFields(variables, { a: '3' }, 5), [])
  assert.deepEqual(overrideFields(variables, { a: '3' }, null), [])
})

test('blames an unterminated string override wherever the error lands', () => {
  const { variables } = parseVariables('a = 1;\nb = 2;\ncube(a);\n')
  assert.deepEqual(overrideFields(variables, { a: '3', b: '"x' }, 9), ['b'])
})

test('search matches name or description, ignoring case', () => {
  const v = { name: 'rib_h', description: 'Rib height in mm' }
  assert.equal(matchesQuery(v, ''), true)
  assert.equal(matchesQuery(v, '  '), true)
  assert.equal(matchesQuery(v, 'RIB'), true)
  assert.equal(matchesQuery(v, 'height'), true)
  assert.equal(matchesQuery(v, 'width'), false)
})

test('an override error keeps its code line so it is never invisible', () => {
  const code = 'w = 1; cube(bad(;\nb = 2;\n'
  const { variables } = parseVariables(code)
  // the field is blamed, but the editor still marks the line
  assert.deepEqual(overrideBlame(variables, { w: '3' }, 1), { fields: ['w'], line: 1 })
  assert.deepEqual(overrideBlame(variables, { w: '3' }, 2), { fields: [], line: 2 })
  // an unclosed string makes OpenSCAD report some later line: do not mark it
  const other = parseVariables('a = 1;\nb = 2;\ncube(a);\n').variables
  assert.deepEqual(overrideBlame(other, { b: '"x' }, 1), { fields: ['b'], line: null })
})
