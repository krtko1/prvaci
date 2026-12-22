import { metadata } from './markdown.js'

const $ = selector => document.querySelector(selector)
export const languages = { sk: 'Slovenčina', uk: 'Українська', en: 'English' }

export function describe(file) {
  const slug = file.path.split('.')[0]
  return { ...file, ...metadata(file.source), slug, lang: file.path.split('.')[1],
    section: slug.endsWith('/_index'), home: slug === 'content/_index' }
}

export const folder = file => file.slug.slice(0, file.slug.lastIndexOf('/'))
export const pageURL = file => '/' + file.lang + folder(file).slice('content'.length) + '/'

export function organize(files) {
  const sections = new Map(files.filter(f => f.section).map(f => [f.lang + '/' + folder(f), f]))
  const children = new Map()
  for (const file of files) {
    const dir = folder(file)
    file.parent = file.home ? undefined : sections.get(file.lang + '/' + dir.slice(0, dir.lastIndexOf('/')))
    if (!children.has(file.parent)) children.set(file.parent, [])
    children.get(file.parent).push(file)
  }
  const ordered = []
  function visit(parent) {
    const siblings = children.get(parent) || []
    siblings.sort((a, b) => Number(b.home) - Number(a.home) || a.weight - b.weight || a.path.localeCompare(b.path))
    for (const file of siblings) {
      file.depth = parent ? parent.depth + 1 : 0
      ordered.push(file)
      visit(file)
    }
  }
  visit(undefined)
  return ordered
}

export function hierarchy(file) {
  const titles = []
  for (let item = file; item && !item.home; item = item.parent) titles.unshift(item.title)
  return titles.join(' / ') || file.title
}

const cyrillic = { а:'a', б:'b', в:'v', г:'h', ґ:'g', д:'d', е:'e', є:'ie', ж:'zh', з:'z',
  и:'y', і:'i', ї:'i', й:'i', к:'k', л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s',
  т:'t', у:'u', ф:'f', х:'kh', ц:'ts', ч:'ch', ш:'sh', щ:'shch', ь:'', ю:'iu', я:'ia' }

export function pageSlug(title) {
  return title.toLowerCase().replace(/\p{Script=Cyrillic}/gu, letter => cyrillic[letter] ?? letter)
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/['’ʼ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function createPage(files, { original, language, section = false, parentFile }, open) {
  const dialog = $('#create')
  const lang = $('#pageLang')
  const title = $('#pageTitle')
  const parent = $('#parent')
  const slug = $('#slug')
  const error = $('#create [role=alert]')
  const available = Object.keys(languages).filter(code => !original ||
    !files.some(file => file.lang === code && folder(file) === folder(original)))
  if (!available.length) return alert('Táto stránka už má všetky preklady.')
  $('#create h2').textContent = original ? 'Nový preklad' : section ? 'Nová sekcia' : 'Nová stránka'
  $('#createHint').textContent = original ? 'Prelož názov a potom uprav text kópie v editore.' :
    section ? 'Sekcia má vlastný úvod a automaticky zobrazuje svoje stránky a podsekcie.' :
    'Vyber, kde sa má stránka zobrazovať. Text doplníš v editore.'
  lang.replaceChildren(...available.map(code => new Option(languages[code], code)))
  if (!original) lang.value = language
  title.value = original?.title || ''
  error.textContent = ''
  for (const field of [parent, slug]) {
    field.disabled = !!original
    field.parentElement.hidden = !!original
  }
  slug.value = ''
  function preview() {
    error.textContent = ''
    const dir = original ? folder(original) : parent.value + '/' + slug.value
    $('#pageAddress').textContent = '/' + lang.value + dir.slice('content'.length) + (original || slug.value ? '/' : '')
  }
  lang.onchange = () => {
    const sections = files.filter(file => file.section && file.lang === lang.value)
    parent.replaceChildren(...sections.map(file => new Option(file.home ? 'Hlavná stránka' : hierarchy(file),
      folder(file), false, file.slug === parentFile?.slug)))
    preview()
  }
  lang.onchange()
  parent.onchange = preview
  let manual = false
  slug.oninput = () => { manual = !!slug.value; preview() }
  title.oninput = () => {
    if (!manual) slug.value = pageSlug(title.value)
    preview()
  }
  $('#create form').onsubmit = e => {
    e.preventDefault()
    const base = original?.slug || [parent.value, slug.value, section ? '_index' : 'index'].join('/')
    const path = base + '.' + lang.value + '.md'
    if (!title.value.trim()) {
      error.textContent = 'Doplň názov.'
      return
    }
    const dir = base.slice(0, base.lastIndexOf('/'))
    if (files.some(file => folder(file) === dir && (file.lang === lang.value || file.slug !== base))) {
      error.textContent = 'Na tejto adrese už existuje stránka alebo sekcia. Zvoľ inú adresu.'
      return
    }
    const siblings = files.filter(f => f.lang === lang.value && f.parent && folder(f.parent) === parent.value)
    const weight = 1 + Math.max(0, ...siblings.map(f => f.weight))
    const source = original?.source || ['+++', 'title = ' + JSON.stringify(title.value.trim()), "summary = ''",
      'weight = ' + weight, 'draft = false', '+++', ''].join('\n')
    const file = describe({ path, sha: null, source })
    file.title = title.value.trim()
    dialog.close()
    open(file)
  }
  dialog.showModal()
}
