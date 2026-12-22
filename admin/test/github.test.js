import test from 'node:test'
import assert from 'node:assert/strict'
import { submit, repo } from '../github.js'

const upstream = '/repos/' + repo
const file = { path: 'content/zapis/index.sk.md', sha: 'original', mode: '100644', type: 'blob' }
const edit = { path: file.path, sha: file.sha, source: 'Úprava', title: 'Návrh' }
const user = { id: 2, login: 'student' }

function mock({ push = true, failPull = false } = {}) {
  const writes = []
  async function api(path, method, data) {
    if (method === 'POST') writes.push({ path, data })
    switch (path) {
      case '/user': return user
      case upstream: return { id: 1, permissions: { push } }
      case upstream + '/commits/master': return { sha: 'base', commit: { tree: { sha: 'base-tree' } } }
      case upstream + '/git/trees/base-tree?recursive=1': return { tree: [file] }
      case upstream + '/git/blobs/original': return { content: Buffer.from('Original').toString('base64') }
      case upstream + '/forks': return { owner: user, fork: true, full_name: 'student/fork' }
      case '/repos/student/fork': return { owner: user, source: { id: 1 }, size: 20 }
      case upstream + '/pulls':
        if (failPull) throw Error()
        return { number: 42, html_url: 'https://github.com/' + repo + '/pull/42' }
      default: return { sha: path.split('/').pop() }
    }
  }
  return { api, writes }
}

for (const push of [true, false]) {
  test(push ? 'writer creates a new branch' : 'contributor writes to a personal fork', async () => {
    const { api, writes } = mock({ push })
    const result = await submit(api, { ...edit, author: 'other', base: 'other' })
    assert.equal(result.number, 42)
    const target = push ? upstream : '/repos/student/fork'
    if (!push) assert.equal(writes.shift().path, upstream + '/forks')
    assert.deepEqual(writes.map(w => w.path), [
      target + '/git/trees', target + '/git/commits', target + '/git/refs', upstream + '/pulls'
    ])
    const [tree, commit, ref, pull] = writes.map(w => w.data)
    assert.equal(tree.base_tree, 'base-tree')
    assert.deepEqual(tree.tree, [{ path: edit.path, type: 'blob', mode: '100644', content: edit.source }])
    assert.deepEqual(commit, { message: edit.title, parents: ['base'], tree: 'trees' })
    assert.match(ref.ref, /^refs\/heads\/navody-/)
    assert.equal(ref.sha, 'commits')
    assert.equal(pull.base, 'master')
    assert.equal(pull.head, (push ? '' : user.login + ':') + ref.ref.slice(11))
  })
}

test('invalid paths, missing files, stale snapshots and empty changes never write', async () => {
  const { api, writes } = mock()
  for (const change of [{ path: '../index.sk.md' }, { path: 'content/../index.sk.md' },
    { path: '.github/workflows/build.yml' }, { path: 'content/missing/index.en.md' },
    { sha: 'old' }, { source: 'Original' }]) {
    await assert.rejects(submit(api, { ...edit, ...change }), e => [400, 409].includes(e.status))
  }
  assert.equal(writes.length, 0)
})

test('failure after creating a branch provides a recovery link', async () => {
  const { api } = mock({ failPull: true })
  await assert.rejects(submit(api, edit), e => e.recovery.startsWith('https://github.com/' + repo + '/compare/master...navody-'))
})

test('create a translation and its image in a single tree', async () => {
  const { api, writes } = mock()
  const path = 'static/uploads/c762fb27-baf7-4a05-aa76-2731a99c52bb.png'
  const content = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='
  const source = '+++\ntitle = "Map"\n+++\n\n![Map](' + path.slice(6) + ')'
  const document = { ...edit, sha: null, path: 'content/zapis/index.en.md', source, images: [{ path, content }] }
  await submit(api, document)
  assert.deepEqual(writes[0], { path: upstream + '/git/blobs', data: { encoding: 'base64', content } })
  assert.equal(writes[1].data.tree[0].path, document.path)
  assert.deepEqual(writes[1].data.tree[1], { path, sha: 'blobs', mode: '100644', type: 'blob' })
})

test('cannot overwrite guides on creation, attach unrelated files or submit arbitrary paths', async () => {
  const { api, writes } = mock()
  for (const change of [{ sha: null }, { sha: null, path: 'content/zapis/_index.sk.md' },
    { sha: null, path: 'data/events.yaml' }, { sha: null, path: 'content/../index.sk.md' },
    { images: [{ path: 'static/index.html', content: 'bWFw' }] },
    { images: [{ path: 'static/uploads/c762fb27-baf7-4a05-aa76-2731a99c52bb.png', content: 'bWFw' }] }]) {
    await assert.rejects(submit(api, { ...edit, ...change }), e => [400, 409].includes(e.status))
  }
  assert.equal(writes.length, 0)
})

