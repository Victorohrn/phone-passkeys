---
name: verify-phone-passkeys
description: Launch and drive the real Phone Passkeys WebExtension (QR dialog, toolbar popup, setup page) with its Rust native host in an isolated headless Firefox or Zen, and capture proof. Use when a change to extension/ or host/ must be shown working in the browser, not only in unit tests, or when asked to verify, screenshot or reproduce passkey-dialog behaviour.
---

# Verify Phone Passkeys

Phone Passkeys is a Firefox/Zen WebExtension (`extension/`) plus a Rust native messaging host (`host/`). A site calls `navigator.credentials.get/create`, the extension opens a QR dialog window, and the host runs the phone ceremony over Bluetooth and a vendor tunnel.

All commands below run from the repo root. The harness is `.claude/skills/verify-phone-passkeys/ppctl` (Python standard library only, speaks Marionette to the browser). Set this once per shell:

```sh
P=.claude/skills/verify-phone-passkeys/ppctl
```

Read [`features/README.md`](features/README.md) before driving, then follow the matching feature file.

## What can and cannot be proven here

- **Automatable:** everything up to and around the phone: interception, the dialog and its states, a real scannable `FIDO:/` QR code, cancel paths, security-key hand-off, pass-through, capability probes, host status in popup and setup page, missing-host behaviour, the host's stdio protocol.
- **Needs a human with a phone:** the states `connecting` and `connected`, and a resolved credential. No mock exists for the phone and none may be added. Report these as not verified unless a person scanned the code (see [features/passkey-request.md](features/passkey-request.md), `request-phone`).

## Launch

```sh
$P launch                      # headless Firefox, host registered
$P launch --no-host            # same, host deliberately not registered
$P launch --browser zen-browser
$P launch --headed             # visible window, for a human phone scan
```

Launch runs `cargo build --release` for the host, creates a throwaway profile and a private `HOME` under `/tmp/verify-phone-passkeys/<name>/instance/`, writes the native messaging manifest into that `HOME`, starts the browser with Marionette on a free port, serves the fixture relying-party page on a free `http://localhost:<port>/`, and installs `extension/` as a temporary add-on.

Ready means the line `READY instance=...` is printed. It is printed only after the extension's own first-run setup tab opened and finished its host check. The line after it quotes what the setup page says. With the host registered it must read `Installed (version X) and Bluetooth is available. You are ready to go.`

`<name>` is `$PPV_NAME`, default `default`. Two instances with different names run side by side. `launch` refuses to start over a running instance of the same name.

The user's real browser, real profile and real `~/.mozilla/native-messaging-hosts` are never used. Do not point `ppctl` or Marionette at a browser this run did not start.

Teardown is `$P cleanup` (see Cleanup).

## Doctor

```sh
$P doctor
```

Read-only. Run it first whenever anything looks off. It exits 0 with `OK: this instance is worth driving.` only if all of these hold, and otherwise prints the fix:

- the recorded browser pid is alive and runs this instance's profile
- the fixture server is alive, Marionette answers
- the extension is loaded, from this checkout, at the version in `extension/manifest.json`
- no file in `extension/` changed since launch (`background.js` is loaded once, so an edit needs a relaunch)
- the manifest in the instance `HOME` points at `host/target/release/phone-passkeys-host`, the binary is newer than `host/src`, it answers `ping`, and it reports Bluetooth available

After editing `extension/` or `host/`, run `$P cleanup && $P launch`. There is no reload.

## Drive

A `TARGET` names a window by what it shows: `page` (the fixture site), `dialog` (the QR window), `setup`, `popup`, or `url:SUBSTRING`.

```sh
$P windows                                   # what is open, with target names
$P open page | setup | popup | <url>         # open or re-navigate a tab
$P click --in TARGET 'CSS'                   # real element click (user activation)
$P key --in TARGET Escape                    # Escape, Enter, Tab
$P close --in TARGET                         # close the window, like its X button
$P text --in TARGET 'CSS'                    # print textContent
$P wait --in TARGET 'CSS' [--text S] [--gone] [--timeout 15]
$P wait-window TARGET [--gone] [--timeout 15]
$P eval --in TARGET 'return document.title'  # read-only inspection
$P host-procs                                # pids of host processes this instance started
$P host-log                                  # tail of the host's debug log
```

