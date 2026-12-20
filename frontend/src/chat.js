// Pure helpers for the AI workspace: prompt suggestions, safe lightweight
// Markdown for chat messages, conversation grouping, and friendly tool labels.
// Kept free of React and the DOM so `node --test` can cover them directly.

export const AI_SUGGESTIONS = [
  {
    icon: 'cube',
    title: 'Parametric phone stand',
    description: 'Adjustable angle with a cable cutout',
    prompt: 'Design a parametric phone stand with an adjustable viewing angle and a cable cutout.',
  },
  {
    icon: 'brick',
    title: 'Gridfinity organizer',
    description: 'Three-compartment bin with a label lip',
    prompt: 'Make a Gridfinity bin with three compartments, a front label lip, and sensible parametric dimensions.',
  },
  {
    icon: 'gear',
    title: 'Add mounting holes',
    description: 'Four countersunk screw holes',
    prompt: 'Add four countersunk mounting holes to the current model, keeping at least 4 mm of wall around each hole.',
  },
  {
    icon: 'wrench',
    title: 'Printability tune-up',
    description: 'Fix thin walls, overhangs and errors',
    prompt: 'Review the current model for printability problems such as thin walls, overhangs and non-manifold geometry, then fix them.',
  },
]

function isFence(line) {
  return /^\s*```/.test(line)
}

function startsBlock(line) {
  return isFence(line)
    || /^\s*#{1,4}\s+/.test(line)
    || /^\s*>\s?/.test(line)
    || /^\s*[-*+]\s+/.test(line)
    || /^\s*\d+[.)]\s+/.test(line)
    || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)
}

// Turn assistant Markdown into a small, safe list of blocks. Fenced code is
// never emitted as text: the AI tab intentionally shows no code, only a
// "code hidden" marker that links to the shared file in the Code workspace.
export function markdownBlocks(source = '') {
  const lines = String(source).replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i += 1; continue }

    const fence = line.match(/^\s*```\s*([\w+#.-]*)/)
    if (fence) {
      const lang = fence[1] || ''
      let j = i + 1
      while (j < lines.length && !isFence(lines[j])) j += 1
      blocks.push({ type: 'code-hidden', lang })
      i = j < lines.length ? j + 1 : j
      continue
    }

    const heading = line.match(/^\s*(#{1,4})\s+(.*?)\s*#*\s*$/)
    if (heading) {
      blocks.push({ type: 'heading', level: Math.min(heading[1].length, 3), text: heading[2] })
      i += 1
      continue
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      const parts = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        parts.push(lines[i].replace(/^\s*>\s?/, ''))
        i += 1
      }
      blocks.push({ type: 'quote', text: parts.join('\n') })
      continue
    }

    const bullet = /^\s*[-*+]\s+/.test(line)
    const numbered = /^\s*\d+[.)]\s+/.test(line)
    if (bullet || numbered) {
      const pattern = bullet ? /^\s*[-*+]\s+/ : /^\s*\d+[.)]\s+/
      const items = []
      while (i < lines.length && pattern.test(lines[i])) {
        items.push(lines[i].replace(pattern, ''))
        i += 1
      }
      blocks.push({ type: 'list', ordered: numbered, items })
      continue
    }

    const paragraph = []
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      paragraph.push(lines[i].trim())
      i += 1
    }
    if (!paragraph.length) {
      paragraph.push(line.trim())
      i += 1
    }
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') })
  }
  return blocks
}

// Inline Markdown: `code`, **strong**, *emphasis* and http(s) links. Anything
// else stays a plain text token, so message HTML is never interpreted.
export function inlineTokens(text, depth = 0) {
  const source = String(text || '')
  if (!source) return []
  if (depth > 2) return [{ type: 'text', text: source }]
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g
  const tokens = []
  let last = 0
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last) tokens.push({ type: 'text', text: source.slice(last, index) })
    const raw = match[0]
    if (raw.startsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) })
    } else if (raw.startsWith('**')) {
      tokens.push({ type: 'strong', children: inlineTokens(raw.slice(2, -2), depth + 1) })
    } else if (raw.startsWith('[')) {
      const link = raw.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
      tokens.push({ type: 'link', text: link[1], url: link[2] })
    } else {
      tokens.push({ type: 'em', children: inlineTokens(raw.slice(1, -1), depth + 1) })
    }
    last = index + raw.length
  }
  if (last < source.length) tokens.push({ type: 'text', text: source.slice(last) })
  return tokens
}

// Group flat reducer messages into chat turns: each user/error message stands
// alone, while consecutive assistant text and tool rows share one AI turn.
export function conversationTurns(messages = []) {
  const turns = []
  let assistant = null
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue
    if (message.role === 'user') {
      assistant = null
      turns.push({ kind: 'user', id: message.id, message })
    } else if (message.role === 'error') {
      assistant = null
      turns.push({ kind: 'error', id: message.id, message })
    } else if (message.role === 'assistant' || message.role === 'tool') {
      if (!assistant) {
        assistant = { kind: 'assistant', id: message.id || `turn-${turns.length}`, items: [] }
        turns.push(assistant)
      }
      assistant.items.push(message)
    }
  }
  return turns
}

const TOOL_LABELS = {
  render_openscad: {
    icon: 'cube',
    running: 'Rendering with OpenSCAD',
    done: 'Model rendered cleanly',
    error: 'Render check failed',
  },
  edit: {
    icon: 'pencil',
    running: 'Editing the shared file',
    done: 'Shared file updated',
    error: 'Edit failed',
  },
  write: {
    icon: 'pencil',
    running: 'Writing the shared file',
    done: 'Shared file written',
    error: 'Write failed',
  },
  read: {
    icon: 'eye',
    running: 'Reading the shared file',
    done: 'Shared file read',
    error: 'Read failed',
  },
}

export function toolInfo(message = {}) {
  const name = String(message.name || '')
  const done = message.phase === 'end'
  const failed = done && Boolean(message.isError)
  const state = !done ? 'running' : failed ? 'error' : 'done'
  const known = TOOL_LABELS[name]
  const fallback = {
    icon: 'wrench',
    running: `Running ${name || 'tool'}`,
    done: `${name || 'Tool'} finished`,
    error: `${name || 'Tool'} failed`,
  }
  const labels = known || fallback
  return {
    state,
    icon: labels.icon,
    label: labels[state],
    summary: message.summary || '',
  }
}
