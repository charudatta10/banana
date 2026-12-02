# Banana browser protocol v1

The browser application supersedes the native UDP/TCP, DHT, Noise and CLI
design. It is a functional alternative to selected Pear layers, **not wire or
disk compatible** with Pear, Hypercore, or earlier Banana releases. Old native
source remains available in git history. There is no automatic key migration.

| Pear layer | Browser implementation and limits |
| --- | --- |
| Runtime | HTTPS static app, manifest and scoped service worker; no native process. Tabs cannot seed after closing. |
| Hyperswarm/HyperDHT | Trystero room discovery over Nostr. ICE negotiates direct WebRTC or configured TURN; no browser DHT. |
| Secretstream | DTLS/SCTP data channels. Each profile creates a non-extractable Ed25519 private key in IndexedDB. A challenge binds its signature to the room, session peer IDs and DTLS certificate fingerprint. |
| Hypercore | Per-room, per-writer signed append-only journal. A leaf hashes the entry, a new binary Merkle root hashes the prior root and leaf. Sequence, root, room and author are signed. Receivers check each successive record and atomically commit head and record; catch-up requires the writer online. No sparse proofs or fork resolution. |
| Autobase | A Yjs document per room. Peers exchange state vectors on connection and send binary updates; concurrent edits converge and disconnected edits survive reloads with y-indexeddb. This does not implement Autobase ordering. |
| Hyperbee | A Y.Map exposes replicated key/value entries; IndexedDB holds local state and compound-key indexes for journals and received-file metadata. |
| Hyperdrive | Selected files are offered over WebRTC. A receiver explicitly pulls 64 KiB chunks, paced by OPFS writes, and publishes its local handle after completion. No POSIX namespace, multi-source swarming or interrupted-transfer resume. |
| Pear OTA | Static bootstrap plus a Cache Storage release bundle. A preconfigured publisher can sign newer app assets for offline installation after file transfer. No `pear://` handler. |

## Module boundaries

`web/app.js` owns the workspace lifecycle and UI. `network.js` adds authenticated
room membership, Yjs sync and journal catch-up. `data.js` owns local keys and
journal validation. `files.js` manages file offers and pull-based transfers.
`release.js` is shared by the build and service worker so both use the same
manifest order and validation rules.

State is scoped by origin and room (identity by origin). Anyone with the room
invite can collaborate. Signatures authenticate a key, not a person's name or
authority. Link secrecy, not an administrator ACL, controls admission.

## Operational limits

Browser APIs require HTTPS or localhost. Profiles need Ed25519 Web Crypto,
IndexedDB, WebRTC, service workers, Web Locks, and OPFS for file receipt.
Individual files are limited to 1 GiB, journal text to 4096 characters, incoming
CRDT updates to 8 MiB, and release bundles to 8 MiB. Store large content as files,
not collaborative entries. Storage quotas still apply. Clearing site data
removes the local identity, journal, received files, and offline shell.
