const formats = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
export const sizeLabel = size => (size / 1024).toLocaleString('sk', { maximumFractionDigits: 1 }) + ' KiB'

async function animated(file) {
  const response = await fetch('/admin/api/animation', { method: 'POST', body: file })
  if (!response.ok) throw new Error('Animáciu sa nepodarilo spracovať. Skontroluj súbor alebo zmenši počet snímok.')
  return response.blob()
}

export async function optimize(file) {
  if (!formats[file.type] || file.size > 24 * 1024 * 1024)
    throw new Error('Vyber PNG, JPEG, GIF alebo WebP do 24 MiB.')
  const header = new TextDecoder('latin1').decode(await file.slice(0, 65536).arrayBuffer())
  const animation = file.type === 'image/gif' || (file.type === 'image/webp' && header.includes('ANIM'))
  const apng = file.type === 'image/png' && header.includes('acTL')
  const bitmap = await createImageBitmap(file)
  const { width, height } = bitmap
  const scale = Math.min(1, 1920 / Math.max(width, height))
  let result
  try {
    if (animation) {
      // Canvas only exposes a single frame, so encode the whole animation on the server.
      result = await animated(file)
    } else if (apng) {
      result = file
    } else {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      result = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.84))
    }
  } finally {
    bitmap.close()
  }
  if (!result) throw new Error('Spracovanie obrázka zlyhalo.')
  if (scale === 1 && file.size <= result.size) result = file
  if (result.size > 8 * 1024 * 1024) throw new Error('Obrázok aj po úprave presahuje 8 MiB.')
  const preview = await createImageBitmap(result)
  const dimensions = preview.width + ' × ' + preview.height
  preview.close()
  const ext = formats[result.type]
  const detail = dimensions + ' · ' + ext.toUpperCase() + ' · ' + sizeLabel(file.size) +
    (result === file ? ' (pôvodný súbor)' : ' → ' + sizeLabel(result.size))
  return { file: result, ext, detail }
}
