import { animation } from './animation.js'
import express from 'express'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { github, library, Problem, submit } from './github.js'

const nonce = () => randomBytes(32).toString('base64url')

async function exchange(params) {
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { Accept: 'application/json' },
    body: new URLSearchParams(params), signal: AbortSignal.timeout(15000)
  })
  const { access_token, scope } = await response.json()
  if (!access_token || !scope?.split(',').includes('public_repo'))
    throw new Problem(401, 'GitHub nepovolil úpravu verejných repozitárov.')
  return access_token
}

export function createApp({ origin, clientId, secret, getToken = exchange, connect = github, demo }) {
  const app = express()
  app.disable('x-powered-by')
  const router = express.Router()
  app.use('/admin', router)
  const callback = origin + '/admin/auth/callback'
  const secure = origin.startsWith('https://')
  const cookie = (secure ? '__Host-' : '') + 'navody'
  const options = { httpOnly: true, sameSite: 'lax', secure, path: '/' }
  const sessions = new Map()

  function persist(res, values, minutes) {
    const id = nonce()
    const maxAge = minutes * 60000
    if (sessions.size >= 4096) sessions.delete(sessions.keys().next().value)
    sessions.set(id, { ...values, expires: Date.now() + maxAge })
    res.cookie(cookie, id, { ...options, maxAge })
  }
  setInterval(() => {
    for (const [id, session] of sessions) if (session.expires <= Date.now()) sessions.delete(id)
  }, 60000).unref()

  router.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; img-src 'self' blob: https:"
    })
    if (req.method === 'POST' && req.get('Origin') !== origin) return res.sendStatus(403)
    req.sid = req.get('Cookie')?.split(/;\s*/).find(c => c.startsWith(cookie + '='))?.slice(cookie.length + 1)
    const session = sessions.get(req.sid)
    if (session?.expires > Date.now()) req.session = session
    next()
  })

  router.get('/auth/login', (req, res) => {
    if (demo) return res.sendStatus(403)
    const state = nonce()
    const verifier = nonce()
    sessions.delete(req.sid)
    persist(res, { state, verifier }, 10)
    const params = new URLSearchParams({
      client_id: clientId, redirect_uri: callback, scope: 'public_repo', state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url')
    })
    res.redirect('https://github.com/login/oauth/authorize?' + params)
  })
  router.get('/auth/callback', async (req, res) => {
    const { state, code } = req.query
    if (!req.session?.state || req.session.state !== state || typeof code !== 'string')
      return res.redirect('/admin/?login=failed')
    sessions.delete(req.sid)
    try {
      const token = await getToken({
        client_id: clientId, client_secret: secret, code,
        redirect_uri: callback, code_verifier: req.session.verifier
      })
      const { login } = await connect(token)('/user')
      persist(res, { token, login }, 480)
      res.redirect('/admin/')
    } catch {
      res.redirect('/admin/?login=failed')
    }
  })
  router.post('/auth/logout', (req, res) => {
    sessions.delete(req.sid)
    res.clearCookie(cookie, options).sendStatus(204)
  })

  router.get('/api/session', (req, res) => res.json(demo ?
    { login: 'Lokálna ukážka', demo: true } : { login: req.session?.login || null }))
  router.use('/api', (req, res, next) => {
    if (!demo && !req.session?.token) throw new Problem(401, 'Prihlás sa znova cez GitHub.')
    next()
  })
  router.get('/api/guides', async (req, res) => {
    res.json(demo ? await demo() : await library(connect(req.session.token)))
  })
  router.post('/api/animation', express.raw({ type: ['image/gif', 'image/webp'], limit: '24mb' }), async (req, res) => {
    res.type('image/webp').send(await animation(req.body))
  })
  router.post('/api/pulls', express.json({ limit: '13mb' }), async (req, res) => {
    if (demo) return res.sendStatus(403)
    if (req.body?.login !== req.session.login)
      throw new Problem(409, 'Prihlásený účet sa zmenil. Pred odoslaním sa prihlás pôvodným účtom.')
    if (req.session.sending) throw new Problem(409, 'Odoslanie už prebieha.')
    req.session.sending = true
    try {
      res.status(201).json(await submit(connect(req.session.token), req.body || {}))
    } finally {
      req.session.sending = false
    }
  })
  router.use(express.static(fileURLToPath(new URL('./dist', import.meta.url))))
  router.use((error, req, res, next) => {
    if (error instanceof Problem) {
      if (error.status === 401) sessions.delete(req.sid)
      return res.status(error.status).json({ error: error.message, recovery: error.recovery })
    }
    console.error('Request failed', req.path, error.name)
    res.status(500).json({ error: 'Požiadavka zlyhala. Skús to znova o chvíľu.' })
  })
  return app
}
