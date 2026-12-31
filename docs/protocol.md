# How a passkey request works

1. A page calls `navigator.credentials.get` or `navigator.credentials.create`.
   The extension's `page.js` converts the WebAuthn options to JSON.
2. The content script `bridge.js` passes the request to `background.js`.
   The background script reads the origin from the requesting frame,
   starts the native host over standard input and output, and opens `dialog.html`.
3. The Rust host checks the relying party ID against the origin. It uses
   the system Public Suffix List when available and an embedded list otherwise.
   It also supports WebAuthn Related Origin Requests.
4. [libwebauthn](https://github.com/linux-credentials/libwebauthn) generates
   the QR payload and listens for the phone's Bluetooth advertisement.
   The phone and host establish a Noise session over a WebSocket relay
   and exchange CTAP2 messages. The dialog shows when to confirm on the phone.
   The host retries transport errors up to a total of five attempts.
5. The host returns a WebAuthn JSON credential. The extension restores the
   browser prototypes and methods such as `toJSON()` and `getClientExtensionResults()`.

The [vendored library](../host/VENDOR.md) adds native `largeBlob` support.
Apple sign-in uses that extension to store device keys with a passkey.

## Browser behaviour

Firefox handles conditional and silent mediation, non-WebAuthn requests,
and requests handed back through **Use security key**.

For cross-origin frames, `policy.js` checks the iframe's `allow` attribute
for `publickey-credentials-get` or `publickey-credentials-create`.
The extension applies the default policy but cannot read Permissions Policy
response headers.

When the host and Bluetooth are available, `CLAIM_PLATFORM_AUTHENTICATOR`
in `page.js` makes the browser report a platform authenticator to sites.
Otherwise sites get the browser's own answer. Sites can detect the replacement
of `navigator.credentials.get` through `Function.prototype.toString`.
