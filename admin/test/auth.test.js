import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createApp } from '../app.js'

test('login uses one-time state and PKCE, rotates the session and checks POST origins', async t => {
  const origin = 'https://navody.example'
  let params
  const app = createApp({
    origin, clientId: 'client', secret: 'secret',
    getToken: async values => { params = values; return 'private-token' },
    connect: token => async path => {
      assert.equal(path, '/user')
      assert.equal(token, 'private-token')
      return { login: 'student' }
    }
  })
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const call = (path, cookie = '', postOrigin) => fetch('http://127.0.0.1:' + server.address().port + '/admin/' + path, {
    redirect: 'manual', method: postOrigin ? 'POST' : 'GET', headers: { cookie, origin: postOrigin || origin }
  })
  assert.equal((await call('api/guides')).status, 401)
  const login = await call('auth/login')
  const initial = login.headers.get('set-cookie').split(';')[0]
  const url = new URL(login.headers.get('location'))
  assert.equal(url.searchParams.get('redirect_uri'), origin + '/admin/auth/callback')
  assert.equal(url.searchParams.get('scope'), 'public_repo')
  await call('auth/callback?state=wrong&code=test', initial)
  assert.equal(params, undefined)
  const callback = 'auth/callback?state=' + url.searchParams.get('state') + '&code=test'
  const success = await call(callback, initial)
  assert.equal(success.headers.get('location'), '/admin/')
  assert.equal(createHash('sha256').update(params.code_verifier).digest('base64url'), url.searchParams.get('code_challenge'))
  const cookie = success.headers.get('set-cookie')
  assert.match(cookie, /^__Host-navody=.*HttpOnly; Secure; SameSite=Lax/)
  const session = cookie.split(';')[0]
  assert.notEqual(initial, session)
  assert.equal((await call(callback, initial)).headers.get('location'), '/admin/?login=failed')
  assert.deepEqual(await (await call('api/session', session)).json(), { login: 'student' })
  assert.equal((await call('api/pulls', session, 'https://example.net')).status, 403)
  assert.equal((await call('auth/logout', session, origin)).status, 204)
  assert.equal((await call('api/guides', session)).status, 401)
})
