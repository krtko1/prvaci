import { openContext } from './context.js'
import { EditorState, TextSelection } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { baseKeymap, setBlockType, toggleMark, lift, wrapIn } from 'prosemirror-commands'
import { keymap } from 'prosemirror-keymap'
import { buildKeymap } from 'prosemirror-example-setup'
import { wrapInList, liftListItem } from 'prosemirror-schema-list'
import { history, undo, redo } from 'prosemirror-history'
import { addRowAfter, addColumnAfter, deleteRow, deleteColumn, deleteTable, goToNextCell,
  isInTable, tableEditing } from 'prosemirror-tables'
import { createElement, Undo2, Redo2, Bold, Italic, Strikethrough, Link2, List, ListOrdered,
  ChevronDown, Ellipsis, Quote, Code, SquareCode, Image, Table, Variable, Pilcrow } from 'lucide'
import { createPart, label, schema } from './markdown.js'
import { shortcode } from './events.js'
import { fieldTitle } from './shared.js'
import { editImage, editInline, editLink, imageURL } from './inserts.js'

const { nodes, marks } = schema
const $ = selector => document.querySelector(selector)
const toolbar = $('#toolbar')
const container = $('#body')
const blockType = $('#blockType')
const controls = []
const views = new Set()
let active, catalog

function inBlock(type) {
  const { $from } = active.state.selection
  for (let i = $from.depth; i > 0; i--) if ($from.node(i).type === type) return true
  return false
}

function refresh() {
  const parent = active?.state.selection.$from.parent
  const table = active && isInTable(active.state)
  blockType.disabled = !active || table
  blockType.value = parent?.type === nodes.heading ? parent.attrs.level : parent?.type === nodes.code_block ? 'code' : 'p'
  $('#tableTools').hidden = !table
  for (const { button, selected } of controls) {
    button.disabled = !active
    if (selected) button.setAttribute('aria-pressed', !!active && selected())
  }
}

// Plain title, summary and question fields have no ProseMirror selection.
// The toolbar must not keep applying changes to the previously focused answer.
$('#visual').addEventListener('focusin', event => {
  if (event.target instanceof HTMLTextAreaElement) {
    active = null
    refresh()
  }
})

function run(command) {
  if (!active) return
  active.focus()
  command(active.state, active.dispatch)
  refresh()
}

function tool(icon, name, command, selected) {
  const button = document.createElement('button')
  button.title = name
  button.setAttribute('aria-label', name)
  button.append(createElement(icon))
  button.onmousedown = e => e.preventDefault()
  button.onclick = () => run(command)
  toolbar.append(button)
  controls.push({ button, selected })
}

function paragraph(state, dispatch) {
  const { $to } = state.selection
  const pos = $to.after(1)
  const tr = state.tr.insert(pos, nodes.paragraph.create())
  dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
}

function insertTable(state, dispatch) {
  if (isInTable(state)) return
  const row = type => nodes.table_row.create(null, Array.from({ length: 3 }, () => type.create()))
  const table = nodes.table.create(null, [row(nodes.table_header), row(nodes.table_cell), row(nodes.table_cell)])
  const tr = state.tr.replaceSelectionWith(table)
  tr.doc.descendants((node, pos) => {
    if (node === table) tr.setSelection(TextSelection.create(tr.doc, pos + 3))
  })
  dispatch(tr.scrollIntoView())
}

function removeTable(state, dispatch) {
  if (confirm('Odstrániť celú tabuľku?')) return deleteTable(state, dispatch)
  return false
}

const tableCommands = [['Pridať riadok', addRowAfter], ['Pridať stĺpec', addColumnAfter],
  ['Vymazať riadok', deleteRow], ['Vymazať stĺpec', deleteColumn], ['Odstrániť tabuľku', removeTable]]
