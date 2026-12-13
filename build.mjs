import { build } from 'esbuild'
import { copyFileSync as copy, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
mkdirSync('docs', { recursive: true })
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  legalComments: 'inline',
  outdir: 'docs',
  splitting: true,
  chunkNames: '[name]',
  target: 'es2022',
})
for (const f of ['index.html', 'style.css', 'mark.svg']) copy('src/' + f, 'docs/' + f)
copy('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'docs/inter.woff2')
for (let f of [
  'basis/basis_transcoder.js',
  'basis/basis_transcoder.wasm',
  'draco/gltf/draco_wasm_wrapper.js',
  'draco/gltf/draco_decoder.wasm',
])
  copy('node_modules/three/examples/jsm/libs/' + f, 'docs/' + f.split('/').pop())
writeFileSync(
  'docs/licenses.txt',
  [
    'three/LICENSE',
    'fflate/LICENSE',
    'lucide/LICENSE',
    'fzstd/LICENSE',
    '@fontsource-variable/inter/LICENSE',
    'three/examples/jsm/libs/basis/README.md',
    'three/examples/jsm/libs/draco/README.md',
  ]
    .map((f) => f + '\n' + readFileSync('node_modules/' + f, 'utf8'))
    .join('\n\n'),
)
copy('src/apache.txt', 'docs/apache.txt')
writeFileSync('docs/.nojekyll', '')
