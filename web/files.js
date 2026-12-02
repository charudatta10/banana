const chunkSize = 64 * 1024
const limit = 1024 ** 3

// A receiver requests one chunk at a time, after the previous OPFS write.
export function fileSharing(action, offerView, completed) {
  const offered = new Map()
  const pending = new Map()
  const offer = action('offer', (info, peer) => {
    if (!Number.isSafeInteger(info.size) || info.size < 0 || info.size > limit ||
        typeof info.name !== 'string' || info.name.length > 255 ||
        typeof info.id !== 'string' || info.id.length !== 36) return
    offerView(peer, info, async () => {
      if (pending.has(peer)) throw Error('Already downloading from this peer')
      // Never use a peer-supplied path. Commit only after all bytes arrive.
      const transfer = {info, offset: 0}
      pending.set(peer, transfer)
      try {
        const dir = await navigator.storage.getDirectory()
        const handle = await dir.getFileHandle(crypto.randomUUID(), {create: true})
        Object.assign(transfer, {dir, handle, writer: await handle.createWritable()})
        if (pending.get(peer) !== transfer) throw Error('Peer disconnected')
        await request({id: info.id, offset: 0}, peer)
      } catch (error) {
        await discard(transfer)
        if (pending.get(peer) === transfer) pending.delete(peer)
        throw error
      }
    })
  })
  const request = action('file-read', async ({id, offset}, peer) => {
    const file = offered.get(id)
    if (!file || !Number.isSafeInteger(offset) || offset < 0 || offset > file.size) return
    await chunk(new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer()), peer, {id, offset})
  })
  const chunk = action('chunk', async (data, peer, meta) => {
    const transfer = pending.get(peer)
    if (!transfer?.writer || transfer.busy || meta?.id !== transfer.info.id ||
        meta.offset !== transfer.offset) return
    transfer.busy = true
    try {
      if (!(data instanceof Uint8Array) ||
          data.length !== Math.min(chunkSize, transfer.info.size - transfer.offset)) {
        throw Error('Incorrect chunk size')
      }
      await transfer.writer.write(data)
      transfer.offset += data.length
      if (transfer.offset === transfer.info.size) {
        await transfer.writer.close()
        await completed(transfer.info.name, transfer.handle)
        pending.delete(peer)
      } else {
        transfer.busy = false
        await request({id: meta.id, offset: transfer.offset}, peer)
      }
    } catch (error) {
      await discard(transfer)
      pending.delete(peer)
      throw error
    }
  })
  async function discard(transfer) {
    await transfer?.writer?.abort().catch(() => {})
    if (transfer?.handle) await transfer.dir.removeEntry(transfer.handle.name).catch(() => {})
  }
  const describe = ([id, file]) => ({id, name: file.name, size: file.size})
  return {
    async share(file) {
      if (file.size > limit) throw Error('File exceeds 1 GiB')
      const id = crypto.randomUUID()
      offered.set(id, file)
      await offer(describe([id, file]))
    },
    async announce(peer) {
      for (const entry of offered) await offer(describe(entry), peer)
    },
    async drop(peer) {
      const transfer = pending.get(peer)
      pending.delete(peer)
      await discard(transfer)
    }
  }
}
