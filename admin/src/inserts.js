import { optimize } from './optimize.js'
import { parseGuide, schema } from './markdown.js'
import { shortcode } from './events.js'
import { createField, fieldOptions, fieldTitle } from './shared.js'
import { languages, pageURL, hierarchy } from './library.js'

const $ = selector => document.querySelector(selector)
const { nodes, marks } = schema

// Captions belong to individual occurrences. Only suggest examples from the
// current language, since even two links in one guide can use different cases.
function captions(files, lang, href) {
  const values = new Set()
  for (const file of files) {
    if (file.lang !== lang || !file.source.includes(href)) continue
    for (const { doc } of (file.guide || parseGuide(file.source)).parts) {
      let caption = ''
      const flush = () => {
        if (caption.trim()) values.add(caption.trim())
        caption = ''
      }
      doc.descendants(node => {
        if (node.isText && marks.link.isInSet(node.marks)?.attrs.href === href) caption += node.text
        else flush()
      })
      flush()
    }
  }
  return [...values]
}

export function linkRange(state, pos) {
  let { from, to } = state.selection
  const $pos = pos === undefined ? state.selection.$from : state.doc.resolve(pos)
  const mark = marks.link.isInSet($pos.nodeAfter?.marks || []) || marks.link.isInSet($pos.nodeBefore?.marks || [])
  if (mark && (pos !== undefined || from === to)) {
    let i = $pos.index()
    if (!mark.isInSet($pos.parent.maybeChild(i)?.marks || [])) i--
    let j = i + 1
    while (i > 0 && mark.isInSet($pos.parent.child(i - 1).marks)) i--
    while (j < $pos.parent.childCount && mark.isInSet($pos.parent.child(j).marks)) j++
    from = $pos.posAtIndex(i)
    to = $pos.posAtIndex(j)
  }
  return { from, to, mark }
}

