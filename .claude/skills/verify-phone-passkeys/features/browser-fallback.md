# Security key hand-off and pass-through

Phone Passkeys must never take away what the browser already does. The dialog offers `Use security key`, which gives the request back to the browser's own passkey prompt. Autofill-style requests are never intercepted. When the native host is not installed, requests go to the browser unchanged and the setup page is shown.

## Sub-features

- `fallback-security-key` hands an open request to the browser from the dialog.
- `fallback-conditional` leaves a conditional (autofill) request to the browser, with no dialog.
- `fallback-no-host` leaves requests to the browser when the host is missing, with no dialog.
- `fallback-no-host-setup` opens the setup page on install when the host is missing.

## How to get to it (user POV)

- In the QR dialog, choose `Use security key`.
- Visit a site that offers passkey autofill in its username field.
- Install the extension without installing the native host, then use a site's passkey sign-in.

## Driving it with ppctl

Preconditions:

- Baseline from [README](./README.md) holds.
- The first two bullets need the host registered. The last three need a separate instance without it: `PPV_NAME=nohost $P launch --no-host`, and prefix every command of those bullets with `PPV_NAME=nohost`.

- **Use security key.** Open a sign-in dialog, then choose `Use security key`. Run `$P click --in page '#get'`, `$P wait --in dialog '#status' --text 'Waiting'`, `$P click --in dialog '#use-key'`, then `$P wait-window dialog --gone`. The dialog closes and `$P host-procs` prints `[]` after 3 seconds.
- **Browser took over.** Read the page result. Run `$P wait --in page '#get-result[data-state=rejected]' --timeout 10`. The browser's own implementation answers `NotAllowedError` with message `CredentialsContainer request is not allowed.` That message comes from Firefox, not from the extension, and is the proof of hand-off.
- **Conditional request.** Choose `Conditional get (autofill)`. Run `$P click --in page '#conditional'`, then `$P wait-window dialog --timeout 3`. The wait must time out with exit code 4, `$P text --in page '#conditional-result'` shows `pending`, and `$P host-procs` prints `[]`. End it with `$P click --in page '#abort'`, after which the result is `rejected` with `AbortError`.
- **Missing host, setup page.** Launch without the host. Run `PPV_NAME=nohost $P launch --no-host`. The `READY` output quotes the setup page as `Not found (No such native application phone_passkeys_host). Follow the steps below, then check again.`
- **Missing host, request.** Open the fixture and choose `Sign in (get)`. Run `$P open page`, `$P click --in page '#get'`, then `$P wait-window dialog --timeout 3`. The wait must time out with exit code 4 and `$P text --in page '#get-result'` shows `pending`, because the browser's own prompt now owns the request.
- **Missing host, cleanup.** End the request and the instance. Run `$P click --in page '#abort'` and `PPV_NAME=nohost $P cleanup`.

## Gotchas

- The browser's own passkey prompt is browser chrome. `ppctl` cannot see or click it. Proof of hand-off is the dialog closing plus a result that the extension could not have produced.
- After `Use security key` the browser rejects at once with `CredentialsContainer request is not allowed.`, in headless Firefox and Zen and in headed Zen alike. The browser's own prompt never appears under this harness, so the hand-off is proven but a usable security-key prompt is not. A result with the message `The operation either timed out or was not allowed.` means no hand-off happened: that is the extension's own cancel text.
- With the host missing, a second setup tab opens on a request only when more than 60 seconds have passed since the last one. Right after launch, expect exactly one setup tab.
- A `--no-host` instance cannot verify any dialog behaviour. `$P doctor` says so.
- A timed-out `wait-window` is the expected result in three bullets here. Check for exit code 4, not for success.
