import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { animation } from '../animation.js'
import { updateEvents, eventFields } from '../src/events.js'

test('changing shared values preserves YAML comments and whitespace', () => {
  const source = 'zapis:\n  datum: "zajtra"  # poznámka\n  link: https://uniba.sk\n'
  const fields = eventFields(source)
  assert.equal(updateEvents(source, fields, new Map([['events.zapis.datum', 'dnes']])), source.replace('zajtra', 'dnes'))
})

test('animated GIF keeps both frames and delays in WebP', async () => {
  const gif = await sharp(Buffer.from([255, 0, 0, 255, 0, 0, 255, 255]), {
    raw: { width: 1, height: 2, channels: 4, pageHeight: 1 }
  }).gif({ delay: [120, 150], loop: 0 }).toBuffer()
  const info = await sharp(await animation(gif), { animated: true }).metadata()
  assert.equal(info.format, 'webp')
  assert.equal(info.pages, 2)
  assert.deepEqual(info.delay, [120, 150])
  await assert.rejects(animation(Buffer.from('<html>')), { status: 400 })
})