export function editLink(view, catalog, pos, preferShared = false) {
  const { state, dispatch } = view
  const { fields, files, lang } = catalog
  let { from, to, mark } = linkRange(state, pos)
  const link = $('#link')
  const url = $('#url')
  const text = $('#linkText')
  const kind = $('#linkKind')
  const target = $('#linkTarget')
  const original = state.doc.textBetween(from, to, ' ')
  const href = mark?.attrs.href || ''
  const shared = fields.find(field => field.type === 'url' && shortcode(field) === href)
  const pages = files.map(file => {
    const url = pageURL(file)
    const ref = '{{< ref path="/' + file.path.slice('content/'.length) + '" lang="' + file.lang + '" >}}'
    return { ...file, url, href: ref === href ? ref : url }
  })
  const page = pages.find(page => page.href === href)
  function apply(href) {
    const tr = state.tr.removeMark(from, to, marks.link)
    if (href) {
      const caption = text.value.trim() || original || href
      if (caption !== original) {
        tr.insertText(caption, from, to)
        to = from + caption.length
      }
      tr.addMark(from, to, marks.link.create({ href, title: mark?.attrs.title }))
    }
    link.close()
    dispatch(tr)
    view.focus()
  }
  text.value = original
  text.lang = lang
  $('#linkLanguage').textContent = '· ' + languages[lang]
  url.value = shared || page ? '' : href
  url.setCustomValidity('')
  url.oninput = () => url.setCustomValidity('')
  kind.value = preferShared || shared ? 'shared' : page ? 'page' : 'manual'
  const selectedField = () => fields.find(field => field.path === target.value)
  function preview() {
    const field = selectedField()
    const page = pages.find(item => item.href === target.value)
    $('#linkPreview').textContent = field ? fieldTitle(field) + ' · ' + field.value : page?.url || ''
    const examples = field ? captions(files, lang, shortcode(field)) : []
    $('#captions').replaceChildren(...examples.map(caption => new Option(caption, caption)))
    text.placeholder = examples[0] || page?.title || (kind.value === 'manual' ? 'Voliteľný' : 'Zadaj text odkazu')
    text.setCustomValidity('')
  }
  function choose(selected) {
    const manual = kind.value === 'manual'
    const common = kind.value === 'shared'
    url.parentElement.hidden = url.disabled = !manual
    $('#linkChoices').hidden = target.disabled = manual
    $('#createLink').hidden = !common || !catalog.available
    $('#targetLabel').textContent = common ? 'Spoločný odkaz' : 'Stránka'
    text.required = !manual
    target.replaceChildren()
    if (common) {
      fieldOptions(target, fields.filter(field => field.type === 'url'), selected || shared?.path)
    } else if (!manual) {
      if (!page) target.append(new Option('Vyber stránku…', ''))
      for (const code of new Set([lang, ...pages.map(item => item.lang)])) {
        const section = document.createElement('optgroup')
        section.label = languages[code]
        for (const item of pages.filter(page => page.lang === code))
          section.append(new Option(item.depth > 2 ? hierarchy(item) : item.title, item.href, false, item === page))
        target.append(section)
      }
    }
    preview()
  }
  kind.onchange = () => choose()
  target.onchange = preview
  text.oninput = () => text.setCustomValidity('')
  $('#createLink').onclick = () => createField(fields, 'link', field => {
    fields.push(field)
    choose(field.path)
  })
  choose()
  $('#removeLink').hidden = !mark
  $('#removeLink').onclick = () => apply(null)
  link.querySelector('form').onsubmit = e => {
    e.preventDefault()
    if (kind.value !== 'manual') {
      if (!text.value.trim()) {
        text.setCustomValidity('Zadaj text odkazu v jazyku návodu.')
        return text.reportValidity()
      }
      return apply(kind.value === 'shared' ? shortcode(selectedField()) : target.value)
    }
    const value = url.value.trim()
    if (!value || (!/^(https?:\/\/|mailto:|tel:|\.{0,2}\/|#)[^\s<>"]+$/i.test(value) && value !== href)) {
      url.setCustomValidity('Použi webovú adresu s https://, relatívnu cestu, mailto: alebo tel:.')
      return url.reportValidity()
    }
    apply(value)
  }
  link.showModal()
  if (url.disabled) text.select()
  else url.select()
  return true
}

export function editInline(view, catalog, node, pos) {
  const { fields } = catalog
  const raw = node?.attrs.raw || ''
  const mail = raw.match(/<a href="mailto:([^"]+)">/)
  const dialog = $('#inline')
  const key = $('#eventKey')
  const email = $('#email')
  $('#inline h2').textContent = mail ? 'E-mail' : 'Spoločný údaj'
  $('#eventControls').hidden = key.disabled = !!mail
  email.parentElement.hidden = email.disabled = !mail
  email.value = mail?.[1] || ''
  const options = path => fieldOptions(key, fields.filter(field => field.type !== 'url' || shortcode(field) === raw), path, true)
  options(fields.find(field => shortcode(field) === raw)?.path)
  $('#createInline').hidden = !catalog.available
  $('#createInline').onclick = () => createField(fields, 'inline', field => {
    fields.push(field)
    options(field.path)
  })
  $('#insertSharedLink').hidden = !!node
  $('#insertSharedLink').onclick = () => {
    dialog.close()
    editLink(view, catalog, undefined, true)
  }
  $('#inline form').onsubmit = e => {
    e.preventDefault()
    const next = mail ? '<!--email_off--><a href="mailto:' + email.value + '">' + email.value + '</a><!--/email_off-->'
      : shortcode({ path: key.value })
    const item = nodes.hugo.create({ raw: next }, null, node?.marks)
    const tr = view.state.tr
    view.dispatch(node ? tr.replaceWith(pos, pos + node.nodeSize, item) : tr.replaceSelectionWith(item))
    dialog.close()
    view.focus()
  }
  dialog.showModal()
}

export const uploads = new Map()
export function resetImages() {
  for (const media of uploads.values()) URL.revokeObjectURL(media.url)
  uploads.clear()
}
export function attachedImages(source) {
  return [...uploads.values()].filter(item => source.includes('](' + item.path.slice(6) + ')'))
}

export function editImage(view, node, pos, pastedFile) {
  const dialog = $('#image')
  const src = $('#imageSrc')
  const alt = $('#imageAlt')
  const upload = $('#imageFile')
  src.value = node?.attrs.src || ''
  alt.value = node?.attrs.alt || ''
  upload.value = ''
  const error = $('#imageError')
  error.textContent = ''
  const send = $('#image .primary')
  const summary = $('#size')
  summary.textContent = ''
  send.disabled = false
  let optimized
  upload.onchange = async () => {
    const file = upload.files[0]
    if (!file) return
    src.value = ''
    error.textContent = ''
    summary.textContent = 'Optimalizujem obrázok…'
    send.disabled = true
    try {
      const result = await optimize(file)
      if (upload.files[0] !== file) return
      optimized = result
      summary.textContent = result.detail
      send.disabled = false
    } catch (reason) {
      if (upload.files[0] !== file) return
      summary.textContent = ''
      error.textContent = reason.message
    }
  }
  src.oninput = () => {
    upload.value = ''
    optimized = null
    summary.textContent = error.textContent = ''
    send.disabled = false
  }
  $('#image form').onsubmit = async e => {
    e.preventDefault()
    let path = src.value.trim()
    if (optimized) {
      const { file, ext } = optimized
      const reader = new FileReader()
      const content = await new Promise(resolve => {
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.onerror = () => resolve(null)
        reader.readAsDataURL(file)
      })
      if (!dialog.open) return
      if (!content) {
        error.textContent = 'Súbor sa nepodarilo načítať.'
        return
      }
      path = '/uploads/' + crypto.randomUUID() + '.' + ext
      uploads.set(path, { path: 'static' + path, url: URL.createObjectURL(file), size: file.size, content })
    } else if (!/^(https:\/\/|\.{0,2}\/|[\w-])[^\s<>"\\]*$/i.test(path) || /^(?!https:)[^/]*:/i.test(path)) {
      error.textContent = 'Vyber obrázok alebo vlož adresu s https:// či relatívnu cestu.'
      return
    }
    const image = nodes.image.create({ src: path, alt: alt.value, title: node?.attrs.title }, null, node?.marks)
    const tr = view.state.tr
    view.dispatch(node ? tr.replaceWith(pos, pos + node.nodeSize, image) : tr.replaceSelectionWith(image))
    dialog.close()
    view.focus()
  }
  dialog.showModal()
  if (pastedFile) {
    const data = new DataTransfer()
    data.items.add(pastedFile)
    upload.files = data.files
    upload.onchange()
  }
}

export function imageURL(path, file) {
  if (uploads.has(path)) return uploads.get(path).url
  const base = 'https://raw.githubusercontent.com/krtko1/prvaci/master/'
  if (path.startsWith('/')) return base + 'static' + path
  if (URL.canParse(path, base + file.path)) {
    const src = new URL(path, base + file.path)
    if (src.protocol === 'https:') return src.href
  }
}
