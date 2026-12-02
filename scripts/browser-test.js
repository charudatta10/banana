// In-process Nostr routing fixture. The two browser contexts still negotiate
// actual WebRTC connections, exchange identity proofs and use real IndexedDB/OPFS.
import {chromium} from '@playwright/test'
import {expect} from '@playwright/test'
import './serve.js'

const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined})
const subscribers = new Map()
async function peer() {
  const context = await browser.newContext()
  await context.routeWebSocket('wss://relay.example/**', socket => {
    const topics = new Map()
    subscribers.set(socket, topics)
    socket.onClose(() => subscribers.delete(socket))
    socket.onMessage(raw => {
      const [type, id, filter] = JSON.parse(raw)
      if (type === 'REQ') topics.set(id, filter['#x'][0])
      if (type === 'CLOSE') topics.delete(id)
      if (type === 'EVENT') for (const [target, subs] of subscribers) {
        for (const [sub, topic] of subs) if (topic === id.tags[0][1]) {
          target.send(JSON.stringify(['EVENT', sub, id]))
        }
      }
    })
  })
  const page = await context.newPage()
  page.on('pageerror', console.error)
  await page.goto(`http://127.0.0.1:${process.env.PORT || 8080}/#test-room`)
  await page.locator('summary').click()
  await page.locator('#relay').fill('wss://relay.example/')
  return page
}
try {
  const a = await peer()
  const b = await peer()
  await a.locator('#key').fill('key')
  await a.locator('#value').fill('offline edit')
  await a.locator('#edit button').click()
  await a.locator('#text').fill('signed event')
  await a.locator('#append button').click()
  await a.locator('#join').click()
  await b.locator('#join').click()
  await expect(b.locator('#entries')).toContainText('offline edit', {timeout: 45000})
  await expect(b.locator('#journal')).toContainText('signed event')
  await a.locator('#file').setInputFiles({name: 'test.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(150000, 65)})
  await b.locator('#offers button').click()
  await expect(b.locator('#downloads')).toContainText('Save test.bin')
  const saved = b.waitForEvent('download')
  await b.locator('#downloads button').click()
  const downloaded = await Bun.file(await (await saved).path()).arrayBuffer()
  expect(Buffer.from(downloaded).equals(Buffer.alloc(150000, 65))).toBe(true)
  await b.locator('#join').click()
  await b.evaluate(() => navigator.serviceWorker.ready)
  await b.context().setOffline(true)
  await b.reload()
  await expect(b.locator('#entries')).toContainText('offline edit')
  await expect(b.locator('#journal')).toContainText('signed event')
  await expect(b.locator('#downloads')).toContainText('Save test.bin')
  console.log('Two-peer sync, journal, chunked transfer and offline reload passed')
} finally {
  await browser.close()
  const {server} = await import('./serve.js')
  server.stop(true)
}
