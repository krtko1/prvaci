import { createElement, Trash2 } from 'lucide'
import { dateControl, dateValue } from './calendar.js'
import { appendEvent, checkValue, eventFields, eventKey, eventUsers, newField, removeEvent, updateEvents } from './events.js'

const $ = selector => document.querySelector(selector)
const types = { text: 'Text', date: 'Dátum', url: 'Odkaz' }
const groups = { zapis: 'Zápis', kurz_sj: 'Kurz SJ', bozp_opp: 'BOZP a OPP', navratka: 'Návratka',
  telesna: 'Telesná výchova', internat: 'Internát' }

function pretty(name) {
  return name[0].toUpperCase() + name.slice(1).replaceAll('_', ' ')
}
const groupName = key => Object.hasOwn(groups, key) ? groups[key] : pretty(key)
const names = { link: 'Webová stránka', link_navod: 'Návod', link_prihlasovanie: 'Prihlasovanie',
  link_zoznam_sportov: 'Zoznam športov', iban: 'IBAN', iban_predkaucia: 'IBAN pre predkauciu',
  cena_predkaucia: 'Výška predkaucie', variabilny_symbol: 'Variabilný symbol',
  miesto_nahradny: 'Miesto náhradného zápisu', datum_nahradny: 'Náhradný termín',
  datum_od_ziadost: 'Začiatok podávania žiadostí', datum_do_ziadost: 'Koniec podávania žiadostí',
  datum_od_vyber: 'Začiatok výberu', datum_do_vyber: 'Koniec výberu',
  datum_vyber_prvaci: 'Výber pre prvákov', datum_pridelenie: 'Pridelenie internátu' }
function fieldName(field) {
  return Object.hasOwn(names, field.name) ? names[field.name] :
    pretty(field.name.replace(/^link_/, '').replace(/^datum(?=_|$)/, 'dátum'))
}
export const fieldTitle = field => groupName(field.group) + ' · ' + fieldName(field)

export function fieldOptions(select, fields, selected, withValue = false) {
  select.replaceChildren()
  if (!selected) select.append(new Option('Vyber zo zoznamu…', ''))
  const sections = new Map()
  for (const field of fields) {
    if (!sections.has(field.group)) {
      const section = document.createElement('optgroup')
      section.label = groupName(field.group)
      sections.set(field.group, section)
      select.append(section)
    }
    const label = fieldName(field) + (withValue ? ' — ' + field.value : '')
    sections.get(field.group).append(new Option(label, field.path, false, field.path === selected))
  }
}

export function createField(fields, mode, onCreate) {
  const dialog = $('#createField')
  const group = $('#fieldGroup')
  const custom = $('#groupName')
  const name = $('#fieldName')
  const type = $('#fieldType')
  let input
  const error = $('#createField [role=alert]')
  const existing = new Set(fields.map(field => field.group))
  group.replaceChildren(...[...existing].map(key => new Option(groupName(key), key)), new Option('Nová skupina…', ''))
  group.onchange = () => { custom.parentElement.hidden = custom.disabled = !!group.value }
  group.onchange()
  custom.value = name.value = error.textContent = ''
  type.querySelector('[value=url]').disabled = mode === 'inline'
  type.disabled = mode === 'link'
  type.value = type.disabled ? 'url' : 'text'
  type.onchange = () => {
    input = document.createElement('input')
    input.id = 'fieldValue'
    input.required = true
    if (type.value === 'url') {
      input.type = 'url'
      input.placeholder = 'https://…'
    }
    const label = type.value === 'url' ? 'Webová adresa' : type.value === 'date' ? 'Dátum' : 'Hodnota'
    $('#valueLabel').textContent = label
    $('#typeHint').textContent = {
      text: 'Napríklad miestnosť, cena alebo IBAN.',
      date: 'Vyber deň v kalendári alebo zadaj DD.MM.RRRR. Neznámu časť nahraď otáznikmi, napríklad ??.9.2026.',
      url: 'Adresa bude spoločná. Text odkazu si zvolíš v každom návode zvlášť.'
    }[type.value]
    $('#fieldControl').replaceChildren(type.value === 'date' ? dateControl(input, 'Nový údaj') : input)
    name.placeholder = type.value === 'url' ? 'napr. Harmonogram' : type.value === 'date' ? 'napr. Začiatok zápisu' : 'napr. Miesto zápisu'
  }
  type.onchange()
  $('#fieldNote').textContent = mode === 'library' ? 'Po zlúčení návrhu bude údaj dostupný vo všetkých jazykoch.' :
    'Údaj sa odošle spolu s návodom, ak ho v ňom použiješ.'
  $('#createField form').onsubmit = e => {
    e.preventDefault()
    try {
      const key = group.value || eventKey(custom.value)
      if (!group.value && existing.has(key)) throw new Error('Skupina už existuje. Vyber ju zo zoznamu.')
      const field = newField(key, name.value, type.value, type.value === 'date' ? dateValue(input) : input.value.trim())
      checkValue(field)
      if (fields.some(item => item.path === field.path)) throw new Error('Takýto údaj už v skupine existuje.')
      onCreate(field)
      dialog.close()
    } catch (reason) {
      error.textContent = reason.message
    }
  }
  dialog.showModal()
}

