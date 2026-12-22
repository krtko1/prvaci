import sharp from 'sharp'
import { Problem } from './github.js'

export async function animation(data) {
  try {
    if (!Buffer.isBuffer(data) || !(data.toString('ascii', 0, 3) === 'GIF' ||
        data.toString('ascii', 8, 12) === 'WEBP')) throw new Error()
    const image = sharp(data, { animated: true, limitInputPixels: 48_000_000 })
    const { pages, format } = await image.metadata()
    if (pages > 300 || !['gif', 'webp'].includes(format)) throw new Error()
    return await image.resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84, effort: 3 }).toBuffer()
  } catch {
    throw new Problem(400, 'Neplatná alebo príliš veľká animácia.')
  }
}
