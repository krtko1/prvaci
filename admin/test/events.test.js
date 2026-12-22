import test from 'node:test'
import assert from 'node:assert/strict'
import { ensureUnused, removeEvent, appendEvent, eventFields, eventKey, newField, isoDate, displayDate, validateEvents } from '../src/events.js'

test('dates respect the calendar and preserve unknown values while editing other fields', () => {
  assert.equal(isoDate('29. 2. 2028'), '2028-02-29')
  for (const value of ['29.2.2026', '31.4.2026', '??.9.2026', '1.13.2026']) assert.equal(isoDate(value), '')
  assert.equal(displayDate('2026-09-04'), '4.9.2026')
  const original = 'bozp:\n  datum_do: ??.9.2026 # update\n  miesto: "A"'
  validateEvents(original, original.replace('"A"', '"B"'))
  assert.throws(() => validateEvents(original, original.replace('??.9.', '31.9.')))
})

test('types survive a YAML round trip and new keys respect comments and group boundaries', () => {
  const input = 'zapis:\r\n  miesto: "A"  # poznámka\r\n\r\nkurz:\r\n  link: https://example.org'
  const first = appendEvent(input, newField('zapis', 'Ďalší termín', 'date', '12.8.2027'))
  assert.equal(first, input.replace('\r\n\r\n', '\r\n  datum_dalsi_termin: "12.8.2027"\r\n\r\n'))
  const next = appendEvent(first, newField(eventKey('Nová skupina'), 'Kde', 'url', 'https://example.org/1?a=2&b=3'))
  assert.deepEqual(eventFields(next).map(field => field.type), ['text', 'date', 'url', 'url'])
  validateEvents(input, next)
  assert.throws(() => appendEvent(next, newField('zapis', 'Miesto', 'text', 'B')))
  assert.throws(() => appendEvent(next, newField('zapis', 'Web', 'url', 'YAML: bad')))
  assert.throws(() => appendEvent(next, newField('zapis', 'Začiatok', 'date', '30.2.2026')))
})

test('remove only the selected entry and clean up empty groups without affecting references', () => {
  const input = 'a:\r\n  link: "https://example.org" # old\r\n  link_2: "https://example.sk" # keep\r\n\r\nb:\r\n  meno: "X"'
  const [first, second, last] = eventFields(input)
  const files = [{ path: 'page.uk.md', source: '[тут]({{< var "events.a.link_2" >}})' }]
  const next = removeEvent(input, first)
  assert.equal(next, input.replace('  link: "https://example.org" # old\r\n', ''))
  ensureUnused(files, validateEvents(input, next))
  assert.throws(() => ensureUnused(files, validateEvents(input, removeEvent(input, second))), /page.uk.md/)
  const single = removeEvent(next, second)
  assert.equal(single, 'b:\r\n  meno: "X"')
  const empty = removeEvent(single, last)
  assert.deepEqual(eventFields(empty), [])
  assert.equal(eventFields(appendEvent(empty, last))[0].path, last.path)
})

test('partial dates keep question marks and validate only the known parts', () => {
  const original = 'bozp:\n  datum_do: "15.8.2026"'
  for (const date of ['??.9.2026', '??.??.2026', '29.2.????', '31.??.2026', '?. 9. 2026']) {
    const source = appendEvent(original, newField('bozp', 'Od', 'date', date))
    validateEvents(original, source)
    assert.equal(eventFields(source).at(-1).value, date)
    validateEvents(original, original.replace('15.8.2026', date))
  }
  for (const invalid of ['??.13.2026', '32.??.2026', '??.0.2026', '31.4.????', '??.9.202x', '??.9.0000'])
    assert.throws(() => validateEvents(original, original.replace('15.8.2026', invalid)))
})
