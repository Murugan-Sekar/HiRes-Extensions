# HiRes-Extensions

Extension repository for HiRes-Streamer. Add this repo's GitHub link in the app's **Store** tab, then install an extension.

## Extensions

- **Internet Archive**: freely shared live concerts (etree) and netlabel releases in FLAC, up to 24-bit. No account needed. Stream-only and restricted recordings are excluded.

## Change or add an extension

1. Edit `extensions/<name>/`. Each folder needs a `manifest.json` and an `index.js`.
2. Raise `version` in `manifest.json`, or the app will not offer the update.
3. Run `powershell -ExecutionPolicy Bypass -File build.ps1`. This rebuilds `dist/` and `registry.json`.
4. Commit and push, including `dist/` and `registry.json`.

The repo must be public, because the app downloads from it without signing in.

## Adding a paid service later

Use the service's official API, within its terms. Do not put keys in this repo: declare a setting with `"secret": true` in `manifest.json` and type the key in the app.