export function sharedEditor(source, files, changed, initial = source) {
  const fields = eventFields(source)
  const edits = new Map()
  const panel = $('#fieldList')
  panel.replaceChildren()
  $('#newField').onclick = () => {
    for (const input of panel.querySelectorAll('input')) if (!input.reportValidity()) return
    createField(fields, 'library', addField)
  }
  function render(next) {
    if (next.trimEnd() === initial.trimEnd()) next = initial
    sharedEditor(next, files, changed, initial)
    changed(next)
  }
  function addField(field) {
    const next = appendEvent(updateEvents(source, fields, edits), field)
    render(next)
    const input = document.getElementById(field.path)
    input.focus()
    input.scrollIntoView({ block: 'center' })
  }
  let group
  for (const field of fields) {
    if (group !== field.group) {
      group = field.group
      const heading = document.createElement('h2')
      heading.textContent = groupName(group)
      panel.append(heading)
    }
    const row = document.createElement('div')
    const label = document.createElement('label')
    label.htmlFor = field.path
    label.textContent = fieldName(field)
    const badge = document.createElement('span')
    badge.textContent = types[field.type]
    const input = document.createElement('input')
    input.id = field.path
    input.setAttribute('aria-label', fieldTitle(field))
    const isDate = field.type === 'date'
    input.type = isDate ? 'text' : field.type
    input.value = field.value
    input.required = true
    input.oninput = () => {
      input.setCustomValidity('')
      const next = isDate ? dateValue(input) : input.value
      if (next !== field.value) {
        try { checkValue({ name: field.name, value: next }) }
        catch (error) { input.setCustomValidity(error.message) }
      }
      edits.set(field.path, next)
      changed(updateEvents(source, fields, edits))
    }
    const links = eventUsers(files, field.path).map(f => f.title + ' (' + f.lang + ')')
    const usage = document.createElement('small')
    usage.textContent = links.join(' · ') || 'Zatiaľ bez odkazov'
    label.append(badge)
    const header = document.createElement('div')
    header.className = 'fieldRow'
    header.append(label)
    if (!links.length) {
      const remove = document.createElement('button')
      remove.append(createElement(Trash2), 'Odstrániť')
      remove.setAttribute('aria-label', 'Odstrániť ' + fieldTitle(field))
      remove.onclick = () => {
        for (const other of panel.querySelectorAll('input')) if (other !== input && !other.reportValidity()) return
        if (!confirm('Odstrániť spoločný údaj „' + fieldTitle(field) + '“?')) return
        const adjacent = row.nextElementSibling?.querySelector('input') || row.previousElementSibling?.querySelector('input')
        edits.delete(field.path)
        const next = removeEvent(updateEvents(source, fields, edits), field)
        render(next)
        const focus = adjacent ? document.getElementById(adjacent.id) : $('#newField')
        focus.focus({ preventScroll: true })
      }
      header.append(remove)
    }
    row.append(header, isDate ? dateControl(input, fieldTitle(field)) : input, usage)
    panel.append(row)
  }
}
