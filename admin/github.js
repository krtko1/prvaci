import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import sharp from 'sharp'
import { appendEvent, ensureUnused, shortcode, validateEvents } from './src/events.js'

export const repo = 'krtko1/prvaci'
const base = 'master'
const upstream = `/repos/${repo}`
export const guidePath = /^content\/([a-zA-Z0-9_-]+\/)*_?index\.(sk|uk|en)\.md$/
const maxBytes = 256 * 1024

export class Problem extends Error {
  constructor(status, message, recovery) {
    super(message)
    this.status = status
    this.recovery = recovery
  }
}

export function github(token) {
  return async (path, method = 'GET', body) => {
    const response = await fetch('https://api.github.com' + path, {
      method,
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'fmfi-navody-admin'
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) {
      const messages = {
        401: 'Prihlásenie vypršalo. Prihlás sa znova.',
        403: 'GitHub odmietol prístup. Skontroluj oprávnenia alebo skús neskôr.',
        404: 'GitHub nenašiel požadovaný obsah.',
        422: 'GitHub odmietol zmenu. Skontroluj vetvu alebo existujúci fork.'
      }
      throw new Problem(response.status, messages[response.status] || 'Nepodarilo sa spojiť s GitHubom.')
    }
    return response.json()
  }
}

async function snapshot(api) {
  const { sha, commit } = await api(`${upstream}/commits/${base}`)
  const { tree, truncated } = await api(`${upstream}/git/trees/${commit.tree.sha}?recursive=1`)
  if (truncated) throw new Problem(502, 'Zoznam súborov z GitHubu nie je úplný.')
  return { sha, paths: new Set(tree.map(f => f.path)), treeSha: commit.tree.sha, files: tree.filter(f => f.mode === '100644' && f.type === 'blob' &&
    (guidePath.test(f.path) || f.path === 'data/events.yaml')) }
}

// Cache only immutable blobs from the public upstream. Never cache user credentials here.
const cache = new Map()
async function readFile(api, file) {
  if (file.size > maxBytes) throw new Problem(413, 'Súbor je príliš veľký.')
  if (!cache.has(file.sha)) {
    const { content } = await api(`${upstream}/git/blobs/${file.sha}`)
    if (cache.size >= 128) cache.delete(cache.keys().next().value)
    cache.set(file.sha, Buffer.from(content, 'base64').toString('utf8'))
  }
  return cache.get(file.sha)
}

export async function library(api) {
  return readLibrary(api, (await snapshot(api)).files)
}

async function readLibrary(api, files) {
  const guides = []
  let shared
  for (let i = 0; i < files.length; i += 4) {
    await Promise.all(files.slice(i, i + 4).map(async file => {
      const source = await readFile(api, file)
      if (file.path === 'data/events.yaml') {
        shared = { path: file.path, sha: file.sha, source }
      } else guides.push({ path: file.path, sha: file.sha, source })
    }))
  }
  return { guides, shared }
}

async function personalFork(api, user, repository) {
  const fork = await api(upstream + '/forks', 'POST', { default_branch_only: true })
  if (fork.owner.id !== user.id || !fork.fork) throw new Problem(409, 'Neplatný fork.')
  const target = '/repos/' + fork.full_name
  // GitHub creates forks asynchronously. Check ownership and network before writing.
  for (let i = 0; i < 10; i++) {
    await delay(1000)
    try {
      const info = await api(target)
      if (info.owner.id !== user.id || info.source?.id !== repository.id)
        throw new Problem(409, 'Fork nepatrí k repozitáru návodov.')
      if (info.size > 0) return target
    } catch (error) {
      if (error.status !== 404) throw error
    }
  }
  throw new Problem(503, 'GitHub ešte pripravuje fork. Skús odoslanie o chvíľu zopakovať.')
}

async function checkImages(images, source, paths) {
  if (!Array.isArray(images) || images.length > 10) throw new Problem(400, 'Priveľa obrázkov.')
  let bytes = 0
  for (const image of images) {
    const ext = typeof image?.path === 'string' && image.path.match(/^static\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/)?.[1]
    if (!ext || paths.has(image.path) || !source.includes('](' + image.path.slice(6) + ')') ||
        typeof image.content !== 'string') throw new Problem(400, 'Neplatný obrázok.')
    paths.add(image.path)
    const data = Buffer.from(image.content, 'base64')
    bytes += data.length
    if (bytes > 8 * 1024 * 1024) throw new Problem(413, 'Obrázky môžu mať spolu najviac 8 MiB.')
    try {
      const expected = ext === 'jpg' ? 'jpeg' : ext
      const { format } = await sharp(data).metadata()
      if (format !== expected) throw new Error()
    } catch {
      throw new Problem(400, 'Neplatný obrázok alebo formát nezodpovedá prípone.')
    }
  }
}

function checkNewPage(path, paths) {
  const [, dir, kind] = path.match(/^(content\/.*?)(_?index)\.(?:sk|uk|en)\.md$/)
  const alternate = kind === 'index' ? '_index' : 'index'
  if (paths.has(path) || ['sk', 'uk', 'en'].some(lang => paths.has(dir + alternate + '.' + lang + '.md')))
    throw new Problem(409, 'Na tejto adrese už existuje stránka alebo sekcia.')
  paths.add(path)
}

export async function submit(api, { path, sha, source, title, images = [], pages = [], shared: extra }) {
  if (typeof title !== 'string' || !title.trim() || title.length > 150 || /[\r\n]/.test(title) || !Array.isArray(pages))
    throw new Problem(400, 'Skontroluj názov návrhu a zoznam súborov.')

  const documents = [{ path, sha, source }, ...pages]
  const paths = new Set()
  for (const doc of documents) {
    if (typeof doc?.path !== 'string' || (doc.path !== 'data/events.yaml' && !guidePath.test(doc.path)) ||
        paths.has(doc.path) || (doc.sha === undefined && sha !== null) || typeof doc.source !== 'string' || !doc.source.trim() || Buffer.byteLength(doc.source) > maxBytes)
      throw new Problem(400, 'Skontroluj adresy a obsah súborov v návrhu.')
    paths.add(doc.path)
  }
  const current = await snapshot(api)
  const shared = paths.has('data/events.yaml')
  const guides = documents.filter(doc => doc.path !== 'data/events.yaml')
  let removed = []
  // Validate every revision against the same snapshot before writing any blob.
  for (const doc of documents) {
    const data = doc.path === 'data/events.yaml'
    if (!data && (doc.sha === null || (doc.sha === undefined && sha === null))) {
      checkNewPage(doc.path, current.paths)
      continue
    }
    const file = current.files.find(file => file.path === doc.path)
    if (!file || file.sha !== doc.sha)
      throw new Problem(409, 'Súbor ' + doc.path + ' sa na GitHube zmenil. Stiahni si svoje úpravy a prenes ich do aktuálnej verzie.')
    const original = await readFile(api, file)
    if (doc.source === original) throw new Problem(400, 'V súbore ' + doc.path + ' nie sú žiadne zmeny.')
    if (data) {
      try { removed = validateEvents(original, doc.source) }
      catch (error) { throw new Problem(400, error.message) }
    }
  }
  if (removed.length) {
    const upstream = await readLibrary(api, current.files)
    const finalGuides = [...upstream.guides.filter(file => !paths.has(file.path)), ...guides]
    try { ensureUnused(finalGuides, removed) }
    catch (error) { throw new Problem(409, error.message) }
  }
  const combined = guides.map(doc => doc.source).join('\n')
  await checkImages(images, combined, current.paths)
  const entries = documents.map(doc => ({ path: doc.path, mode: '100644', type: 'blob', content: doc.source }))
  if (extra !== undefined) {
    if (shared || !Array.isArray(extra?.additions) || !extra.additions.length || extra.additions.length > 100)
      throw new Problem(400, 'Neplatný zoznam spoločných údajov.')
    const data = current.files.find(file => file.path === 'data/events.yaml')
    if (!data || extra.sha !== data.sha)
      throw new Problem(409, 'Spoločné údaje sa zmenili. Stiahni si úpravy a prenes ich do aktuálnej verzie.')
    const original = await readFile(api, data)
    let content = original
    try {
      for (const field of extra.additions) {
        const path = 'events.' + field.group + '.' + field.name
        if (!combined.includes(shortcode({ path }))) throw new Error()
        content = appendEvent(content, field)
        if (Buffer.byteLength(content) > maxBytes) throw new Error()
      }
      if (validateEvents(original, content).length) throw new Error()
    } catch {
      throw new Problem(400, 'Skontroluj nové spoločné údaje a ich použitie v návode.')
    }
    entries.push({ path: data.path, mode: '100644', type: 'blob', content })
  }
  const user = await api('/user')
  const repository = await api(upstream)
  const direct = repository.permissions?.push
  const target = direct ? upstream : await personalFork(api, user, repository)
  const branch = 'navody-' + randomUUID()
  const head = direct ? branch : user.login + ':' + branch

  // Build the commit on the exact upstream snapshot, even for an outdated fork.
  // GitHub supplies the authenticated user's author and committer identity.
  for (const image of images) {
    const blob = await api(target + '/git/blobs', 'POST', { encoding: 'base64', content: image.content })
    entries.push({ path: image.path, mode: '100644', type: 'blob', sha: blob.sha })
  }
  const tree = await api(target + '/git/trees', 'POST', {
    base_tree: current.treeSha, tree: entries
  })
  const commit = await api(target + '/git/commits', 'POST', {
    message: title.trim(), tree: tree.sha, parents: [current.sha]
  })
  await api(target + '/git/refs', 'POST', { ref: 'refs/heads/' + branch, sha: commit.sha })
  try {
    const pr = await api(upstream + '/pulls', 'POST', {
      title: title.trim(), base, head, body: 'Úprava cez editor FMFI návodov.\n\n' + entries.map(doc => '- `' + doc.path + '`').join('\n')
    })
    return { url: pr.html_url, number: pr.number }
  } catch {
    throw new Problem(502, 'Zmena je uložená vo vetve. Dokonči alebo skontroluj pull request na GitHube.',
      `https://github.com/${repo}/compare/${base}...${head}?expand=1`)
  }
}
