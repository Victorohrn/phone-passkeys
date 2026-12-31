# Install Phone Passkeys

Follow [Start](../README.md#start) for a temporary extension. The installer
copies the host to `~/.local/share/phone-passkeys/` by default and registers
it in `~/.mozilla/native-messaging-hosts/phone_passkeys_host.json`.
Zen and Firefox read the same file. You can move the checkout after installation.

## Keep the extension across restarts

The installer builds an unsigned `dist/phone-passkeys.xpi`. Firefox release
requires a signed extension. See [signing](publishing.md) for an unlisted build.

In a Zen development profile that permits unsigned extensions, set
`xpinstall.signatures.required` to `false` in `about:config`.
This disables signature checks for that profile. Open the XPI in Zen and
confirm the installation.

## Install only the host

If you already have the extension, download the Linux x86-64 host archive from
[GitHub releases](https://github.com/Victorohrn/phone-passkeys/releases).
The prebuilt host needs no Rust toolchain.

```sh
tar xzf phone-passkeys-host-linux-x86_64.tar.gz
./install.sh --host-only --binary ./phone-passkeys-host
```

To build the host from source instead, run `./install.sh --host-only` in the
checkout. Open **Setup instructions** in the toolbar popup and select **Check again**.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Host unreachable | Check that the manifest points to an executable file. Run the installer again and restart the browser. |
| Flatpak or Snap cannot start the host | These builds need a native messaging portal or proxy. Try a distribution package or the upstream tarball. |
| No Bluetooth adapter | Run `systemctl status bluetooth` and `bluetoothctl power on`. |
| A site hides passkey sign-in | Check the host and Bluetooth in the toolbar. See [capability detection](protocol.md#browser-behaviour). |
| Phone reports an error after a scan | Check the Browser Console with Ctrl+Shift+J. Note the phone model and whether you cancelled the request. |

## Debug logs

Debug logs can contain request options, returned credentials, and raw phone
messages, including device keys. Keep the logs private and delete them after use.

For a terminal test, run `PHONE_PASSKEYS_LOG=debug tools/host-smoke-test.py`.
For a browser request, create `~/.config/phone-passkeys/debug`. The host
appends to `~/.cache/phone-passkeys/host.log` with file mode `0600`.
Remove the flag file to stop logging.
