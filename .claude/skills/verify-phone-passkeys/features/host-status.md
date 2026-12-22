# Host status

The user can check at any time whether the native helper is installed and whether Bluetooth is available. The toolbar popup shows a one-line status. The setup page shows the same status with install instructions and a `Check again` button.

## Sub-features

- `status-popup-ok` shows the installed host version and Bluetooth state in the popup.
- `status-popup-missing` says the host is not reachable.
- `status-popup-setup-link` opens the setup page from the popup.
- `status-setup-ok` shows `Installed … You are ready to go.` on the setup page.
- `status-setup-missing` shows `Not found (…)` on the setup page.
- `status-setup-recheck` re-runs the check from `Check again`.
- `status-first-run` opens the setup page when the extension is installed.

## How to get to it (user POV)

- Click the Phone Passkeys toolbar icon.
- In the popup, choose `Setup instructions`.
- Open the add-on's Preferences from the add-ons manager.
- Install the extension. The setup page opens by itself.

## Driving it with ppctl

Preconditions:

- Baseline from [README](./README.md) holds.
- The `missing` bullets need a separate instance: `PPV_NAME=nohost $P launch --no-host`, with `PPV_NAME=nohost` on each command.

- **First run.** Look at what launch opened. Run `$P windows`. A `setup` tab titled `Set up Phone Passkeys` is listed without anyone opening it.
- **Popup, host present.** Open the popup. Run `$P open popup` then `$P wait --in popup '#status .ok'`. It prints `Native host v<version> is installed. Bluetooth: available.` with the version from `host/Cargo.toml`.
- **Popup setup link.** Choose `Setup instructions`. Run `$P click --in popup '#setup'` then `$P wait-window popup --gone`. The popup closes and `$P windows` lists one more `setup` tab than before.
- **Setup page, host present.** Open the setup page. Run `$P open setup` then `$P wait --in setup '#status.ok'`. It prints `Installed (version <version>) and Bluetooth is available. You are ready to go.`
- **Check again.** Choose `Check again`. Run `$P click --in setup '#recheck'` then `$P wait --in setup '#status.ok'`. The same ready text returns after a brief `Checking…`.
- **Popup, host missing.** In the `nohost` instance, open the popup. Run `$P open popup` then `$P wait --in popup '#status .bad'`. It prints `Native host not reachable (No such native application phone_passkeys_host). Run install.sh from the project folder and restart the browser.`
- **Setup page, host missing.** In the `nohost` instance, open the setup page. Run `$P open setup` then `$P wait --in setup '#status.bad'`. It prints `Not found (No such native application phone_passkeys_host). Follow the steps below, then check again.`
- **Proof.** Capture each state. Run `$P screenshot --in popup status-popup-ok` and `$P snapshot --in setup status-setup-ok`, with matching names for the missing-host states.

## Gotchas

- The popup is driven as a tab at `popup.html`, not through the toolbar button. Report the toolbar click itself as not driven.
- The add-on Preferences entry point opens the same `setup.html` in a tab. It is not driven through the add-ons manager.
- `Check again` is fast. Do not assert on the transient `Checking…` text.
- The Bluetooth-off variants (`Bluetooth: not available…`, `no Bluetooth adapter was found`) need the machine's adapter powered off, which affects the user's other devices. Do not toggle Bluetooth without asking. Report those variants as not verified.
- Each status check starts a short-lived host process. `$P host-procs` can list a pid for a moment after opening the popup or setup page.
