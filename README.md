<img src="assets/icon.svg" width="64" height="64" alt="">

# Phone Passkeys

Use passkeys on your phone or tablet in Zen or Firefox on Linux.
Scan the QR code in the browser, then approve the request on your device.

![Phone Passkeys checks the host and Bluetooth, then shows registration and sign-in QR codes for shop.example alongside the security key option.](assets/demo.gif)

- Create a passkey on an Android device, iPhone, or iPad.
- Sign in with a passkey from Google Password Manager or iCloud Keychain.
- Choose **Use security key** to let Firefox handle a USB key.
- Check the native host and Bluetooth from the toolbar.

## Start

Use Zen or Firefox 140 or newer on Linux. Turn on Bluetooth and check that
`bluetoothctl show` reports `Powered: yes`. You need BlueZ, Rust 1.88 or newer,
Cargo, Python 3, `pkg-config`, and the OpenSSL, D-Bus, and udev development headers.

```sh
git clone https://github.com/Victorohrn/phone-passkeys.git
cd phone-passkeys
./install.sh
```

1. Open `about:debugging#/runtime/this-firefox` in your browser.
2. Select **Load Temporary Add-on** and choose `extension/manifest.json`.
3. Open **Phone Passkeys** in the toolbar. Check that the host is installed and Bluetooth is available.
4. On [webauthn.io](https://webauthn.io), enter a test name and select **Register**.
   Scan the code with your phone and follow the prompts. Select **Authenticate** to try signing in.

The temporary extension lasts until you restart the browser. The host stays
registered for your user account. Run `./install.sh --uninstall` to remove it.
See [installation and troubleshooting](docs/setup.md) for the packaged extension,
a prebuilt host, and help with sandboxed browsers.

## Limits and privacy

| Request | What happens |
| --- | --- |
| HTTPS or `http://localhost` | The extension can open the QR dialog. Firefox handles other origins, including `http://127.0.0.1`. |
| Passkey autofill, silent requests, or a missing host | Firefox handles the request. |
| A second request while one is active | The extension rejects the second request. |
| A phone you used before | Scan a new code each time. |

Bluetooth confirms that the phone is nearby. The host uses a Google or Apple
relay for the encrypted exchange. It can also fetch a site's
`/.well-known/webauthn` file to check related origins.
**Debug logs can contain credentials and device keys.** Keep them private.

Read [how a request works](docs/protocol.md) for origin checks, iframe limits,
and the [vendored library changes](host/VENDOR.md).

## Development

Run the host checks with Clippy and the extension checks with Node.js 22.

```sh
cargo build --release --manifest-path host/Cargo.toml
cargo test --release --manifest-path host/Cargo.toml
CARGO_TARGET_DIR=host/target cargo test --release --lib --manifest-path host/vendor/libwebauthn/Cargo.toml
cargo clippy --release --manifest-path host/Cargo.toml -- -D warnings
node tools/page-js-test.mjs
node tools/policy-test.mjs
node tools/background-test.mjs
node tools/bridge-test.mjs
bash -n install.sh && bash -n sign.sh
npx --yes web-ext@10 lint --source-dir extension --no-input
python3 tools/build-xpi.py extension dist/phone-passkeys-unsigned.xpi
```

To test the host without a browser, install `qrencode` and run
`tools/host-smoke-test.py --wait 120`. Add `--cmd create` for registration.
The script cancels the request if you leave the code unscanned.

See [the demo instructions](AGENTS.md#demo) and [the publishing guide](docs/publishing.md).

The [extension licence](LICENSE) is MPL 2.0. The [host licence](host/LICENSE) is LGPL 2.1 or later.