for (const [name, command] of tableCommands) {
  const button = document.createElement('button')
  button.textContent = name
  button.onmousedown = e => e.preventDefault()
  button.onclick = () => run(command)
  $('#tableTools').append(button)
}
blockType.onchange = () => {
  const value = blockType.value
  run(value === 'p' ? setBlockType(nodes.paragraph) : value === 'code' ? setBlockType(nodes.code_block) :
    setBlockType(nodes.heading, { level: Number(value) }))
}
tool(Undo2, 'Späť (Ctrl+Z)', undo)
tool(Redo2, 'Znova (Ctrl+Y)', redo)
tool(Pilcrow, 'Nový odsek za blokom', paragraph)
for (const [type, icon, name] of [[marks.strong, Bold, 'Tučné (Ctrl+B)'], [marks.em, Italic, 'Kurzíva (Ctrl+I)'],
  [marks.strike, Strikethrough, 'Prečiarknuté'], [marks.code, Code, 'Kód v texte']]) {
  tool(icon, name, toggleMark(type), () => type.isInSet(active.state.storedMarks || active.state.selection.$from.marks()))
}
tool(Link2, 'Odkaz (Ctrl+K)', () => editLink(active, catalog))
for (const [type, icon, name] of [[nodes.bullet_list, List, 'Odrážky'], [nodes.ordered_list, ListOrdered, 'Číslovaný zoznam']]) {
  tool(icon, name, (state, dispatch) =>
    (inBlock(type) ? liftListItem(nodes.list_item) : wrapInList(type, { tight: true }))(state, dispatch),
  () => inBlock(type))
}
tool(Quote, 'Citácia', (state, dispatch) => (inBlock(nodes.blockquote) ? lift : wrapIn(nodes.blockquote))(state, dispatch),
  () => inBlock(nodes.blockquote))
tool(SquareCode, 'Blok kódu', (state, dispatch) =>
  setBlockType(inBlock(nodes.code_block) ? nodes.paragraph : nodes.code_block)(state, dispatch), () => inBlock(nodes.code_block))
tool(Table, 'Vložiť tabuľku', insertTable)
tool(Image, 'Vložiť obrázok', () => editImage(active))
tool(Variable, 'Vložiť spoločný údaj', () => editInline(active, catalog))

function editor(area, part, file, changed) {
  const view = new EditorView(area, {
    state: EditorState.create({ doc: part.doc, plugins: [
      history(), keymap({ 'Mod-k': () => editLink(view, catalog), 'Tab': goToNextCell(1), 'Shift-Tab': goToNextCell(-1),
        'Mod-Shift-Enter': paragraph, ...buildKeymap(schema) }), keymap(baseKeymap), tableEditing()
    ] }),
    attributes: { 'aria-label': 'Text návodu', role: 'textbox', 'aria-multiline': 'true', lang: file.lang },
    markViews: {
      link(mark) {
        const dom = document.createElement('a')
        const field = catalog.fields.find(item => shortcode(item) === mark.attrs.href)
        dom.title = field ? fieldTitle(field) + ' · ' + field.value : mark.attrs.href
        return { dom }
      }
    },
    nodeViews: {
      hugo(node) {
        const dom = document.createElement('span')
        dom.className = 'variable'
        const field = catalog.fields.find(item => shortcode(item) === node.attrs.raw)
        dom.title = field ? fieldTitle(field) : node.attrs.raw
        dom.textContent = field?.value ?? label(node.attrs.raw)
        return { dom }
      },
      image(node) {
        const dom = document.createElement('img')
        dom.alt = node.attrs.alt || ''
        const src = imageURL(node.attrs.src, file)
        if (src) dom.src = src
        return { dom }
      }
    },
    handleClickOn(view, pos, node, nodePos) {
      if (node.type === nodes.image) editImage(view, node, nodePos)
      else if (node.type === nodes.hugo && /^(\{\{< var |<!--email_off-->)/.test(node.attrs.raw))
        editInline(view, catalog, node, nodePos)
      else return false
      return true
    },
    handleClick(view, pos, event) {
      const anchor = event.target.closest('a')
      if (anchor) return editLink(view, catalog, view.posAtDOM(anchor, 0))
      return false
    },
    handleDOMEvents: {
      focus() { active = view; refresh() },
      mousedown(view, event) {
        // Keep the browser from moving focus (and the table toolbar) before
        // contextmenu can resolve the click against the original layout.
        if (event.button !== 2 || event.shiftKey || !HTMLElement.prototype.showPopover) return false
        event.preventDefault()
        return true
      },
      contextmenu(view, event) {
        if (event.shiftKey || event.pointerType === 'touch') return false
        active = view
        return openContext(view, event, catalog, paragraph, insertTable, tableCommands)
      },
      keydown(view, event) {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
          return openContext(view, event, catalog, paragraph, insertTable, tableCommands)
        return false
      },
      paste(view, event) {
        const image = [...event.clipboardData.files].find(file => file.type.startsWith('image/'))
        if (!image) return false
        event.preventDefault()
        editImage(view, null, null, image)
        return true
      },
      drop(view, event) {
        const image = [...event.dataTransfer.files].find(file => file.type.startsWith('image/'))
        if (!image) return false
        event.preventDefault()
        const point = view.posAtCoords({ left: event.clientX, top: event.clientY })
        if (point) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(point.pos))))
        editImage(view, null, null, image)
        return true
      }
    },
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr))
      if (tr.docChanged) {
        part.doc = view.state.doc
        changed()
      }
      refresh()
    }
  })
  views.add(view)
  return view
}

