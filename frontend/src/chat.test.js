import assert from 'node:assert/strict'
import test from 'node:test'
import { AI_SUGGESTIONS, conversationTurns, inlineTokens, markdownBlocks, toolInfo } from './chat.js'

test('fenced code blocks are never exposed as chat text', () => {
  const blocks = markdownBlocks('Here is the model:\n\n```openscad\ncube([10, 10, 10]);\n```\n\nIt now fits the phone.')
  assert.deepEqual(blocks, [
    { type: 'paragraph', text: 'Here is the model:' },
    { type: 'code-hidden', lang: 'openscad' },
    { type: 'paragraph', text: 'It now fits the phone.' },
  ])
  assert.equal(JSON.stringify(blocks).includes('cube('), false)
})

test('unfinished streaming code fences and blank fences stay hidden', () => {
  assert.deepEqual(markdownBlocks('Start\n```\ncylinder(h=2);'), [
    { type: 'paragraph', text: 'Start' },
    { type: 'code-hidden', lang: '' },
  ])
  assert.deepEqual(markdownBlocks('```\n```'), [{ type: 'code-hidden', lang: '' }])
})

test('markdown blocks cover headings, lists, quotes and rules', () => {
  const source = [
    '## Summary', '', '- one **bold** item', '- two', '', '1. first', '2. second', '',
    '> quoted line', '> continues', '', '---', '', 'Plain paragraph', 'with a soft line break.',
  ].join('\n')
  assert.deepEqual(markdownBlocks(source), [
    { type: 'heading', level: 2, text: 'Summary' },
    { type: 'list', ordered: false, items: ['one **bold** item', 'two'] },
    { type: 'list', ordered: true, items: ['first', 'second'] },
    { type: 'quote', text: 'quoted line\ncontinues' },
    { type: 'hr' },
    { type: 'paragraph', text: 'Plain paragraph\nwith a soft line break.' },
  ])
})

test('inline tokens parse code, strong, emphasis and safe links only', () => {
  assert.deepEqual(inlineTokens('Use `cube()` with **bold** and *soft* [docs](https://example.com/x).'), [
    { type: 'text', text: 'Use ' },
    { type: 'code', text: 'cube()' },
    { type: 'text', text: ' with ' },
    { type: 'strong', children: [{ type: 'text', text: 'bold' }] },
    { type: 'text', text: ' and ' },
    { type: 'em', children: [{ type: 'text', text: 'soft' }] },
    { type: 'text', text: ' ' },
    { type: 'link', text: 'docs', url: 'https://example.com/x' },
    { type: 'text', text: '.' },
  ])
  assert.deepEqual(inlineTokens('[bad](javascript:alert(1))'), [{ type: 'text', text: '[bad](javascript:alert(1))' }])
  assert.deepEqual(inlineTokens('snake_case_name stays literal'), [{ type: 'text', text: 'snake_case_name stays literal' }])
})

test('conversation turns group assistant text and tool rows between user prompts', () => {
  const messages = [
    { role: 'user', id: 'run-1', text: 'make a box' },
    { role: 'assistant', id: 'run-1', text: 'Working', thinking: 'plan' },
    { role: 'tool', callId: 'call-1', name: 'render_openscad', phase: 'start' },
    { role: 'tool', callId: 'call-1', name: 'render_openscad', phase: 'end' },
    { role: 'assistant', id: 'run-1', text: 'Done.' },
    { role: 'user', id: 'run-2', text: 'make it taller' },
    { role: 'error', id: 'run-2', text: 'Provider failed' },
    { role: 'assistant', id: 'run-3', text: 'Another answer' },
  ]
  const turns = conversationTurns(messages)
  assert.deepEqual(turns.map((turn) => turn.kind), ['user', 'assistant', 'user', 'error', 'assistant'])
  assert.equal(turns[1].items.length, 4)
  assert.equal(turns[1].items[0].role, 'assistant')
  assert.equal(turns[1].items[3].text, 'Done.')
  assert.equal(turns[4].items[0].text, 'Another answer')
})

test('tool info gives friendly active, done and failed labels', () => {
  assert.deepEqual(toolInfo({ name: 'render_openscad', phase: 'start' }), {
    state: 'running', icon: 'cube', label: 'Rendering with OpenSCAD', summary: '',
  })
  assert.equal(toolInfo({ name: 'render_openscad', phase: 'end', isError: false }).state, 'done')
  assert.equal(toolInfo({ name: 'edit', phase: 'end', isError: true }).state, 'error')
  assert.equal(toolInfo({ name: 'read', phase: 'start' }).icon, 'eye')
  assert.equal(toolInfo({ name: 'mystery', phase: 'start' }).label, 'Running mystery')
})

test('suggestion prompts are ready to send', () => {
  assert.ok(AI_SUGGESTIONS.length >= 4)
  for (const suggestion of AI_SUGGESTIONS) {
    assert.ok(suggestion.title && suggestion.description && suggestion.prompt.length > 20)
  }
})
