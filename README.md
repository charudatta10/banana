# Banana

[Open the peer workspace on GitHub Pages](https://charudatta10.github.io/banana/).
Pages serves static assets. WebRTC, Web Crypto, IndexedDB and OPFS run on the
device; no application server or WASM shim is required. Peers still need a
signaling relay to find each other and may need TURN to connect.

Banana is a local-first peer workspace that runs in a browser. It replaces the
native Rust runtime and CLI. Serve the static app once, create records offline,
and explicitly connect to exchange them with another browser.

## Run

With [Bun](https://bun.sh/) installed:

```sh
bun install --frozen-lockfile
bun run build
bun start
```

Open **http://127.0.0.1:8080/** in a recent Chromium browser. Bun is only a
build/development tool. For deployment, serve `dist/` unchanged over HTTPS.
Each deployment needs its own directory and service-worker scope.

1. Bookmark the URL, including its room fragment. Enter a shared key/value
   or append a journal entry. Both persist locally before connecting.
2. Send the full URL privately to another device or browser profile on the
   **same deployment**. Both users select **Connect to peers**. The connecting
   profiles display each other's verified public keys.
3. Edits merge automatically; each online writer serves missing journal
   entries. Select a file to offer it. The recipient chooses **Receive**, then
   **Save** to export their local copy. File offers last for the connection.
4. Choose **Disconnect** to leave the room. After the first service worker
   install, reload the bookmarked page offline. Request persistent storage if
   you want the browser to protect local data from automatic eviction.

Discovery defaults to Trystero's public Nostr relays. You can enter your own
`wss://` relay before connecting. ICE uses STUN; restricted NATs may also need
TURN. Enter a JSON array of WebRTC TURN server configurations in connection
settings on both devices. TURN credentials are held in the form for the page
lifetime. Banana provides no hosted signaling, TURN or always-on seed.

## Signed releases

A normal build pins the initial bundle's hash in `sw.js` and supports offline
reloads. To accept updates received from **peers**, the initial deployment must
also pin a publisher public key. Build it and subsequent releases with the same
Ed25519 private key. For example, in a POSIX shell:

```sh
openssl genpkey -algorithm Ed25519 -out /private/path/banana-release.pem
BANANA_RELEASE_KEY="$(cat /private/path/banana-release.pem)" RELEASE_VERSION=1 bun run build
```

Keep the PEM outside the published directory. Set `RELEASE_VERSION` to a
strictly increasing positive integer for every release (default: Unix time in
seconds). A build emits `dist/release.banana`; offer it as a file, save it on
the recipient, then choose **Install publisher-signed release bundle**. The
worker verifies the publisher signature, asset hashes and version before
replacing the cached shell. Reload to activate it. Worker and trust-anchor
changes still require the original HTTPS origin. GitHub Pages builds can use
the optional repository Actions secret `BANANA_RELEASE_KEY`.

## Verification

```sh
bun test tests
bun run build
bun --bun x playwright install chromium
bun scripts/browser-test.js
```

The browser check uses two isolated profiles, a local signaling fixture and
real data channels; set `CHROME_PATH` to use an existing Chrome executable.
See [RFC.md](RFC.md) for the architecture and compatibility limits and
[SECURITY.md](SECURITY.md) for trust assumptions.
