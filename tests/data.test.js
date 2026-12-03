import 'fake-indexeddb/auto'
import {expect, test} from 'bun:test'
import {identity, head, append, accept, db} from '../web/data.js'
import {validate, manifest, assets} from '../web/release.js'
import {digest} from '../web/digest.js'

test('identity persists; journal verifies links, writer and room before committing', async () => {
  const keys = await identity()
  expect((await identity()).id).toBe(keys.id)
  expect(keys.key.extractable).toBe(false)
  const first = await append('a', keys, 'one')
  const second = await append('a', keys, 'two')
  const store = await db
  await store.clear('log')
  await store.clear('heads')
  await expect(accept('a', second)).rejects.toThrow()
  await expect(accept('b', first)).rejects.toThrow()
  await expect(accept('a', {...first, text: 'changed'})).rejects.toThrow()
  await accept('a', first)
  await accept('a', second)
  expect(await head('a', keys.id)).toEqual({n: 2, root: second.root})
  await expect(accept('a', first)).rejects.toThrow()
})

test('bootstrap pins manifest; peer release requires pinned signer and intact files', async () => {
  const bundle = {version: 2, hashes: {}, files: {}}
  for (const name of assets) {
    bundle.files[name] = btoa(name)
    bundle.hashes[name] = await digest(new TextEncoder().encode(name))
  }
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  const key = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64')
  const data = manifest(bundle)
  bundle.signature = Buffer.from(await crypto.subtle.sign('Ed25519', pair.privateKey, data)).toString('base64')
  await validate(bundle, '', await digest(data))
  await validate(bundle, key)
  await expect(validate(bundle, '')).rejects.toThrow()
  await expect(validate({...bundle, version: 3}, key)).rejects.toThrow()
  bundle.files['app.js'] = btoa('changed')
  await expect(validate(bundle, key)).rejects.toThrow()
})
