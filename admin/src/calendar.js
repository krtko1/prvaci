import { createElement, CalendarDays } from 'lucide'
import { isoDate, partialDate, displayDate } from './events.js'

const dialog = document.querySelector('#calendar')
const month = dialog.querySelector('select')
const year = dialog.querySelector('input')
const days = dialog.querySelector('.days')
const previous = dialog.querySelector('#previousMonth')
const next = dialog.querySelector('#nextMonth')
const fullDate = new Intl.DateTimeFormat('sk-SK', { dateStyle: 'full' })
const monthName = new Intl.DateTimeFormat('sk-SK', { month: 'long' })
for (let i = 0; i < 12; i++) month.add(new Option(monthName.format(new Date(2026, i, 1)), i))

// Use local calendar components throughout, including in time zones west of UTC.
function formatted(date) {
  return [date.getDate(), date.getMonth() + 1, date.getFullYear()]
    .map((part, i) => String(part).padStart(i === 2 ? 4 : 2, '0')).join('.')
}

function openCalendar(input) {
  const iso = isoDate(input.value)
  const today = new Date()
  const selected = iso && new Date(iso + 'T12:00:00')
  let cursor = selected || today
  const partial = partialDate(input.value)
  if (partial) {
    cursor = new Date(today)
    const month = partial.month ? Number(partial.month) - 1 : today.getMonth()
    cursor.setFullYear(Number(partial.year ?? today.getFullYear()), month, 1)
  }

  function choose(date) {
    input.value = formatted(date)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    dialog.close()
    input.focus()
  }
  function show(date, focus = false) {
    const y = date.getFullYear()
    const m = date.getMonth()
    if (y < 1 || y > 9999) return
    cursor = date
    month.value = m
    year.value = y
    previous.disabled = y === 1 && m === 0
    next.disabled = y === 9999 && m === 11
    days.replaceChildren()
    const day = new Date(date)
    day.setDate(1)
    for (let i = 0; i < (day.getDay() + 6) % 7; i++) days.append(document.createElement('span'))
    while (day.getMonth() === m) {
      const current = new Date(day)
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = current.getDate()
      button.tabIndex = current.getDate() === date.getDate() ? 0 : -1
      button.setAttribute('aria-label', fullDate.format(current))
      button.setAttribute('aria-pressed', !!selected && formatted(current) === formatted(selected))
      if (formatted(current) === formatted(today)) button.setAttribute('aria-current', 'date')
      button.onclick = () => choose(current)
      days.append(button)
      day.setDate(day.getDate() + 1)
    }
    if (focus) days.querySelector('[tabindex="0"]').focus()
  }
  function moveMonth(y, m) {
    const date = new Date(cursor)
    date.setFullYear(y, m + 1, 0)
    date.setDate(Math.min(cursor.getDate(), date.getDate()))
    show(date)
  }
  previous.onclick = () => moveMonth(cursor.getFullYear(), cursor.getMonth() - 1)
  next.onclick = () => moveMonth(cursor.getFullYear(), cursor.getMonth() + 1)
  month.onchange = () => moveMonth(cursor.getFullYear(), Number(month.value))
  year.oninput = () => {
    if (year.validity.valid && year.value.length === 4) moveMonth(Number(year.value), cursor.getMonth())
  }
  year.onchange = () => {
    if (!year.validity.valid) year.value = cursor.getFullYear()
    if (Number(year.value) !== cursor.getFullYear()) moveMonth(Number(year.value), cursor.getMonth())
  }
  days.onkeydown = event => {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    if (!offset) return
    event.preventDefault()
    const date = new Date(cursor)
    date.setDate(date.getDate() + offset)
    show(date, true)
  }
  dialog.querySelector('#today').onclick = () => choose(today)
  show(cursor)
  dialog.showModal()
  days.querySelector('[tabindex="0"]').focus()
}

// Native date inputs render the browser's locale even on a Slovak page.
export function dateControl(input, title) {
  const wrapper = document.createElement('div')
  wrapper.className = 'dateControl'
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', 'Vybrať dátum · ' + title)
  button.append(createElement(CalendarDays))
  wrapper.append(input, button)
  input.type = 'text'
  input.placeholder = 'DD.MM.RRRR'
  input.title = 'Neznámu časť nahraď otáznikmi, napríklad ??.9.2026.'
  input.autocomplete = 'off'
  input.onblur = () => {
    const iso = isoDate(input.value)
    if (iso) input.value = iso.split('-').reverse().join('.')
  }
  input.onblur()
  button.setAttribute('aria-haspopup', 'dialog')
  button.onclick = () => openCalendar(input)
  input.onkeydown = event => {
    if (event.altKey && event.key === 'ArrowDown') {
      event.preventDefault()
      openCalendar(input)
    }
  }
  return wrapper
}

export function dateValue(input) {
  const iso = isoDate(input.value)
  return iso ? displayDate(iso) : input.value
}
