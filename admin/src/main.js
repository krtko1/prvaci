import 'prosemirror-view/style/prosemirror.css'
import './style.css'
import { createIcons, createElement, GitPullRequest, Search, CircleUserRound, LogOut,
  Menu, Download, Plus, FileCode, Languages, CalendarDays, Link2, FolderPlus, Trash2, ArrowUp, ArrowDown, FileText, FolderOpen, House } from 'lucide'
import { zipSync, strToU8 } from 'fflate'
import { attachedImages, resetImages } from './inserts.js'
import { sizeLabel } from './optimize.js'
import { describe, createPage, organize, hierarchy, folder, pageURL } from './library.js'
import { sharedEditor } from './shared.js'
import { eventFields, ensureUnused, validateEvents, shortcode, appendEvent } from './events.js'
import { diffLines } from 'diff'
import { parseGuide, serializeGuide } from './markdown.js'
import { mount } from './editor.js'

const $ = selector => document.querySelector(selector)
createIcons({ nameAttr: 'data-icon', icons: { GitPullRequest, Search, CircleUserRound, LogOut, Menu, Download, Plus, FileCode, Languages, CalendarDays, Link2, FolderPlus, Trash2, ArrowUp, ArrowDown } })
const workspace = $('#workspace')
const changes = $('#changes')
const send = $('#send')
const lang = $('#lang')
const search = $('#search')
let session, catalog, shared, files, current, guide, dirty = false
let reviewed, defaultMessage = ''

async function request(path, data) {
  const response = await fetch('/admin/' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  } : {})
  if (response.status === 204) return
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error), { recovery: result.recovery, status: response.status })
  return result
}

function modified(file) {
  return file.sha === null || file.source !== file.original
}

function pending() {
  const batch = files.filter(modified)
  if (shared && modified(shared)) batch.push(shared)
  return batch
}

// Inline additions are provisional until a guide actually references them.
// Keep the manually edited YAML separate so undo can drop unused additions.
function refreshFields() {
  const manual = eventFields(shared.manual)
  catalog.fields = [...manual, ...catalog.fields.filter(f => !f.range && !manual.some(item => item.path === f.path))]
}

function syncShared() {
  if (!shared) return
  const additions = catalog.fields.filter(field => !field.range && files.some(file => file.source.includes(shortcode(field))))
  shared.source = additions.reduce(appendEvent, shared.manual)
  shared.additions = additions
}

function changed(value) {
  const wasModified = modified(current)
  if (current === shared) {
    shared.manual = shared.source = value
    shared.additions = []
  } else {
    current.source = serializeGuide(guide)
    current.title = guide.title.trim() || 'Bez názvu'
    syncShared()
  }
  updateStatus()
  const crumb = hierarchy(current)
  if (wasModified !== modified(current) || $('#crumb').textContent !== crumb) navigation()
  $('#crumb').textContent = crumb
}

function updateStatus() {
  const count = pending().length
  dirty = !!count
  $('#review').disabled = !dirty
  $('#status').textContent = dirty ? 'Zmenené súbory · ' + count : ''
  $('#shared').classList.toggle('draft', !!shared && modified(shared))
}

function validPage(file) {
  const doc = file.guide
  return doc.title.trim() && !doc.parts.some(p => p.question !== null && !p.question.trim())
}

window.onbeforeunload = event => {
  if (dirty) {
    event.preventDefault()
    event.returnValue = true
  }
}

function openGuide(file, draft, keepMenu = false) {
  const isShared = file === shared
  const isNew = file.sha === null
  if (isNew && !files.includes(file)) {
    files = organize([...files, file])
    search.value = ''
  }
  if (current === shared && shared && !isShared) refreshFields()
  $('#draftBar').hidden = !isNew
  if (isNew) {
    $('#draftTitle').textContent = file.section ? 'Nová sekcia' : 'Nová stránka'
    $('#addChild').hidden = !file.section
    $('#draftAddress').textContent = pageURL(file)
  }
  current = file
  if (!keepMenu) workspace.classList.remove('drawer')
  $('#fields').hidden = !isShared
  $('#visual').hidden = isShared
  $('#translate').hidden = isShared
  $('#shared').classList.toggle('selected', isShared)
  if (isShared) {
    if (draft !== undefined) changed(draft)
    sharedEditor(file.source, files, changed, file.original)
  } else {
    lang.value = file.lang
    if (draft !== undefined) file.guide = parseGuide(draft)
    if (!file.guide) {
      file.guide = parseGuide(file.source)
      if (isNew) file.guide.title = file.title
    }
    guide = file.guide
    for (const key of ['title', 'summary']) {
      const field = $('#' + key)
      field.hidden = guide[key] === undefined
      field.value = guide[key] || ''
      field.oninput = () => {
        guide[key] = field.value.replace(/[\r\n]/g, ' ')
        changed()
      }
    }
    catalog.files = files
    catalog.lang = file.lang
    mount(guide, file, catalog, changed)
    changed()
  }
  $('#crumb').textContent = hierarchy(file)
  $('#scroll').scrollTop = 0
  navigation()
}

