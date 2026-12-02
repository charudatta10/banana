import {openDB} from 'idb'

export const db = openDB('banana-browser-v1', 1, {upgrade(db) {
  db.createObjectStore('identity')
  db.createObjectStore('log')
  db.createObjectStore('heads')
  db.createObjectStore('files')
}})
export const bytes = value => new TextEncoder().encode(JSON.stringify(value))
export const hex = data => Array.from(new Uint8Array(data), n => n.toString(16).padStart(2, '0')).join('')
const raw = text => Uint8Array.from(text.match(/../g), pair => parseInt(pair, 16))
export const hash = async data => hex(await crypto.subtle.digest('SHA-256', data))

export async function identity() {
  const store = await db
  const saved = await store.get('identity', 'keys')
  if (saved) return saved
  const pair = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])
  const keys = {key: pair.privateKey, id: hex(await crypto.subtle.exportKey('raw', pair.publicKey))}
  const tx = store.transaction('identity', 'readwrite')
  const existing = await tx.store.get('keys')
  if (!existing) await tx.store.put(keys, 'keys')
  await tx.done
  return existing || keys
}
export async function sign(keys, data) {
  return hex(await crypto.subtle.sign('Ed25519', keys.key, bytes(data)))
}
export async function verify(id, signature, data) {
  if (!/^[a-f0-9]{64}$/.test(id) || !/^[a-f0-9]{128}$/.test(signature)) return false
  const key = await crypto.subtle.importKey('raw', raw(id), 'Ed25519', false, ['verify'])
  return crypto.subtle.verify('Ed25519', key, raw(signature), bytes(data))
}

// A left-growing binary Merkle tree: each new root commits to the previous
// tree and one domain-separated leaf. Signing binds the root to room and writer.
const empty = {n: 0, root: ''}
async function nextRoot(previous, text) {
  const leaf = await hash(bytes(['leaf', text]))
  return hash(bytes(['node', previous, leaf]))
}
const header = (room, record) => ['banana-log-v1', room, record.id, record.n, record.root]
export async function head(room, id) {
  return (await (await db).get('heads', [room, id])) || empty
}
export async function accept(room, record) {
  const {id, n, text, root, sig} = record
  if (typeof text !== 'string' || text.length > 4096 || !Number.isSafeInteger(n) || n < 1) {
    throw Error('Invalid log entry')
  }
  const prev = await head(room, id)
  if (n !== prev.n + 1 || root !== await nextRoot(prev.root, text) ||
      !await verify(id, sig, header(room, record))) throw Error('Log proof rejected')
  const tx = (await db).transaction(['heads', 'log'], 'readwrite')
  const heads = tx.objectStore('heads')
  if (((await heads.get([room, id])) || empty).root !== prev.root) {
    throw Error('Log changed concurrently; retry')
  }
  await tx.objectStore('log').add({id, n, text, root, sig}, [room, id, n])
  await heads.put({n, root}, [room, id])
  await tx.done
}
export async function append(room, keys, text) {
  const prev = await head(room, keys.id)
  const record = {id: keys.id, text, n: prev.n + 1, root: await nextRoot(prev.root, text)}
  record.sig = await sign(keys, header(room, record))
  await accept(room, record)
  return record
}
