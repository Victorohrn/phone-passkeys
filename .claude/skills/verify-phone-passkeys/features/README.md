# Phone Passkeys verification map

This directory is the maintained source for verifying the user-facing behaviour of Phone Passkeys. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Run from the repo root with `P=.claude/skills/verify-phone-passkeys/ppctl`.
- `$P launch` printed `READY` and quoted the setup page as `Installed (version X) and Bluetooth is available. You are ready to go.`
- `$P doctor` exits 0.
- `$P open page` shows the fixture site titled `Phone Passkeys verification fixture`.
- Never drive a browser that this run did not launch.

## Driving conventions

- Start each recipe with no dialog open and no pending request. `$P open page` re-navigates the fixture and ends any pending request.
- One request at a time is a product rule. Finish or cancel a request before the next bullet unless the bullet says otherwise.
- Use the selectors in the feature file. They are element ids from `extension/*.html` and the fixture.
- Treat every command as literal.
- Wait with `$P wait` or `$P wait-window`, not `sleep`.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- Dialog proof is a `screenshot` plus a `snapshot` of `dialog`. QR proof adds `decode-qr`.
- Page-side proof is the `data-state` and text of the fixture's result element.
- Request proof includes `$P host-procs` (running during, `[]` after) and the matching lines of `$P host-log`.
- Record the sub-feature ID and entry point in each artifact name.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path. A sub-feature marked `human` is unverified unless a person scanned the code in this run.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behaviour. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behaviour.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with ppctl` starts with `Preconditions:` and uses labelled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Passkey request](./passkey-request.md) covers the QR dialog for sign-in and registration, its cancel paths, the one-request rule, and the phone ceremony.
- [Security key hand-off and pass-through](./browser-fallback.md) covers `Use security key`, conditional requests, and behaviour when the native host is missing.
- [Host status](./host-status.md) covers the toolbar popup, the setup page, and `Check again`.
- [Capability probes](./capabilities.md) covers what a site learns when it asks whether passkeys are supported.
- [Native host protocol](./host-protocol.md) covers the host on its own, without a browser.
