import MarkdownIt from 'markdown-it'
import { Schema } from 'prosemirror-model'
import { tableNodes } from 'prosemirror-tables'
import { schema as common, MarkdownParser, MarkdownSerializer,
  defaultMarkdownParser, defaultMarkdownSerializer } from 'prosemirror-markdown'

const nodes = common.spec.nodes
  .append(tableNodes({ tableGroup: 'block', cellContent: 'inline*', cellAttributes: {} }))
  .update('heading', { ...common.nodes.heading.spec, content: 'inline*' })
  .append({
    softbreak: {
      inline: true, group: 'inline', selectable: false,
      toDOM: () => ['span', ' ']
    },
    hugo: {
      inline: true, group: 'inline', atom: true, attrs: { raw: {} },
      toDOM: node => ['span', { class: 'variable' }, node.attrs.raw]
    }
  })
const marks = common.spec.marks.append({
  strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] }
}).update('link', {
  ...common.marks.link.spec,
  // Links in the editable area must never navigate, including pasted links.
  toDOM: mark => ['a', { title: mark.attrs.href }, 0]
})
export const schema = new Schema({ nodes, marks })

const md = MarkdownIt('commonmark', { html: false }).enable(['table', 'strikethrough'])
md.inline.ruler.before('text', 'hugo', (state, silent) => {
  const match = /^(?:\{\{<[^\n]*?>\}\}|<!--email_off--><a [^>]+>.*?<\/a><!--\/email_off-->|<!--[\s\S]*?-->)/.exec(state.src.slice(state.pos))
  if (!match) return false
  if (!silent) state.push('hugo', '', 0).content = match[0]
  state.pos += match[0].length
  return true
})

// Shortcodes contain spaces and quotes that aren't valid Markdown URLs.
const destination = md.helpers.parseLinkDestination
md.helpers.parseLinkDestination = (source, start, end) => {
  const match = /^\{\{< (?:var|ref) [^\n]*?>\}\}/.exec(source.slice(start, end))
  if (match) return { ok: true, pos: start + match[0].length, str: match[0] }
  return destination(source, start, end)
}
const normalize = md.normalizeLink
md.normalizeLink = url => url.startsWith('{{<') ? url : normalize(url)
export const parser = new MarkdownParser(schema, md, {
  ...defaultMarkdownParser.tokens,
  s: { mark: 'strike' },
  table: { block: 'table' }, tr: { block: 'table_row' },
  thead: { ignore: true }, tbody: { ignore: true },
  th: { block: 'table_header' }, td: { block: 'table_cell' },
  softbreak: { node: 'softbreak' },
  hugo: { node: 'hugo', getAttrs: token => ({ raw: token.content }) }
})

const defaults = defaultMarkdownSerializer
export const serializer = new MarkdownSerializer({
  ...defaults.nodes,
  table(state, table) {
    table.forEach((row, _, index) => {
      const cells = []
      row.forEach(cell => {
        const paragraph = schema.nodes.paragraph.create(null, cell.content)
        const md = serializer.serialize(schema.nodes.doc.create(null, paragraph))
        cells.push(md.replaceAll('|', '\\|').replaceAll('\n', ' '))
      })
      if (index) state.write('\n')
      state.write('| ' + cells.join(' | ') + ' |')
      if (!index) state.write('\n|' + ' --- |'.repeat(cells.length))
    })
    state.closeBlock(table)
  },
  softbreak: state => state.write('\n'),
  hugo: (state, node) => state.write(node.attrs.raw),
  bullet_list: (state, node) => state.renderList(node, '  ', () => '- ')
}, {
  ...defaults.marks,
  strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  link: {
    ...defaults.marks.link,
    close(state, mark, parent, index) {
      if (mark.attrs.href.startsWith('{{<')) return '](' + mark.attrs.href + ')'
      return defaults.marks.link.close(state, mark, parent, index)
    }
  }
})

export function label(raw) {
  const variable = raw.match(/^\{\{< var "events\.([^"]+)" >\}\}$/)
  if (variable) return variable[1]
  return raw.match(/<a [^>]+>(.*?)<\/a>/)?.[1] ?? (raw.startsWith('<!--') ? 'Poznámka' : raw)
}

// Only replace the two editable fields. Keep dates, layout, order and comments verbatim.
const field = key => new RegExp(`^(${key}[ \\t]*(?:=|:)[ \\t]*)('.*?'|"(?:[^"\\\\]|\\\\.)*")(?=[ \\t]*(?:#.*)?$)`, 'm')
function read(header, key) {
  const value = header.match(field(key))?.[2]
  return value?.startsWith('"') ? JSON.parse(value) : value?.slice(1, -1)
}

export function metadata(source) {
  const header = source.match(/^(\+\+\+|---)\r?\n[\s\S]*?^\1(?=\r?$)/m)?.[0]
  if (!header || !source.startsWith(header) || !read(header, 'title')) throw new Error('Neznámy formát hlavičky.')
  return { header, title: read(header, 'title'), summary: read(header, 'summary'),
    weight: Number(header.match(/^weight\s*=\s*(\d+)/m)?.[1] ?? 0) }
}

export function createPart(question = null, raw = '', before = '\n\n') {
  const doc = parser.parse(raw.trim())
  return { before, raw, question, doc, initial: doc }
}

export function parseGuide(source) {
  const meta = metadata(source)
  const body = source.slice(meta.header.length)
  const parts = []
  // Keep the whitespace between blocks out of the editor and preserve it on save.
  function addText(raw) {
    if (!raw.trim()) return raw
    const before = raw.match(/^\s*/)[0]
    const after = raw.match(/\s*$/)[0]
    parts.push(createPart(null, raw.trim(), before))
    return after
  }
  const section = /^\{\{< collapsible-section ("(?:[^"\\\n]|\\.)*") >\}\}([\s\S]*?)^\{\{< \/collapsible-section >\}\}/gm
  let offset = 0
  for (const match of body.matchAll(section)) {
    const before = addText(body.slice(offset, match.index))
    const part = createPart(JSON.parse(match[1]), match[2], before)
    part.originalTitle = match[1]
    parts.push(part)
    offset = match.index + match[0].length
  }
  const tail = addText(body.slice(offset))
  if (!parts.length) parts.push(createPart())
  return { ...meta, parts, tail }
}

export function serializeGuide(guide) {
  let header = guide.header
  for (const key of ['title', 'summary']) {
    if (read(header, key) !== guide[key])
      header = header.replace(field(key), (_, prefix) => prefix + JSON.stringify(guide[key]))
  }
  return header + guide.parts.map(({ before, raw, doc, initial, question, originalTitle }) => {
    const edited = !doc.eq(initial)
    const text = edited ? serializer.serialize(doc) : raw
    if (question === null) return text ? before + text : ''
    const title = originalTitle && JSON.parse(originalTitle) === question ? originalTitle : JSON.stringify(question)
    let body = text
    if (edited || !raw) {
      const prefix = raw.trim() ? raw.match(/^\s*/)[0] : '\n\n'
      const suffix = raw.trim() ? raw.match(/\s*$/)[0] : '\n\n'
      body = prefix + text + suffix
    }
    return before + '{{< collapsible-section ' + title + ' >}}' + body + '{{< /collapsible-section >}}'
  }).join('') + guide.tail
}
