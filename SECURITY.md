# Security

Report vulnerabilities privately using
[GitHub security advisories](https://github.com/charudatta10/banana/security/advisories/new).

The initial HTTPS origin and the browser are trusted. A compromised origin
can replace the service worker or use a non-extractable identity key to sign.
An independently received app bundle is only accepted by an installation with
a pinned publisher key. Never publish the private release key.

Treat a room link as a shared secret. Verify the displayed full public key
out of band when identity matters. All admitted peers can edit the shared
document and request any file you offer. Accept files only from trusted peers.
Journal signatures protect history a recipient already knows; they do not
prevent a dishonest author from presenting different histories to different peers.

Relays and ICE infrastructure can observe connection metadata; direct peers
can learn network addresses. DTLS encrypts data in transit. Browser storage
uses the browser profile's normal protection; it is not an encrypted backup.
