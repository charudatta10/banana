export const assets = ['index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'banana.svg']
const decode = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0))
export async function digest(data) {
  const bytes = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
export function manifest(bundle) {
  return new TextEncoder().encode(JSON.stringify(['banana-release-v1', bundle.version,
    assets.map(name => [name, bundle.hashes[name]])]))
}
export async function validate(bundle, publicKey, bootstrapHash) {
  if (!Number.isSafeInteger(bundle.version) || bundle.version < 1) throw Error('Invalid release version')
  const data = manifest(bundle)
  if (bootstrapHash) {
    if (await digest(data) !== bootstrapHash) throw Error('Bootstrap manifest mismatch')
  } else {
    if (!publicKey) throw Error('This installation has no pinned publisher key')
    const key = await crypto.subtle.importKey('raw', decode(publicKey), 'Ed25519', false, ['verify'])
    if (!await crypto.subtle.verify('Ed25519', key, decode(bundle.signature), data)) throw Error('Invalid publisher signature')
  }
  for (const name of assets) {
    if (await digest(decode(bundle.files[name])) !== bundle.hashes[name]) throw Error(`Invalid asset: ${name}`)
  }
}
