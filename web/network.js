import * as Y from 'yjs'
import {joinRoom, selfId} from 'trystero/nostr'
import {db, head, accept, sign, verify} from './data.js'
import {fileSharing} from './files.js'

export function connect({roomId, keys, doc, ice, relay, ui}) {
  const config = {appId: 'banana-browser-v1', password: roomId}
  if (ice) config.turnConfig = ice
  if (relay) config.relayUrls = [relay]
  const room = joinRoom(config, roomId, details => ui.error(details.error))
  const peers = new Map()
  const challenges = new Map()
  const waiting = new Set()
  const guard = fn => (...args) => Promise.resolve().then(() => fn(...args)).catch(ui.error)
  const remote = Symbol('remote')
  const targets = () => Array.from(peers.keys())
  function action(name, receive) {
    const [send, listen] = room.makeAction(name)
    listen(guard((data, peer, meta) => {
      if (peers.has(peer)) return receive(data, peer, meta)
    }))
    return (data, peer, meta) => send(data, peer ?? targets(), meta)
  }
  const vector = action('vector', (data, peer) => update(Y.encodeStateAsUpdate(doc, data), peer))
  const update = action('update', data => {
    if (!(data instanceof Uint8Array) || data.length > 8 * 1024 ** 2) throw Error('Invalid CRDT update')
    Y.applyUpdate(doc, data, remote)
  })
  const publish = guard((data, origin) => {
    if (origin !== remote) return update(data)
  })
  doc.on('update', publish)
  const summary = action('log-head', async (n, peer) => {
    const local = await head(roomId, peers.get(peer))
    if (Number.isSafeInteger(n) && n > local.n) await pull(local.n + 1, peer)
  })
  const pull = action('log-read', async (n, peer) => {
    if (!Number.isSafeInteger(n) || n < 1) return
    const entry = await (await db).get('log', [roomId, keys.id, n])
    if (entry) await record(entry, peer)
  })
  const record = action('log-record', async (entry, peer) => {
    if (entry.id !== peers.get(peer)) return
    if (entry.n <= (await head(roomId, entry.id)).n) return
    await accept(roomId, entry)
    await ui.log()
    await pull(entry.n + 1, peer)
  })
  const files = fileSharing(action, ui.offer, ui.completed)
  async function sync(peer) {
    await vector(Y.encodeStateVector(doc), peer)
    await summary((await head(roomId, keys.id)).n, peer)
    await files.announce(peer)
  }
  const [hello, onHello] = room.makeAction('challenge')
  const [proof, onProof] = room.makeAction('proof')
  const [ready, onReady] = room.makeAction('ready')
  onReady(guard((_, peer) => {
    if (peers.has(peer)) return sync(peer)
    if (challenges.has(peer)) waiting.add(peer)
  }))
  function transcript(peer, local, nonce) {
    const rtc = room.getPeers()[peer]
    const description = local ? rtc.localDescription : rtc.remoteDescription
    const fingerprint = description?.sdp.match(/^a=fingerprint:sha-256 ([\dA-F:]+)/im)?.[1]
    if (!fingerprint) throw Error('Missing DTLS fingerprint')
    return ['banana-auth-v1', roomId, local ? selfId : peer, local ? peer : selfId, fingerprint.toUpperCase(), nonce]
  }
  onHello(guard(async (nonce, peer) => {
    if (typeof nonce !== 'string' || nonce.length !== 36) return
    await proof({id: keys.id, sig: await sign(keys, transcript(peer, true, nonce))}, peer)
  }))
  onProof(guard(async ({id, sig}, peer) => {
    const nonce = challenges.get(peer)
    if (!nonce || !await verify(id, sig, transcript(peer, false, nonce))) return
    if (challenges.get(peer) !== nonce) return
    challenges.delete(peer)
    peers.set(peer, id)
    ui.peers(Array.from(peers.values()))
    await ready(true, peer)
    if (waiting.delete(peer)) await sync(peer)
  }))
  room.onPeerJoin(guard(async peer => {
    const nonce = crypto.randomUUID()
    challenges.set(peer, nonce)
    await hello(nonce, peer)
  }))
  room.onPeerLeave(guard(async peer => {
    challenges.delete(peer)
    waiting.delete(peer)
    peers.delete(peer)
    ui.peers(Array.from(peers.values()))
    ui.drop(peer)
    await files.drop(peer)
  }))
  return {
    announceLog: n => summary(n),
    share: files.share,
    async leave() {
      doc.off('update', publish)
      for (const peer of targets()) {
        ui.drop(peer)
        await files.drop(peer)
      }
      peers.clear()
      challenges.clear()
      waiting.clear()
      await room.leave()
      ui.peers([])
    }
  }
}
