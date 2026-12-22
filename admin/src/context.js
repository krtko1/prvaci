import { AllSelection, NodeSelection, TextSelection } from 'prosemirror-state'
import { toggleMark } from 'prosemirror-commands'
import { undo, redo } from 'prosemirror-history'
import { CellSelection, isInTable } from 'prosemirror-tables'
import { createElement, Copy, Scissors, ClipboardPaste, Clipboard, Bold, Italic, Strikethrough, Code,
  Link2, Unlink, Image, Variable, Trash2, Pilcrow, Table, Undo2, Redo2, TextSelect, Eraser } from 'lucide'
import { editImage, editInline, editLink, linkRange } from './inserts.js'
import { schema } from './markdown.js'
import { shortcode } from './events.js'

const { nodes, marks } = schema
const menu = document.querySelector('#context')
// Chrome may open the menu before pointerup. Only a *new* press outside
// should dismiss it, even if the pointer drifts during the opening click.
document.addEventListener('pointerdown', event => {
  if (!menu.contains(event.target)) menu.hidePopover?.()
}, true)
document.querySelector('#scroll').addEventListener('wheel', () => menu.hidePopover?.(), { passive: true })
window.addEventListener('resize', () => menu.hidePopover?.())

// Keep ProseMirror atoms and link destinations when pasting our own rich
// selection. A fresh clipboard token prevents reusing it for unrelated text.
let recentCopy
async function copy(view, cut) {
  const { state } = view
  const slice = state.selection.content()
  const { dom, text } = view.serializeForClipboard(slice)
  const token = crypto.randomUUID()
  dom.firstElementChild?.setAttribute('data-guide-copy', token)
  for (const anchor of dom.querySelectorAll('a[title]')) {
    if (/^https?:\/\//i.test(anchor.title)) anchor.href = anchor.title
  }
  await navigator.clipboard.write([new ClipboardItem({
    'text/plain': new Blob([text], { type: 'text/plain' }),
    'text/html': new Blob([dom.innerHTML], { type: 'text/html' })
  })])
  recentCopy = { token, slice }
  if (cut && !view.isDestroyed && view.state === state) view.dispatch(state.tr.deleteSelection())
}

async function paste(view, plain) {
  const { state } = view
  const items = await navigator.clipboard.read()
  for (const item of items) {
    const type = (plain ? ['text/plain'] : ['text/html', 'image/png', 'text/plain']).find(t => item.types.includes(t))
    if (!type) continue
    const blob = await item.getType(type)
    const text = type.startsWith('text/') ? await blob.text() : null
    if (view.isDestroyed || view.state !== state) return
    if (type === 'image/png') editImage(view, null, null, new File([blob], 'obrazok.png', { type }))
    else if (type === 'text/html' && recentCopy && text.includes('data-guide-copy="' + recentCopy.token + '"'))
      view.dispatch(view.state.tr.replaceSelection(recentCopy.slice).scrollIntoView())
    else if (type === 'text/html') view.pasteHTML(text)
    else view.pasteText(text)
    return
  }
}

function insideSelection(view, point, pos) {
  const { selection } = view.state
  if (!view.hasFocus() || selection.empty || selection instanceof NodeSelection) return false
  if (!selection.ranges.some(({ $from, $to }) => $from.pos <= pos && pos <= $to.pos)) return false
  if (selection instanceof CellSelection) return true
  // Clicking empty space after selected text can resolve to its end position.
  const range = document.getSelection()
  return range?.rangeCount && [...range.getRangeAt(0).getClientRects()].some(rect =>
    rect.left <= point.left && point.left <= rect.right && rect.top <= point.top && point.top <= rect.bottom)
}

function selectTarget(view, target, point) {
  const { doc, tr } = view.state
  const atom = target.closest('img, .variable')
  if (atom) {
    const index = Array.prototype.indexOf.call(atom.parentNode.childNodes, atom)
    const pos = view.posAtDOM(atom.parentNode, index)
    view.dispatch(tr.setSelection(NodeSelection.create(doc, pos)))
    return true
  }
  let pos = view.posAtCoords(point)?.pos
  const cell = target.closest('td, th')
  if (cell) {
    // At a cell's padding the browser can return a caret in a neighbouring cell.
    const start = view.posAtDOM(cell, 0)
    const end = view.posAtDOM(cell, cell.childNodes.length)
    pos = Math.min(end, Math.max(start, pos ?? start))
  }
  if (pos == null) return false
  if (!insideSelection(view, point, pos)) {
    view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(pos))))
  }
  return true
}

