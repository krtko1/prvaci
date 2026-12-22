import { readdir, readFile } from 'node:fs/promises'
import { createApp } from './app.js'
import { guidePath } from './github.js'

const port = Number(process.env.PORT || 3000)
const origin = 'http://127.0.0.1:' + port
async function demo() {
  const paths = await readdir('../content', { recursive: true })
  const guides = []
  for (const name of paths) {
    const path = 'content/' + name
    if (guidePath.test(path)) guides.push({ path, source: await readFile('../' + path, 'utf8') })
  }
  const source = await readFile('../data/events.yaml', 'utf8')
  return { guides, shared: { path: 'data/events.yaml', source } }
}

createApp({ origin, demo }).listen(port, '127.0.0.1', () => console.log(origin + '/admin/'))
