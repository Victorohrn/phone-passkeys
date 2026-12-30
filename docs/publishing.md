# Publish Phone Passkeys

Get owner approval before signing, submitting, or tagging a release.

## Sign the extension

1. Confirm the name and `browser_specific_settings.gecko.id` in
   `extension/manifest.json` before the first upload. Increase `version` for each update.
2. Review `amo-metadata.json`, [reviewer notes](../REVIEWER_NOTES.md),
   `assets/listing-icon-128.png`, and `assets/listing-icon-64.png`.
3. Set `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` from the AMO API keys page
   in your environment or `~/.config/phone-passkeys/amo.env`.
   The script also resolves 1Password references with the `op` CLI.
4. Run one of the following commands from the repository root.

| Command | Result |
| --- | --- |
| `./sign.sh unlisted` | A signed XPI in `dist/` for self-distribution |
| `./sign.sh listed` | A submission to addons.mozilla.org for human review |

Reviewers can read the extension source directly. The package contains
no generated or minified JavaScript.

## GitHub releases

On a `v*` tag, [CI](../.github/workflows/ci.yml) publishes the prebuilt
Linux x86-64 host archive and the unsigned XPI to a GitHub release.