Wait with `wait` and `wait-window`, never with `sleep`. A timeout exits 4 and prints what was last seen.

Stable handles in the product:

| Where | Selector | Meaning |
| --- | --- | --- |
| dialog | `#heading` | `Use a passkey` (get) or `Create a passkey` (create) |
| dialog | `.rp` | relying party id shown to the user |
| dialog | `#status` | state line, gets class `error` on failure |
| dialog | `#qr-img` | QR image, hidden until the host sent a code |
| dialog | `#qr.scanned` | present in states `connecting` and `connected` |
| dialog | `#cancel`, `#use-key` | `Cancel` (becomes `Close` on error), `Use security key` |
| popup | `#status .ok`, `#status .bad` | host reachable or not |
| popup | `#setup` | `Setup instructions` link |
| setup | `#status.ok`, `#status.bad`, `#recheck` | host status and `Check again` |

Dialog status texts: `Preparing a QR code…`, `Waiting for you to scan the code…`, `Phone found. Connecting…`, `Connected. Follow the prompts on your phone.`, `The connection failed. Showing a new code…`.

The fixture page (`fixture/index.html`, verification scaffolding, not product code) plays the relying-party site. Its buttons call the real `navigator.credentials` API: `#get`, `#create`, `#conditional`, `#abort`, `#probe`. Each writes how its promise settled into `#get-result`, `#create-result`, `#conditional-result`, `#probe-result`, whose `data-state` is `idle`, `pending`, `resolved` or `rejected`.

The host can also be driven without a browser, over its stdio protocol:

```sh
tools/host-smoke-test.py --wait 5            # ping, QR, cancel, clean exit
```

## Evidence

Everything lands in `/tmp/verify-phone-passkeys/<name>/evidence/` and survives cleanup.

```sh
$P screenshot --in TARGET NAME     # evidence/NAME.png
$P snapshot --in TARGET NAME       # evidence/NAME.json: url, title, text, buttons, images, data-state elements
$P decode-qr NAME                  # decodes evidence/NAME.png with zbarimg, must start with FIDO:/
```

- `transcript.jsonl` gets one line per `ppctl` action with its result. It is the action record.
- `cleanup` copies the host debug log and browser log to `evidence/logs/`.

Proof standards:

- Drive the real user path: click the page button, then act in the window the extension opened. Do not call extension internals, post `phone-passkeys:*` messages by hand, or use `eval` to change state. `eval` is for reading.
- Capture the action and the resulting state: the dialog before the action, and the page's `data-state` after it.
- Verify side effects next to what is visible: `host-procs` is non-empty while a request runs and `[]` within 3 s after it ends, and `host-log` shows the request with the expected origin and `relying_party_id`.
- Name the feature ID and entry point with each artifact (use them in `NAME`, as in `request-get-waiting`).
- No mocks. The only stand-in is the fixture page, which sits where a production boundary already is (any site may call WebAuthn).
- Unit tests (`node tools/page-js-test.mjs`, `cargo test --manifest-path host/Cargo.toml`) are useful but are not proof of app behaviour.

## Cleanup

```sh
$P cleanup
```

Stops only the browser and fixture server recorded in this instance's `state.json` (by process group, after checking the command line is ours), copies logs into the evidence directory, and removes `/tmp/verify-phone-passkeys/<name>/instance/`. It prints the evidence files that remain. Run it after failed attempts too. Never `pkill firefox` or kill by name: the user's own browser is running on this machine.

For a second instance, pass the same `PPV_NAME` to cleanup that launch used.

## Not covered by this harness

- `./install.sh` and `./sign.sh` write to the real `~/.mozilla` and talk to addons.mozilla.org. Do not run them as part of verification without the user asking.
- The toolbar button itself. The popup is driven by opening `popup.html` in a tab, which runs the same document and script.