export function mount(guide, file, values, changed) {
  for (const view of views) view.destroy()
  views.clear()
  active = null
  catalog = values
  container.replaceChildren()
  const parts = guide.parts

  function insert(index, question) {
    const part = createPart(question)
    parts.splice(index, 0, part)
    render(part, true)
    changed()
  }
  function render(part, added = false) {
    const section = document.createElement('div')
    const area = document.createElement('div')
    const row = document.createElement('div')
    const more = document.createElement('button')
    const isQuestion = part.question !== null
    section.className = isQuestion ? 'question' : 'prose'
    container.insertBefore(section, container.children[parts.indexOf(part)] || null)
    section.append(row, area)
    let question
    if (isQuestion) {
      const toggle = document.createElement('button')
      toggle.append(createElement(ChevronDown))
      toggle.setAttribute('aria-label', 'Rozbaliť alebo zbaliť odpoveď')
      question = document.createElement('textarea')
      question.rows = 1
      question.value = part.question
      question.placeholder = 'Napíš otázku'
      question.setAttribute('aria-label', 'Otázka')
      question.oninput = () => {
        part.question = question.value.replace(/[\r\n]/g, ' ')
        changed()
      }
      area.hidden = !added && !!active
      toggle.setAttribute('aria-expanded', !area.hidden)
      toggle.onclick = () => {
        area.hidden = !area.hidden
        toggle.setAttribute('aria-expanded', !area.hidden)
        if (!area.hidden) view.focus()
        else if (active === view) {
          active = null
          refresh()
        }
      }
      row.append(toggle, question)
    }
    const view = editor(area, part, file, changed)
    more.title = isQuestion ? 'Možnosti otázky' : 'Možnosti textu'
    more.setAttribute('aria-label', more.title)
    more.append(createElement(Ellipsis))
    row.append(more)
    more.onclick = () => {
      const dialog = $('#block')
      const index = parts.indexOf(part)
      $('#block h2').textContent = part.question || 'Textový blok'
      $('#up').disabled = index === 0
      $('#down').disabled = index === parts.length - 1
      function move(by) {
        const other = container.children[index + by]
        if (by < 0) other.before(section)
        else other.after(section)
        parts.splice(index, 1)
        parts.splice(index + by, 0, part)
        more.scrollIntoView({ block: 'center' })
        changed()
      }
      $('#up').onclick = () => move(-1)
      $('#down').onclick = () => move(1)
      $('#before').onclick = () => insert(index, null)
      $('#after').onclick = () => insert(index + 1, null)
      $('#newQuestion').onclick = () => insert(index + 1, '')
      $('#remove').onclick = () => {
        if (!confirm(isQuestion ? 'Odstrániť otázku aj s odpoveďou?' : 'Odstrániť celý textový blok?')) return
        parts.splice(index, 1)
        views.delete(view)
        if (active === view) active = null
        view.destroy()
        section.remove()
        if (!parts.length) insert(0, null)
        changed()
        refresh()
      }
      dialog.showModal()
    }
    if (!area.hidden && (!active || added)) active = view
    if (added) {
      refresh()
      if (question) question.focus()
      else view.focus()
      section.scrollIntoView({ block: 'center' })
    }
  }
  for (const part of parts) render(part)
  refresh()
  $('#add').onclick = () => insert(parts.length, '')
  $('#addText').onclick = () => insert(parts.length, null)
}