$('#block').addEventListener('click', event => {
  if (event.target.closest('button')) $('#block').close()
}, true)
$('#shared').onclick = () => {
  if (current !== shared) openGuide(shared)
}
function create(options) {
  if (options.original && !validPage(current)) return alert('Pred prekladom doplň názov a text každej otázky.')
  createPage(files, { language: lang.value, ...options }, file => openGuide(file))
}
$('#newPage').onclick = () => create({ parentFile: current.section ? current : current.parent })
$('#addChild').onclick = () => create({ parentFile: current, language: current.lang })
$('#newSection').onclick = () => create({ section: true, parentFile: current.section ? current : undefined })
$('#translate').onclick = () => create({ original: current })

function restore(file) {
  file.source = file.original
  if (file === shared) {
    shared.manual = shared.original
    shared.additions = []
    catalog.fields = eventFields(shared.original)
  } else {
    delete file.guide
    Object.assign(file, describe({ path: file.path, sha: file.sha, source: file.source }))
  }
}

function discard(file) {
  const remove = files.filter(item => item.sha === null && (item === file ||
    (file.sha === null && file.section && item.lang === file.lang && folder(item).startsWith(folder(file) + '/'))))
  if (file === shared) {
    const keys = new Set(eventFields(shared.original).map(field => field.path))
    const added = eventFields(shared.source).map(field => field.path).filter(path => !keys.has(path))
    try { ensureUnused(files, added) }
    catch { return alert('Nové údaje sa používajú v návodoch. Najprv z nich odstráň odkazy.') }
  }
  const prompt = remove.length > 1 ? 'Zahodiť sekciu aj všetky rozpracované stránky v nej?' : 'Zahodiť zmeny v „' + file.title + '“?'
  if (!confirm(prompt)) return
  changes.close()
  if (file.sha !== null) restore(file)
  files = organize(files.filter(item => !remove.includes(item)))
  if (current === shared) refreshFields()
  syncShared()
  const target = remove.includes(current) ? file.parent || files.find(item => item.lang === file.lang) : current
  openGuide(target)
  updateStatus()
}
$('#discardDraft').onclick = () => discard(current)
$('#source').onclick = () => {
  const dialog = $('#sourceDialog')
  const error = $('#sourceDialog [role=alert]')
  const raw = $('#raw')
  error.textContent = ''
  raw.value = current.source
  $('#sourceDialog form').onsubmit = event => {
    event.preventDefault()
    if (current.source === raw.value) return dialog.close()
    try {
      if (current === shared) {
        ensureUnused(files, validateEvents(shared.original, raw.value))
        const nextKeys = new Set(eventFields(raw.value).map(field => field.path))
        ensureUnused(files, eventFields(shared.source).map(field => field.path).filter(path => !nextKeys.has(path)))
      } else {
        const parsed = parseGuide(raw.value)
        const tags = raw.value.match(/^\{\{< \/?collapsible-section\b/gm) || []
        if (tags.length !== 2 * parsed.parts.filter(p => p.question !== null).length)
          throw new Error('Skontroluj začiatky a konce rozbaľovacích otázok.')
      }
      openGuide(current, raw.value)
      dialog.close()
    } catch (reason) {
      error.textContent = reason.message
    }
  }
  dialog.showModal()
}

function navigation() {
  const nav = $('nav')
  nav.replaceChildren()
  const query = search.value.toLocaleLowerCase().trim()
  for (const file of files) {
    if (file.lang !== lang.value || !file.title.toLocaleLowerCase().includes(query)) continue
    const button = document.createElement('button')
    button.className = file.section ? 'group' : 'leaf'
    button.dataset.depth = Math.min(file.depth, 4)
    if (modified(file)) button.classList.add('draft')
    button.title = hierarchy(file)
    button.append(createElement(file.home ? House : file.section ? FolderOpen : FileText), file.title)
    if (file === current) button.setAttribute('aria-current', 'page')
    button.onclick = () => {
      if (current !== file) openGuide(file)
      workspace.classList.remove('drawer')
    }
    nav.append(button)
  }
  if (!nav.children.length) nav.textContent = 'Nenašli sa žiadne návody.'
}

search.oninput = navigation
lang.onchange = () => {
  search.value = ''
  const options = files.filter(file => file.lang === lang.value)
  openGuide(options.find(file => file.slug === current.slug) || options.find(file => !file.section) || options[0], undefined, true)
}
$('#menu').onclick = () => workspace.classList.add('drawer')
$('#shade').onclick = () => workspace.classList.remove('drawer')
$('#logout').onclick = async () => {
  if (dirty && !confirm('Odhlásiť sa a zahodiť všetky neodoslané zmeny?')) return
  await request('auth/logout', {})
  dirty = false
  location.assign('/admin/')
}
function proposal() {
  const batch = pending()
  const index = batch.indexOf(current)
  if (index > 0) {
    batch.splice(index, 1)
    batch.unshift(current)
  }
  const images = attachedImages(batch.filter(file => file !== shared).map(file => file.source).join('\n'))
  return { batch, images }
}

$('#download').onclick = () => {
  const a = document.createElement('a')
  const { batch, images } = proposal()
  const first = batch[0] || current
  const name = first.path.split('/').slice(1).join('-')
  if (images.length || batch.length > 1) {
    const bundle = {}
    for (const file of batch) bundle[file.path] = strToU8(file.source)
    for (const image of images) bundle[image.path] = Uint8Array.from(atob(image.content), c => c.charCodeAt(0))
    a.href = URL.createObjectURL(new Blob([zipSync(bundle, { level: 0 })], { type: 'application/zip' }))
    a.download = batch.length > 1 ? 'zmeny-navodov.zip' : name + '.zip'
  } else {
    a.href = URL.createObjectURL(new Blob([first.source], { type: 'text/plain' }))
    a.download = name
  }
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
for (const button of document.querySelectorAll('.cancel')) button.onclick = () => button.closest('dialog').close()
$('#review').onclick = () => {
  const { batch, images } = proposal()
  if (!batch.length) return
  if (images.length > 10 || images.reduce((sum, item) => sum + item.size, 0) > 8388608)
    return alert('Do návrhu sa zmestí najviac 10 obrázkov s celkovou veľkosťou 8 MiB.')
  for (const file of batch) {
    if (file !== shared && !validPage(file)) {
      openGuide(file)
      return alert('Doplň názov a text každej otázky.')
    }
    if (file === shared) {
      try { ensureUnused(files, validateEvents(shared.original, shared.source)) }
      catch (error) {
        openGuide(shared)
        return alert(error.message)
      }
    }
  }
  const first = batch[0]
  $('#changes h2').textContent = batch.length > 1 ? 'Kontrola zmien · ' + batch.length : 'Kontrola zmien'
  $('#filename').textContent = first.path
  $('#filename').hidden = batch.length > 1
  const action = first.sha === null ? (first.section ? 'Nová sekcia' : 'Nová stránka') : 'Úprava návodu'
  const title = batch.length > 1 ? 'Úpravy návodov – ' + batch.length + (batch.length < 5 ? ' súbory' : ' súborov') :
    first === shared ? 'Úprava spoločných údajov' : action + ' – ' + first.title
  const message = $('#message')
  if (!message.value || message.value === defaultMessage) message.value = title.slice(0, 150)
  defaultMessage = title.slice(0, 150)
  reviewed = { batch, images }
  $('#diff').replaceChildren()
  $('#diff').scrollTop = 0
  function showDiff(before, after) {
    for (const chunk of diffLines(before, after)) {
      if (!chunk.added && !chunk.removed) continue
      const block = document.createElement('div')
      block.className = chunk.added ? 'added' : 'removed'
      block.textContent = chunk.value.trimEnd().split('\n').map(line => (chunk.added ? '+ ' : '− ') + line).join('\n')
      $('#diff').append(block)
    }
  }
  for (const file of batch) {
    const row = document.createElement('div')
    row.className = 'reviewFile'
    const jump = document.createElement('button')
    jump.type = 'button'
    jump.textContent = file.path
    jump.title = 'Otvoriť v editore'
    jump.onclick = () => { changes.close(); openGuide(file) }
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.append(createElement(Trash2), 'Zahodiť')
    remove.setAttribute('aria-label', 'Zahodiť zmeny · ' + file.title)
    remove.onclick = () => discard(file)
    row.append(jump, remove)
    $('#diff').append(row)
    showDiff(file.original || '', file.source)
  }
  for (const image of images) {
    const line = document.createElement('div')
    line.className = 'added'
    line.textContent = '+ ' + image.path + ' · ' + sizeLabel(image.size)
    $('#diff').append(line)
  }
  $('#notice').textContent = session.demo ? 'Lokálna ukážka. Zmeny si môžeš stiahnuť v hornej lište.' :
    `Návrh bude verejný pod účtom @${session.login}. Ak nemáš právo zápisu, použije sa tvoj fork alebo sa vytvorí nový.`
  $('#error').replaceChildren()
  send.disabled = false
  changes.showModal()
}
changes.onsubmit = async event => {
  event.preventDefault()
  const cancel = changes.querySelector('.cancel')
  send.disabled = cancel.disabled = true
  $('#diff').inert = true
  changes.oncancel = e => e.preventDefault()
  $('#notice').textContent = 'Vytváram vetvu, commit a pull request…'
  $('#error').replaceChildren()
  try {
    const { batch, images } = reviewed
    const inlineOnly = shared && shared.manual === shared.original && shared.additions.length && batch.some(file => file !== shared)
    const [first, ...pages] = batch.filter(file => file !== shared || !inlineOnly)
      .map(({ path, sha, source }) => ({ path, sha, source }))
    const result = await request('api/pulls', {
      ...first, pages, title: $('#message').value, login: session.login,
      shared: inlineOnly ? { sha: shared.sha, additions: shared.additions } : undefined,
      images: images.map(({ path, content }) => ({ path, content }))
    })
    files = organize(files.filter(file => file.sha !== null))
    for (const file of files) restore(file)
    if (shared) restore(shared)
    resetImages()
    $('#message').value = ''
    reviewed = null
    dirty = false
    changes.close()
    const anchor = $('#success a')
    anchor.href = result.url
    anchor.textContent = 'Otvoriť PR #' + result.number
    $('#success').showModal()
    openGuide(current.sha === null ? files.find(f => f.lang === current.lang) : current)
    updateStatus()
  } catch (error) {
    $('#notice').textContent = ''
    $('#error').textContent = error.message
    if (error.recovery || error.status === 401) {
      const anchor = document.createElement('a')
      anchor.href = error.recovery || '/admin/auth/login'
      anchor.target = '_blank'
      anchor.rel = 'noopener'
      anchor.textContent = error.recovery ? 'Pokračovať na GitHube' : 'Prihlásiť sa v novej karte'
      $('#error').append(' ', anchor)
    }
    send.disabled = !!error.recovery
  } finally {
    $('#diff').inert = false
    cancel.disabled = false
    changes.oncancel = null
  }
}

async function start() {
  session = await request('api/session')
  if (!session.login) {
    $('#loading').textContent = location.search.includes('login=failed') ? 'Prihlásenie sa nepodarilo. Skús to znova.' : ''
    $('#login').hidden = false
    return
  }
  const data = await request('api/guides')
  shared = data.shared && { ...data.shared, title: 'Spoločné údaje', original: data.shared.source,
    manual: data.shared.source, additions: [] }
  catalog = { available: !!shared, fields: shared ? eventFields(shared.source) : [] }
  $('#shared').hidden = !shared
  files = organize(data.guides.map(file => describe({ ...file, original: file.source })))
  $('#user').textContent = session.login
  if (session.demo) {
    $('#logout').hidden = true
    send.hidden = true
  }
  $('#landing').hidden = true
  workspace.hidden = false
  openGuide(files.find(f => f.lang === 'sk' && !f.section) || files[0])
}

start().catch(error => {
  workspace.hidden = true
  $('#landing').hidden = false
  $('#loading').textContent = error.message
  $('#login').hidden = false
})