export function openContext(view, event, catalog, paragraph, insertTable, tableCommands) {
  if (!menu.showPopover) return false
  const keyboard = event.type === 'keydown'
  const point = keyboard ? view.coordsAtPos(view.state.selection.from) : { left: event.clientX, top: event.clientY }
  if (!keyboard && !selectTarget(view, event.target, point)) return false
  event.preventDefault()
  view.focus()
  const { state } = view
  const { from, to, node, empty } = state.selection
  const table = isInTable(state)
  const inCode = state.selection.$from.parent.type === nodes.code_block
  const anchor = event.target.closest('a')
  const linkPos = anchor ? view.posAtDOM(anchor, 0) : keyboard ? from : undefined
  const link = linkPos !== undefined && linkRange(state, linkPos)
  const command = fn => () => fn(view.state, view.dispatch, view)
  menu.replaceChildren()
  function group() {
    if (menu.lastChild && menu.lastChild.tagName !== 'HR') menu.append(document.createElement('hr'))
  }
  function item(icon, label, action, shortcut = '', disabled = false) {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('role', 'menuitem')
    button.setAttribute('aria-label', label)
    button.tabIndex = -1
    button.disabled = disabled
    button.append(createElement(icon), label)
    if (shortcut) {
      const key = document.createElement('kbd')
      key.textContent = shortcut
      button.append(key)
    }
    button.onclick = () => {
      menu.hidePopover()
      if (view.isDestroyed) return
      if (view.state.doc !== state.doc) return
      view.focus()
      if (!view.state.selection.eq(state.selection)) view.dispatch(view.state.tr.setSelection(state.selection))
      action()
    }
    menu.append(button)
  }
  function clipboard(fn) {
    return () => fn().catch(() => alert('Schránka nie je dostupná. Použi klávesovú skratku alebo Shift a pravé tlačidlo myši.'))
  }
  if (node?.type === nodes.image) {
    item(Image, 'Upraviť obrázok', () => editImage(view, node, from))
    item(Trash2, 'Odstrániť obrázok', () => view.dispatch(view.state.tr.deleteSelection()))
  } else if (node?.type === nodes.hugo && /^(\{\{< var |<!--email_off-->)/.test(node.attrs.raw)) {
    item(Variable, node.attrs.raw.startsWith('<!--') ? 'Upraviť e-mail' : 'Zmeniť spoločný údaj',
      () => editInline(view, catalog, node, from))
    item(Trash2, 'Odstrániť z textu', () => view.dispatch(view.state.tr.deleteSelection()))
  }
  if (link?.mark) {
    item(Link2, 'Upraviť odkaz', () => editLink(view, catalog, linkPos), 'Ctrl+K')
    const href = link.mark.attrs.href
    const address = catalog.fields.find(field => shortcode(field) === href)?.value || href
    if (!address.startsWith('{{<')) item(Copy, 'Kopírovať adresu odkazu', clipboard(() => navigator.clipboard.writeText(address)))
    item(Unlink, 'Odstrániť odkaz', () => view.dispatch(view.state.tr.removeMark(link.from, link.to, marks.link)))
  }
  if (table) {
    group()
    for (const [name, action] of tableCommands) item(Table, name, command(action))
  }
  group()
  item(Scissors, 'Vystrihnúť', clipboard(() => copy(view, true)), 'Ctrl+X', empty)
  item(Copy, 'Kopírovať', clipboard(() => copy(view, false)), 'Ctrl+C', empty)
  item(ClipboardPaste, 'Prilepiť', clipboard(() => paste(view, false)), 'Ctrl+V')
  item(Clipboard, 'Prilepiť ako text', clipboard(() => paste(view, true)), 'Ctrl+Shift+V')
  if (!node && !inCode) {
    group()
    if (!empty) {
      for (const [mark, icon, name, key] of [[marks.strong, Bold, 'Tučné', 'Ctrl+B'], [marks.em, Italic, 'Kurzíva', 'Ctrl+I'],
        [marks.strike, Strikethrough, 'Prečiarknuté'], [marks.code, Code, 'Kód v texte']])
        item(icon, name, command(toggleMark(mark)), key)
      item(Eraser, 'Odstrániť formátovanie', () => {
        const tr = view.state.tr
        for (const mark of [marks.strong, marks.em, marks.code, marks.strike]) tr.removeMark(from, to, mark)
        view.dispatch(tr)
      })
    }
    if (!link?.mark) item(Link2, 'Vložiť odkaz', () => editLink(view, catalog), 'Ctrl+K')
    if (empty) {
      item(Variable, 'Vložiť spoločný údaj', () => editInline(view, catalog))
      item(Image, 'Vložiť obrázok', () => editImage(view))
      if (!table) item(Table, 'Vložiť tabuľku', command(insertTable))
      item(Pilcrow, 'Nový odsek za blokom', command(paragraph))
    }
  }
  group()
  item(Undo2, 'Späť', command(undo), 'Ctrl+Z', !undo(state))
  item(Redo2, 'Znova', command(redo), 'Ctrl+Y', !redo(state))
  item(TextSelect, 'Označiť všetko', () => view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc))), 'Ctrl+A')
  menu.onkeydown = e => {
    const buttons = [...menu.querySelectorAll('button:enabled')]
    const i = buttons.indexOf(document.activeElement)
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      menu.hidePopover()
      view.focus()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault()
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1)
      buttons[(next + buttons.length) % buttons.length].focus()
    }
  }
  menu.showPopover()
  menu.style.left = Math.max(6, Math.min(point.left, innerWidth - menu.offsetWidth - 8)) + 'px'
  menu.style.top = Math.max(6, Math.min(point.top, innerHeight - menu.offsetHeight - 8)) + 'px'
  menu.scrollTop = 0
  menu.querySelector('button:enabled').focus({ preventScroll: true })
  return true
}
