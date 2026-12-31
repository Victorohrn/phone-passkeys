# Phone Passkeys

## Layout

- `extension/` contains the Firefox and Zen WebExtension. `page.js` runs in the page, `bridge.js` relays requests, and `background.js` owns the dialog and native connection.
- `host/src/` contains the Rust native messaging host. Keep stdout for framed JSON and send logs to stderr.
- Keep the extension ID in `extension/manifest.json` and `install.sh` in sync.
- Leave `host/vendor/` alone unless the task calls for a library patch. See `host/VENDOR.md`.

## Checks

Run commands from the repository root. See [Development](README.md#development) for the full CI sequence.

- Run `cargo test --release --manifest-path host/Cargo.toml` for the host.
- Run `cargo clippy --release --manifest-path host/Cargo.toml -- -D warnings` for lint.
- Run `(set -e; for test in tools/*-test.mjs; do node "$test"; done)` with Node.js 22 for the extension.
- Run `npx --yes web-ext@10 lint --source-dir extension --no-input` before packaging.
- Use `.claude/skills/verify-phone-passkeys/SKILL.md` for isolated browser checks.
- Use a temporary HOME and XDG_DATA_HOME to test `./install.sh` without replacing the user's host registration.

## Demo

With Node.js 22, Chromium, FFmpeg, and qrencode installed, set `REPO_STANDARD` to the repo-standard skill directory.
Run `node "$REPO_STANDARD/scripts/record-demo.mjs" assets/demo.json`.
Set `CHROME` to the Chromium executable if the recorder cannot find it.

The recorder loads the extension pages with sample runtime messages.
The QR codes contain only demo text. Inspect each frame in the printed directory.
Keep real accounts, machine names, keys, and debug logs out of screenshots and commits.

## Owner approval

Ask before signing, submitting to AMO, pushing a release tag, or merging into main.
A `v*` tag publishes a GitHub release.
