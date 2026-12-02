import * as Y from 'yjs'
import {IndexeddbPersistence} from 'y-indexeddb'
import {identity, append, db} from './data.js'
import {connect} from './network.js'

const $ = id => document.getElementById(id)
const message = text => { $('status').textContent = text }
const fail = error => message(error?.message || String(error))
function handle(id, event, fn) {
  $(id).addEventListener(event, e => {
    e.preventDefault()
    Promise.resolve().then(fn).catch(fail)
  })
}
function listItem(value) {
  const item = document.createElement('li')
  item.textContent = value
  return item
}
async function main() {
  const roomId = location.hash.slice(1) || localStorage.getItem('banana.lastRoom') || crypto.randomUUID()
  if (!/^[\w-]{1,128}$/.test(roomId)) throw Error('Invalid room in URL')
  history.replaceState(null, '', '#' + roomId)
  localStorage.setItem('banana.lastRoom', roomId)
  window.addEventListener('hashchange', () => location.reload())
  handle('new', 'click', () => { location.hash = crypto.randomUUID() })
  const keys = await identity()
  $('identity').textContent = keys.id
  const doc = new Y.Doc()
  const persistence = new IndexeddbPersistence('banana-room:' + roomId, doc)
  await persistence.whenSynced
  const map = doc.getMap('entries')
  function render() {
    $('entries').replaceChildren(...Array.from(map, ([key, value]) => listItem(`${key}: ${value}`)))
  }
  map.observe(render)
  render()
  handle('edit', 'submit', () => map.set($('key').value, $('value').value))
  const store = await db
  const range = IDBKeyRange.bound([roomId], [roomId, []])
  async function journal() {
    const rows = await store.getAll('log', range)
    $('journal').replaceChildren(...rows.map(r => listItem(`${r.id.slice(0, 12)} #${r.n}: ${r.text}`)))
  }
  await journal()
  let session
  handle('append', 'submit', async () => {
    const entry = await append(roomId, keys, $('text').value)
    $('text').value = ''
    await journal()
    await session?.announceLog(entry.n)
  })
  function download({name, handle}) {
    const item = listItem('')
    const button = document.createElement('button')
    button.textContent = `Save ${name}`
    button.onclick = async () => {
      try {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(await handle.getFile())
        link.download = name
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      } catch (error) { fail(error) }
    }
    item.append(button)
    $('downloads').append(item)
  }
  for (const file of await store.getAll('files', range)) download(file)
  const offers = new Map()
  const ui = {
    error: fail, log: journal,
    peers: ids => { $('peers').textContent = `Authenticated peers (${ids.length}): ${ids.join(', ')}` },
    offer(peer, info, receive) {
      const key = peer + ':' + info.id
      if (offers.has(key)) return
      const row = listItem('')
      const button = document.createElement('button')
      button.textContent = `Receive ${info.name} (${info.size} bytes)`
      button.onclick = () => receive().catch(fail)
      row.append(button)
      offers.set(key, row)
      $('offers').append(row)
    },
    drop(peer) {
      for (const [key, row] of offers) if (key.startsWith(peer + ':')) {
        row.remove()
        offers.delete(key)
      }
    },
    async completed(name, handle) {
      await store.put('files', {name, handle}, [roomId, handle.name])
      download({name, handle})
    }
  }
  $('join').disabled = false
  handle('join', 'click', async () => {
    $('join').disabled = true
    try {
      if (session) {
        await session.leave()
        session = null
        $('peers').textContent = 'Offline'
      } else {
        const relay = $('relay').value.trim()
        if (relay && new URL(relay).protocol !== 'wss:') throw Error('Use a wss:// relay')
        const ice = $('ice').value.trim() && JSON.parse($('ice').value)
        if (ice && !Array.isArray(ice)) throw Error('TURN settings must be an array')
        session = connect({roomId, keys, doc, relay, ice, ui})
        ui.peers([])
      }
      $('join').textContent = session ? 'Disconnect' : 'Connect to peers'
      $('file').disabled = !session
    } finally { $('join').disabled = false }
  })
  handle('file', 'change', () => session?.share($('file').files[0]))
  handle('persist', 'click', async () => message(await navigator.storage.persist() ? 'Storage persisted' : 'Persistence not granted'))
  if ('serviceWorker' in navigator) {
    await navigator.serviceWorker.register('./sw.js')
    navigator.serviceWorker.addEventListener('message', e => message(e.data))
    handle('release', 'change', async () => {
      const file = $('release').files[0]
      if (!file || file.size > 8 * 1024 ** 2) throw Error('Invalid bundle size')
      const registration = await navigator.serviceWorker.ready
      registration.active.postMessage({bundle: await file.text()})
    })
  }
}
main().catch(fail)
