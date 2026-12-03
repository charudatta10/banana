import {mkdir, copyFile} from 'node:fs/promises'
import {createPrivateKey, createPublicKey, sign} from 'node:crypto'
import {assets, manifest} from '../web/release.js'
import {digest} from '../web/digest.js'

await mkdir('dist', {recursive: true})
async function build(entry, define = {}) {
  const result = await Bun.build({entrypoints: [`web/${entry}.js`], outdir: 'dist',
    target: 'browser', format: 'iife', minify: true, define})
  if (!result.success) throw new AggregateError(result.logs, 'Browser build failed')
}
await build('app')
for (const name of assets.filter(name => name !== 'app.js')) {
  await copyFile(name === 'banana.svg' ? name : `web/${name}`, `dist/${name}`)
}
const version = Number(process.env.RELEASE_VERSION ?? Math.floor(Date.now() / 1000))
if (!Number.isSafeInteger(version) || version < 1) throw Error('Invalid RELEASE_VERSION')
const bundle = {version, hashes: {}, files: {}}
for (const name of assets) {
  const bytes = Buffer.from(await Bun.file(`dist/${name}`).arrayBuffer())
  bundle.hashes[name] = await digest(bytes)
  bundle.files[name] = bytes.toString('base64')
}
let publisher = ''
if (process.env.BANANA_RELEASE_KEY) {
  const key = createPrivateKey(process.env.BANANA_RELEASE_KEY)
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Expected Ed25519 PEM key')
  publisher = Buffer.from(createPublicKey(key).export({format: 'jwk'}).x, 'base64url').toString('base64')
  bundle.signature = sign(null, manifest(bundle), key).toString('base64')
}
await Bun.write('dist/release.banana', JSON.stringify(bundle))
await build('sw', {PUBLISHER_KEY: JSON.stringify(publisher), BOOTSTRAP_HASH: JSON.stringify(await digest(manifest(bundle)))})
