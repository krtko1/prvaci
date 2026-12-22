import { createApp } from './app.js'

const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: secret,
  ADMIN_ORIGIN: origin = 'https://navody.sluzby.fmph.uniba.sk' } = process.env
if (!clientId || !secret) throw new Error('Nastav GITHUB_CLIENT_ID a GITHUB_CLIENT_SECRET.')
if (new URL(origin).origin !== origin ||
    !/^https:\/\//.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  throw new Error('ADMIN_ORIGIN musí byť HTTPS adresa bez cesty alebo lokálna adresa.')

const server = createApp({ origin, clientId, secret }).listen(process.env.PORT || 3000)

// As PID 1 in the container, finish active requests before exiting.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(() => process.exit(0)))
}
