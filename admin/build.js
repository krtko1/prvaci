import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'

await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/main.js'], bundle: true, external: ['/admin/*'], minify: true,
  outdir: 'dist', target: 'es2022', loader: { '.woff2': 'file' }
})
await copyFile('src/index.html', 'dist/index.html')
const assets = '../themes/matfyz/assets'
await copyFile('../themes/matfyz/static/licenses/Geologica-OFL.txt', 'dist/Geologica-OFL.txt')
await copyFile(assets + '/logos/FMFI-logo.svg', 'dist/logo.svg')
for (const weight of ['Regular', 'Medium', 'Bold']) {
  await copyFile(`${assets}/fonts/UKSans-${weight}.woff2`, `dist/${weight}.woff2`)
}
