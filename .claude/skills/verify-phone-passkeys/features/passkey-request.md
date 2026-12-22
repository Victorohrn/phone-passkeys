# Passkey request

When a site asks for a passkey, a separate window opens with a QR code to scan with a phone. The window names the site, shows progress, and can be cancelled. The site's request resolves with a credential after the phone approves, or rejects when the user cancels.

## Sub-features

- `request-get` opens the dialog titled `Use a passkey` for a sign-in request.
- `request-create` opens the dialog titled `Create a passkey` for a registration request.
- `request-qr` shows a scannable `FIDO:/` QR code and the status `Waiting for you to scan the code…`.
- `request-cancel-button` cancels from the `Cancel` button.
- `request-cancel-escape` cancels with the Escape key.
- `request-cancel-close` cancels when the dialog window is closed.
- `request-abort` ends the request when the site aborts it.
- `request-single` rejects a second request while one is open.
- `request-phone` (human) completes the ceremony with a real phone.

## How to get to it (user POV)

- On any `https://` site or `http://localhost` page, use the site's passkey sign-in control.
- On the same kind of page, use the site's passkey registration control.
- In the fixture these are the buttons `Sign in (get)` and `Register (create)`.

## Driving it with ppctl

Preconditions:

- Baseline from [README](./README.md) holds, with the host registered.
- `$P windows` lists no `dialog`.
- `$P host-procs` prints `[]`.

- **Sign-in entry.** Choose `Sign in (get)`. Run `$P click --in page '#get'` then `$P wait-window dialog`. A window at `dialog.html` opens, `$P text --in dialog '#heading'` prints `Use a passkey`, and `$P text --in dialog '.rp'` prints `localhost`.
- **QR shown.** Wait for the code. Run `$P wait --in dialog '#status' --text 'Waiting for you to scan'` and `$P wait --in dialog '#qr-img'`. Both succeed, and `$P text --in page '#get-result'` shows `"state": "pending"`.
- **QR is real.** Capture and decode. Run `$P screenshot --in dialog request-get-waiting`, `$P snapshot --in dialog request-get-waiting`, and `$P decode-qr request-get-waiting`. The decode prints a string starting with `FIDO:/`.
- **Host is working.** Check the side effect. Run `$P host-procs` and `$P host-log`. One pid is listed, and the log has a `request prepared` line with `origin=http://localhost:<port>` and `rp_id="localhost"`.
- **Cancel button.** Choose `Cancel`. Run `$P click --in dialog '#cancel'`, `$P wait-window dialog --gone`, then `$P wait --in page '#get-result[data-state=rejected]'`. The result names `NotAllowedError` with message `The operation either timed out or was not allowed.`
- **Host stopped.** Confirm the request is over. Run `$P host-procs` three seconds after the cancel. It prints `[]`, and `$P host-log` ends with `ceremony failed name="AbortError"`.
- **Registration entry.** Choose `Register (create)`. Run `$P click --in page '#create'` then `$P wait --in dialog '#status' --text 'Waiting for you to scan'`. `$P text --in dialog '#heading'` prints `Create a passkey`.
- **Escape.** Press Escape in the dialog. Run `$P key --in dialog Escape`, `$P wait-window dialog --gone`, then `$P wait --in page '#create-result[data-state=rejected]'`. The result names `NotAllowedError`.
- **Close window.** Open a sign-in dialog again, then close its window. Run `$P click --in page '#get'`, `$P wait --in dialog '#status' --text 'Waiting'`, `$P close --in dialog`, then `$P wait --in page '#get-result[data-state=rejected]'`. The result names `NotAllowedError`.
- **Site abort.** Open a sign-in dialog, then have the site abort. Run `$P click --in page '#get'`, `$P wait --in dialog '#status' --text 'Waiting'`, `$P click --in page '#abort'`, `$P wait-window dialog --gone`, then `$P wait --in page '#get-result[data-state=rejected]'`. The result names `AbortError`.
- **Second request.** With a sign-in dialog open and waiting, start a registration. Run `$P click --in page '#create'` then `$P wait --in page '#create-result[data-state=rejected]' --text 'already in progress'`. The create result rejects, `$P text --in page '#get-result'` still shows `pending`, and exactly one `dialog` is listed by `$P windows`. Cancel the open dialog afterwards.
- **Phone ceremony (human).** Relaunch with `$P launch --headed`, open the fixture, choose `Register (create)`, and have a person scan the code and approve on the phone. `$P wait --in dialog '#qr.scanned' --timeout 120` succeeds while the phone connects, the dialog closes by itself, and `$P wait --in page '#create-result[data-state=resolved]' --timeout 120` shows `"type": "public-key"` and `"isPublicKeyCredential": true`. Then repeat with `Sign in (get)`.

## Gotchas

- The phone ceremony cannot be automated. Without a person and a phone, report `request-phone` as not verified. Do not substitute a fake credential.
- An iPhone (iCloud Keychain) creates and uses a passkey for `localhost` from the fixture. Android was not tried. If a phone refuses `localhost`, record it here and drive a public test site such as `https://webauthn.io` with `$P open https://webauthn.io` instead of the fixture.
- The human run leaves a `localhost` passkey for `fixture-user` on the phone. Tell the person so they can delete it.
- Without a Bluetooth adapter every request ends with the dialog status `No Bluetooth adapter is available…` and `NotSupportedError`. `$P doctor` reports this before you drive.
- An error state keeps the dialog open for 7 seconds with `Cancel` relabelled `Close`. A cancel closes it at once.
- The host process stays for about 1.5 seconds after a request ends so it can tell the phone. Check `host-procs` after 3 seconds, not immediately.
- `$P open page` on a page with a pending request reloads it and silently ends that request.
