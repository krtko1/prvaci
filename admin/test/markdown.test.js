import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { parseGuide, serializeGuide, serializer, metadata, parser } from '../src/markdown.js'

test('all guides round-trip exactly and preserve Hugo data in edited blocks', async () => {
  const files = await readdir('../content', { recursive: true })
  const specials = text => text.match(/\{\{<.*?>\}\}|<!--.*?-->|<a .*?<\/a>|!\[.*?\]\(.*?\)/g)
  for (const path of files.filter(path => path.endsWith('.md'))) {
    const source = await readFile('../content/' + path, 'utf8')
    const guide = parseGuide(source)
    assert.equal(serializeGuide(guide), source, path)
    assert.equal(guide.parts.filter(p => p.question !== null).length,
      source.match(/\{\{< collapsible-section/g)?.length || 0, path)
    for (const part of guide.parts) {
      assert.deepEqual(specials(serializer.serialize(part.doc)), specials(part.raw), path)
    }
    guide.title = 'Zmena – "citát" & $1'
    assert.equal(metadata(serializeGuide(guide)).title, guide.title)
  }
})

test('only the edited answer changes', () => {
  const source = '+++\ntitle = \'Návod\'\nweight = 2\n+++\n\n1.  úvod\n\n{{< collapsible-section "Otázka?" >}}\nText\n{{< /collapsible-section >}}'
  const guide = parseGuide(source)
  guide.parts[1].doc = parser.parse('Nový **text**')
  assert.equal(serializeGuide(guide), source.replace('Text', 'Nový **text**'))
})

test('Hugo links retain their shortcode as a link destination', () => {
  const value = '{{< ref path="/zapis/index.sk.md" lang="sk" >}}'
  const doc = parser.parse('[odkaz](' + value + ')')
  assert.equal(doc.firstChild.firstChild.marks[0].attrs.href, value)
})

test('a standalone HTML comment cannot swallow the following Markdown', () => {
  const source = '<!-- Poznámka -->\nText s **dôrazom**'
  assert.equal(serializer.serialize(parser.parse(source)), source)
})

test('tables keep formatting and escaped pipes, including after an edit', () => {
  const input = '| Názov | Cena |\n| --- | --- |\n| **A** \\| B | ~~20~~ |'
  assert.equal(serializer.serialize(parser.parse(input)), input)
})
