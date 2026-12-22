import { parseDocument, isMap, isScalar } from 'yaml'

// Keep the scalar values used by Hugo. The key prefix records the type even
// when a date is still unknown (e.g. ??.9.2026).
const validKey = key => typeof key === 'string' && /^[a-z][a-z0-9_]*$/.test(key) && !['true', 'false', 'null'].includes(key)
function eventType(name) {
  if (/^datum(_|$)/.test(name)) return 'date'
  if (/^link(_|$)/.test(name)) return 'url'
  return 'text'
}

export function eventKey(title) {
  return title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
}

export function newField(group, title, type, value) {
  const key = eventKey(title)
  if (!validKey(group) || !key) throw new Error('Zadaj skupinu a názov latinkou. Skupina musí začínať písmenom.')
  const prefix = { date: 'datum_', url: 'link_', text: 'text_' }[type]
  const name = eventType(key) === type && validKey(key) ? key : prefix + key
  return { group, name, type, path: 'events.' + group + '.' + name, value }
}

export function shortcode(field) {
  return '{{< var "' + field.path + '" >}}'
}

export function isoDate(value) {
  const parts = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/.exec(value)
  if (!parts) return ''
  const [, day, month, year] = parts
  const iso = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0')
  const date = new Date(iso + 'T00:00:00Z')
  return Number(year) && !isNaN(date) && date.toISOString().startsWith(iso) ? iso : ''
}

// Unknown components are explicit. Use a leap year only to check whether the
// known day and month can coexist, never as a value to save.
export function partialDate(value) {
  if (!value.includes('?')) return
  const match = /^(\d{1,2}|\?{1,2})\.\s*(\d{1,2}|\?{1,2})\.\s*(\d{4}|\?{1,4})$/.exec(value)
  if (!match) return
  const [day, month, year] = match.slice(1).map(part => part.startsWith('?') ? null : part)
  if (isoDate([day ?? 1, month ?? 1, year ?? 2000].join('.'))) return { day, month, year }
}

export function displayDate(iso) {
  if (!iso) return ''
  const [year, month, day] = iso.split('-')
  return Number(day) + '.' + Number(month) + '.' + year
}

export function checkValue({ name, value }) {
  if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) throw new Error('Vyplň hodnotu.')
  if (eventType(name) === 'date' && !isoDate(value) && !partialDate(value))
    throw new Error('Zadaj platný dátum. Neznámu časť nahraď otáznikmi, napríklad ??.9.2026.')
  if (eventType(name) === 'url' && (!/^https?:\/\/[^\s<>"\\]+$/i.test(value) || !URL.canParse(value)))
    throw new Error('Zadaj platnú webovú adresu s https:// alebo http://.')
}

// Keep comments, key order and spacing outside the individual values being edited.
export function eventFields(source) {
  const doc = parseDocument(source)
  if (doc.errors.length || !isMap(doc.contents)) throw new Error('Neplatný súbor spoločných údajov.')
  const fields = []
  for (const { key: group, value: map } of doc.contents.items) {
    if (!isScalar(group) || !validKey(group.value) || !isMap(map) || !map.items.length)
      throw new Error('Neplatná skupina údajov.')
    for (const { key, value } of map.items) {
      if (!isScalar(key) || !validKey(key.value) || !isScalar(value) || typeof value.value !== 'string')
        throw new Error('Názvy údajov musia byť jednoduché kľúče a hodnoty musia byť texty.')
      fields.push({ group: group.value, name: key.value, path: 'events.' + group.value + '.' + key.value,
        type: eventType(key.value), value: value.value, range: value.range })
    }
  }
  return fields
}

export function validateEvents(original, source) {
  const before = new Map(eventFields(original).map(field => [field.path, field.value]))
  for (const field of eventFields(source)) {
    if (before.get(field.path) !== field.value) checkValue(field)
    before.delete(field.path)
  }
  return [...before.keys()]
}

export function eventUsers(files, path) {
  const pattern = new RegExp('\\b' + path.replaceAll('.', '\\.') + '\\b')
  return files.filter(file => pattern.test(file.source))
}

export function ensureUnused(files, removed) {
  for (const path of removed) {
    const users = eventUsers(files, path)
    if (users.length) throw new Error('Údaj ' + path + ' sa ešte používa v ' + users.map(f => f.path).join(', ') + '.')
  }
}

export function removeEvent(source, field) {
  const doc = parseDocument(source)
  const map = doc.get(field.group, true)
  const entry = map.items.find(item => item.key.value === field.name)
  const last = map.items.length === 1
  if (doc.contents.flow || map.flow || (last && doc.contents.items.length === 1)) {
    if (last) doc.delete(field.group)
    else map.delete(field.name)
    return doc.toString()
  }
  // Remove the complete line, including any inline comment. Only remove the
  // group heading when deleting its last value.
  const key = last ? doc.contents.items.find(item => item.key.value === field.group).key : entry.key
  const start = source.lastIndexOf('\n', key.range[0] - 1) + 1
  const after = source.slice(entry.value.range[2])
  return source.slice(0, start) + (last ? after.replace(/^\r?\n/, '') : after)
}

export function appendEvent(source, { group, name, value }) {
  if (!validKey(group) || !validKey(name)) throw new Error('Skontroluj názov aj skupinu.')
  checkValue({ name, value })
  const all = eventFields(source)
  if (!all.length) {
    const doc = parseDocument(source)
    doc.set(group, { [name]: value })
    doc.contents.flow = false
    return doc.toString()
  }
  const fields = all.filter(field => field.group === group)
  if (fields.some(field => field.name === name)) throw new Error('Takýto údaj už v skupine existuje.')
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const line = '  ' + name + ': ' + JSON.stringify(value)
  const end = fields.at(-1)?.range[2]
  if (end === undefined) return source.trimEnd() + eol + eol + group + ':' + eol + line + eol
  const before = source.slice(0, end)
  return before + (before.endsWith('\n') ? '' : eol) + line + eol + source.slice(end)
}

export function updateEvents(source, fields, edits) {
  for (const field of [...fields].reverse()) {
    const value = edits.get(field.path)
    if (value !== undefined && value !== field.value)
      source = source.slice(0, field.range[0]) + JSON.stringify(value) + source.slice(field.range[1])
  }
  return source
}
