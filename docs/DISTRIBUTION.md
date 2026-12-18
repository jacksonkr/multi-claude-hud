# Store distribution

The normal GitHub releases (unsigned NSIS / DMG / AppImage, built by
`build-release.yml`) are unchanged. This document covers the **store-ready,
signed** builds produced by `build-store.yml` — a separate, manually-triggered
workflow that stays inert until the secrets below are set.

- **Windows → Microsoft Store** as an MSIX/appx package.
- **macOS → a notarized `.dmg`** (Developer ID, *not* the Mac App Store — the
  App Sandbox would break process scanning and Terminal control).

Run it from the Actions tab → **build-store** → *Run workflow*. Each job skips
itself if its secrets are missing, so it is safe to run at any time.

## macOS (notarized DMG)

Requires the Apple Developer Program. Add these as repository secrets
(Settings → Secrets and variables → Actions):

| Secret | What it is |
| --- | --- |
| `MAC_CSC_LINK` | Your **Developer ID Application** certificate exported as a `.p12`, base64-encoded (`base64 -i cert.p12 \| pbcopy`). |
| `MAC_CSC_KEY_PASSWORD` | The password set when exporting the `.p12`. |
| `APPLE_API_KEY_P8` | Contents of the App Store Connect API key `.p8` file (paste the whole file). |
| `APPLE_API_KEY_ID` | The key's **Key ID** (App Store Connect → Users and Access → Integrations → App Store Connect API). |
| `APPLE_API_ISSUER` | The **Issuer ID** from the same page. |
| `APPLE_TEAM_ID` | Your 10-character Apple Team ID (Membership details). |

The workflow writes the `.p8` to a temp file, signs with the Developer ID cert,
enables Hardened Runtime with `build/entitlements.mac.plist`, and notarizes via
the API key. The signed DMG is uploaded as the `mac-dmg` artifact. Download it,
verify with `spctl -a -vvv --type open --context context:primary-signature
<dmg>` / `xcrun stapler validate <dmg>`, then distribute.

> The ad-hoc signer in `scripts/afterPack.cjs` auto-disables whenever
> `MAC_CSC_LINK` is present, so it never clobbers the real signature.

## Windows (Microsoft Store / MSIX)

1. In **Partner Center**, reserve the app name to create the product. Open
   **Product management → Product identity** and copy these three values.
2. Add them as repository secrets:

| Secret | Partner Center field |
| --- | --- |
| `APPX_IDENTITY_NAME` | **Package/Identity/Name** (e.g. `1234JacksonRollins.MultiClaudeHUD`). |
| `APPX_PUBLISHER` | **Package/Identity/Publisher** (e.g. `CN=ABCD1234-...`). |
| `APPX_PUBLISHER_DISPLAY_NAME` | **Publisher display name**. |

3. Run **build-store**; download the `windows-msix` artifact (`.appx`).
4. In Partner Center, create a submission and upload the `.appx` under
   **Packages**. The Store re-signs the package on publish, so no Windows
   code-signing certificate is needed here.

These identity values must match Partner Center exactly or the upload is
rejected. They are injected at build time and are **not** stored in the repo.

## Notes

- `build-store.yml` runs on `workflow_dispatch` only; wire it to `release:
  published` later if you want store packages built on every release.
- MSIX requires the Windows SDK's `makeappx`/`signtool`, which the
  `windows-latest` runner already provides.
