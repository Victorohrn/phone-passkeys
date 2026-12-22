# Capability probes

Many sites ask the browser whether passkeys are usable before they show a passkey option. With Phone Passkeys installed, a site is told that a user-verifying platform authenticator and the hybrid (phone) transport are available, so the passkey option appears.

## Sub-features

- `caps-uvpaa` answers `true` to the platform-authenticator availability check.
- `caps-client` reports `hybridTransport`, `relatedOrigins`, `passkeyPlatformAuthenticator` and `userVerifyingPlatformAuthenticator` as `true` in the client capabilities.
- `caps-preserved` keeps the browser's own other capability values.

## How to get to it (user POV)

- Visit a site that only shows its passkey option when the browser reports support. The option is offered.
- In the fixture, choose `Probe capabilities`.

## Driving it with ppctl

Preconditions:

- Baseline from [README](./README.md) holds. The host does not need to be registered.

- **Probe.** Choose `Probe capabilities`. Run `$P click --in page '#probe'` then `$P wait --in page '#probe-result[data-state=resolved]'`. The printed JSON has `"isUserVerifyingPlatformAuthenticatorAvailable": true` and, under `clientCapabilities`, `true` for `hybridTransport`, `relatedOrigins`, `passkeyPlatformAuthenticator` and `userVerifyingPlatformAuthenticator`.
- **Browser values kept.** Read the same output. `clientCapabilities` also contains keys the extension does not set, such as `conditionalGet` and `extension:prf`, with the browser's values.
- **Proof.** Capture the result. Run `$P snapshot --in page caps-probe`. The `states` entry with id `probe-result` holds the JSON.

## Gotchas

- These answers do not depend on the native host or Bluetooth. They are `true` even in a `--no-host` instance. That is current behaviour, not a harness fault.
- The fixture is served from `http://localhost`, a secure context. On a plain `http://` origin other than localhost the extension does nothing and the browser's own answers appear.
- Proving that a real site then offers its passkey option needs that site. Name the site and drive it with `$P open <url>` and `url:` targets. That is not covered by the fixture.
