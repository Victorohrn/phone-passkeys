# Native host protocol

The native helper can be run on its own from a terminal. It answers a status ping, produces a QR code for a sign-in or registration request, stops cleanly when the request is cancelled, and exits when its input closes. This is the surface a packager or reviewer uses to check the helper without a browser.

## Sub-features

- `host-ping` answers with its version and whether Bluetooth is available.
- `host-qr-get` produces a `FIDO:/` code for a sign-in request.
- `host-qr-create` produces a `FIDO:/` code for a registration request.
- `host-cancel` answers a cancel with `AbortError`.
- `host-exit` exits with code 0 when its input closes.
- `host-origin-check` refuses a relying party id that does not belong to the origin.
- `host-phone` (human) returns a credential after a phone scans the terminal QR code.

## How to get to it (user POV)

- Run `tools/host-smoke-test.py` from the repo root after building the host.
- Add `--cmd create` for registration, `--wait <seconds>` to leave time for a phone, `--origin` and `--rp-id` to change the site.

## Driving it with ppctl

Preconditions:

- `cargo build --release --manifest-path host/Cargo.toml` succeeded. `$P launch` does this. No browser instance is needed for this feature.
- `bluetoothctl show` says `Powered: yes`.
- `mkdir -p /tmp/verify-phone-passkeys/default/evidence` exists for the output files.

- **Sign-in run.** Run the smoke test for sign-in. Run `tools/host-smoke-test.py --wait 5 > /tmp/verify-phone-passkeys/default/evidence/host-get.txt 2>&1; echo $?`. The exit code is `0` and the file contains `[ok] expected 'pong'`, a `FIDO string: FIDO:/…` line, `[ok] expected 'error'` with `"name": "AbortError"`, `host exit: 0` and `SMOKE TEST PASSED`.
- **Registration run.** Run it for registration. Run `tools/host-smoke-test.py --cmd create --wait 5 > /tmp/verify-phone-passkeys/default/evidence/host-create.txt 2>&1; echo $?`. Same markers, exit code `0`.
- **Origin check.** Ask for a relying party id that the origin does not own. Run `tools/host-smoke-test.py --origin https://example.com --rp-id webauthn.io --wait 5 > /tmp/verify-phone-passkeys/default/evidence/host-origin.txt 2>&1; echo $?`. The file contains an `[error]` line naming `SecurityError` with `Mismatching relying party ID: webauthn.io != example.com` and no `FIDO string` line. The script exits `1` because no QR was produced. That exit code is the expected result here.
- **Phone run (human).** Run `tools/host-smoke-test.py --wait 120` in a terminal a person can see, and have them scan the code. A `[result]` line with a `credential` object appears.

## Gotchas

- The smoke test is not driven through `ppctl` and does not write to `transcript.jsonl`. Redirect its output into the evidence directory as shown.
- The script uses `https://webauthn.io` as the origin by default without contacting that site. The origin check run can fetch `https://webauthn.io/.well-known/webauthn` (related origins), so it needs network access.
- The terminal QR image needs `qrencode`. Without it only the `FIDO:/` string is printed, which is still valid proof for the automatable sub-features.
- The host logs to stderr at debug level during the smoke test. The redirect above captures it, including the `ceremony failed name="AbortError"` line after cancel.
