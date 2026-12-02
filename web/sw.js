import {assets, validate} from './release.js'

const cacheName = 'banana-shell:' + self.registration.scope
const active = new URL('active-release', self.registration.scope).href
const types = ['text/html', 'text/javascript', 'text/css', 'application/manifest+json', 'image/svg+xml']
async function install(text, bootstrap = false) {
  if (text.length > 8 * 1024 ** 2) throw Error('Bundle too large')
  const bundle = JSON.parse(text)
  await validate(bundle, PUBLISHER_KEY, bootstrap && BOOTSTRAP_HASH)
  await navigator.locks.request(cacheName, async () => {
    const cache = await caches.open(cacheName)
    const current = await cache.match(active)
    if (current && (await current.json()).version >= bundle.version) {
      if (bootstrap) return
      throw Error('Release is already installed or older')
    }
    // Single replacement: failed verification or quota errors leave old shell intact.
    await cache.put(active, new Response(text))
  })
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const result = await fetch('./release.banana', {cache: 'no-store'})
  if (!result.ok) throw Error('Bootstrap release unavailable')
  await install(await result.text(), true)
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('message', event => {
  if (typeof event.data?.bundle !== 'string') return
  event.waitUntil(install(event.data.bundle).then(
    () => event.source?.postMessage('Verified release installed. Reload to use it.'),
    error => event.source?.postMessage(error.message)))
})
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  const index = assets.findIndex(name => new URL(name, self.registration.scope).href === url.origin + url.pathname)
  const file = url.origin + url.pathname === self.registration.scope ? 0 : index
  if (file < 0) return
  event.respondWith((async () => {
    const response = await (await caches.open(cacheName)).match(active)
    if (!response) return fetch(event.request)
    const content = (await response.json()).files[assets[file]]
    return new Response(Uint8Array.from(atob(content), c => c.charCodeAt(0)), {
      headers: {'Content-Type': types[file], 'X-Content-Type-Options': 'nosniff'}
    })
  })())
})