test('shared values check versions and refuse deletion when a translation uses the key', async () => {
  const { api, writes } = mock()
  const item = { ...file, path: 'data/events.yaml', sha: 'events' }
  const eventsApi = (path, method, data) => {
    if (path.includes('/git/trees/base-tree')) return { tree: [item, { ...file, path: 'content/zapis/index.uk.md', sha: 'uk-ref' }] }
    if (path.endsWith('/git/blobs/uk-ref')) return { content: Buffer.from('{{< var "events.zapis.datum" >}}').toString('base64') }
    if (path.endsWith('/git/blobs/events')) return { content: Buffer.from('zapis:\n  datum: "1.1.2026"\n  miesto: "A"').toString('base64') }
    return api(path, method, data)
  }
  const change = { ...edit, ...item, source: 'zapis:\n  datum: "2.1.2026"' }
  await assert.rejects(submit(eventsApi, { ...change, sha: 'old' }), { status: 409 })
  await assert.rejects(submit(eventsApi, { ...change, source: 'zapis:\n  inak: "2.1."' }), { status: 409 })
  assert.equal(writes.length, 0)
  await submit(eventsApi, change)
  assert.equal(writes[0].data.tree[0].path, item.path)
})

test('add only referenced shared data to the same commit, after checking both file versions', async () => {
  const { api, writes } = mock()
  const data = { ...file, path: 'data/events.yaml', sha: 'shared-base' }
  const both = (path, method, body) => {
    if (path.includes('/git/trees/base-tree')) return { tree: [file, data] }
    if (path.endsWith('/git/blobs/shared-base')) return { content: Buffer.from('zapis:\n  miesto: "A" # keep').toString('base64') }
    return api(path, method, body)
  }
  const map = { group: 'zapis', name: 'link_mapa', value: 'https://example.org/map' }
  const added = { sha: data.sha, additions: [map] }
  const change = { ...edit, source: '[Карта]({{< var "events.zapis.link_mapa" >}})', shared: added }
  await assert.rejects(submit(both, { ...change, shared: { ...added, sha: 'old' } }), { status: 409 })
  await assert.rejects(submit(both, { ...change, source: 'unused' }), { status: 400 })
  for (const additions of [[map, map], [{ ...map, value: 'invalid' }], [{ ...map, name: 'miesto' }]]) {
    await assert.rejects(submit(both, { ...change, source: change.source + ' {{< var "events.zapis.miesto" >}}',
      shared: { ...added, additions } }), { status: 400 })
  }
  assert.equal(writes.length, 0)
  await submit(both, change)
  const { tree } = writes[0].data
  assert.deepEqual(tree.map(item => item.path), [file.path, data.path])
  assert.equal(tree[1].content, 'zapis:\n  miesto: "A" # keep\n  link_mapa: "https://example.org/map"\n')
})

test('new sections and their pages share one commit and cannot overwrite any file', async () => {
  const { api, writes } = mock()
  const section = { ...edit, path: 'content/campus/_index.sk.md', sha: null }
  const page = { path: 'content/campus/map/index.sk.md', source: 'Mapa' }
  for (const pages of [[file], [page, page], [section], [{ ...page, path: 'content/campus/index.sk.md' }],
    [{ ...page, path: 'data/events.yaml' }], [{ ...page, path: '../README.md' }], [{ ...page, source: '' }]]) {
    await assert.rejects(submit(api, { ...section, pages }), error => [400, 409].includes(error.status))
  }
  await assert.rejects(submit(api, { ...edit, pages: [page] }), { status: 400 })
  assert.equal(writes.length, 0)
  await submit(api, { ...section, pages: [page] })
  assert.deepEqual(writes[0].data.tree.map(entry => entry.path), [section.path, page.path])
  assert.equal(writes.filter(write => write.path.endsWith('/git/commits')).length, 1)
})

test('mixed edits check every revision before writes and validate removed data against the final guides', async () => {
  const { api, writes } = mock()
  const uk = { ...file, path: 'content/zapis/index.uk.md', sha: 'uk-before' }
  const events = { ...file, path: 'data/events.yaml', sha: 'events-before' }
  const server = (path, method, data) => {
    if (path.includes('/git/trees/base-tree')) return { tree: [file, uk, events] }
    if (path.endsWith('/git/blobs/uk-before')) return { content: Buffer.from('{{< var "events.zapis.miesto" >}}').toString('base64') }
    if (path.endsWith('/git/blobs/events-before')) return { content: Buffer.from('zapis:\n  miesto: "A"\n  cena: "1"').toString('base64') }
    return api(path, method, data)
  }
  const yaml = { ...events, source: 'zapis:\n  cena: "2"' }
  const page = { path: 'content/mapa/index.sk.md', sha: null, source: 'Mapa' }
  const translation = { ...uk, source: 'Нове місце' }
  for (const pages of [[yaml], [page, { ...translation, sha: 'old' }], [page, translation, { ...yaml, sha: 'old' }],
    [translation, yaml, { ...page, source: '{{< var "events.zapis.miesto" >}}' }], [translation, translation]]) {
    await assert.rejects(submit(server, { ...edit, pages }), error => [400, 409].includes(error.status))
  }
  assert.equal(writes.length, 0)
  await submit(server, { ...edit, pages: [page, translation, yaml] })
  assert.deepEqual(writes[0].data.tree.map(entry => entry.path), [edit.path, page.path, uk.path, events.path])
  assert.equal(writes.filter(write => write.path.endsWith('/git/commits')).length, 1)
  assert.equal(writes.filter(write => write.path.endsWith('/pulls')).length, 1)
})
