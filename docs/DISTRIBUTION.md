# Store distribution

The normal GitHub releases (unsigned NSIS / DMG / AppImage, built by
`build-release.yml`) are unchanged. This document covers the **store-ready,
signed** builds produced by `build-store.yml` — a separate, manually-triggered
workflow that stays inert until the secrets below are set.

- **Windows → Microsoft Store** as an MSIX/appx package.
- **macOS → Mac App Store** as a sandboxed `.pkg` (event/hook build).
- **macOS → a notarized `.dmg`** (Developer ID direct download) — kept because
  the App Store build is sandboxed and more limited; the DMG is the full-feature
  version for users who prefer a direct download.

Run it from the Actions tab → **build-store** → *Run workflow*. Each job skips
itself if its secrets are missing, so it is safe to run at any time.

---

## How the macOS builds differ

The overlay normally discovers terminals by **scanning** — enumerating running
`claude` processes and reading `~/.claude/sessions`. The macOS **App Sandbox**
(mandatory for the Mac App Store) forbids both: process-argument enumeration is
not grantable by any permission, and `~/.claude` is outside the container.

So the Mac App Store build runs in **event mode** instead (Electron sets
`process.mas` in App Store builds; `CLAUDE_HUD_FORCE_EVENT=1` forces it in dev):

- It runs a **loopback-only HTTP hub** on `127.0.0.1:4517`
  (`overlay/event-source.mjs` + `lib/hub-core.mjs`).
- On first launch it shows an **onboarding window** (`overlay/onboarding.html`)
  that asks the user to grant access to their `~/.claude` folder (a persisted
  security-scoped bookmark) and then installs the HUD's Claude Code hooks into
  `~/.claude/settings.json` (`lib/hooks-config.mjs`). Those hooks POST each
  session's lifecycle events to the loopback hub.
- Liveness comes from `SessionEnd` events plus an eviction timeout — no process
  scanning.
- **Local only:** the sandboxed build does no LAN sharing or WSL pass-through,
  so it never shows another machine's terminals. (The notarized DMG and the
  Windows build keep the opt-in, passphrase-encrypted LAN sharing.)
- **No click-to-focus:** scripting Terminal from the sandbox would need
  `temporary-exception.apple-events` entitlements (review often questions
  them), so the store build has no Apple Events entitlement and a click on a
  light just shakes it. The notarized DMG keeps click-to-focus.
- `ITSAppUsesNonExemptEncryption` is `false` in the store build only (set in
  `scripts/afterPack.cjs`): the LAN code with AES-256-GCM (`lib/lan.mjs`,
  loaded only via `overlay/net.mjs`) is deleted from that package by the same
  hook (it fails the build if either file is missing or stays), so it has
  no encryption of its own. The DMG and Windows builds keep LAN encryption and
  don't carry the key.
- `build/embedded.provisionprofile` must be world-readable (644) when building
  locally, or Apple rejects the package (ITMS-90255).

**Requirement:** the installed hooks run `node "<bundled hook-report.js>"`, so
the user needs `node` on their `PATH`. Claude Code users already do.

> **Apple review risk.** A sandboxed app that runs a loopback server, writes
> `~/.claude/settings.json`, and scripts Terminal.app is unusual and may draw
> review questions or a rejection. The entitlements are minimal and every
> capability has a clear, user-facing purpose, but approval is not guaranteed.
> The notarized DMG is the fallback if the App Store rejects it.

---

## macOS — Mac App Store (`.pkg`)

Requires the Apple Developer Program. In **App Store Connect**, create the app
record (bundle id `com.jacksonrollins.multi-claude-hud`, matching `appId` in
`electron-builder.yml`). Generate, from the Developer portal:

- a **Mac App Distribution** (3rd Party Mac Developer Application) certificate,
- a **Mac Installer Distribution** (3rd Party Mac Developer Installer)
  certificate,
- a **Mac App Store** provisioning profile for that bundle id.

Add these repository secrets:

| Secret | What it is |
| --- | --- |
| `MAC_MAS_CSC_LINK` | 3rd Party Mac Developer **Application** cert as a base64 `.p12`. |
| `MAC_MAS_CSC_KEY_PASSWORD` | Password for that `.p12`. |
| `MAC_MAS_INSTALLER_CSC_LINK` | 3rd Party Mac Developer **Installer** cert as a base64 `.p12`. |
| `MAC_MAS_INSTALLER_CSC_KEY_PASSWORD` | Password for the installer `.p12`. |
| `MAC_MAS_PROVISION_PROFILE` | The `.provisionprofile`, base64-encoded (`base64 -i app.provisionprofile`). |
| `APPLE_TEAM_ID` | Your 10-character Apple Team ID. |

The `mac-appstore` job decodes the profile to `build/embedded.provisionprofile`,
builds with `electron-builder --mac mas` (sandbox entitlements in
`build/entitlements.mas.plist`), and uploads the signed `.pkg` as the `mac-mas`
artifact. Upload it to App Store Connect with the **Transporter** app, or:

```
xcrun altool --upload-app -f <pkg> -t macos \
  --apiKey "$APPLE_API_KEY_ID" --apiIssuer "$APPLE_API_ISSUER"
```

---

## macOS — notarized DMG (direct download)

Add these as repository secrets:

| Secret | What it is |
| --- | --- |
| `MAC_CSC_LINK` | Your **Developer ID Application** certificate exported as a `.p12`, base64-encoded (`base64 -i cert.p12 \| pbcopy`). |
| `MAC_CSC_KEY_PASSWORD` | The password set when exporting the `.p12`. |
| `APPLE_API_KEY_P8` | Contents of the App Store Connect API key `.p8` file (paste the whole file). |
| `APPLE_API_KEY_ID` | The key's **Key ID** (App Store Connect → Users and Access → Integrations → App Store Connect API). |
| `APPLE_API_ISSUER` | The **Issuer ID** from the same page. |
| `APPLE_TEAM_ID` | Your 10-character Apple Team ID (Membership details). |

The `mac` job writes the `.p8` to a temp file, signs with the Developer ID cert,
enables Hardened Runtime with `build/entitlements.mac.plist`, and notarizes via
the API key. The signed DMG is uploaded as the `mac-dmg` artifact. Verify with
`spctl -a -vvv --type open --context context:primary-signature <dmg>` /
`xcrun stapler validate <dmg>`, then distribute.

> The ad-hoc signer in `scripts/afterPack.cjs` auto-disables whenever
> `MAC_CSC_LINK` is present, so it never clobbers the real signature.

---

## Windows — Microsoft Store (MSIX)

1. In **Partner Center**, reserve the app name to create the product. Open
   **Product management → Product identity** and copy these three values.
2. Add them as repository secrets:

| Secret | Partner Center field |
| --- | --- |
| `APPX_IDENTITY_NAME` | **Package/Identity/Name** (e.g. `1234JacksonRollins.MultiClaudeHUD`). |
| `APPX_PUBLISHER` | **Package/Identity/Publisher** (e.g. `CN=ABCD1234-...`). |
| `APPX_PUBLISHER_DISPLAY_NAME` | **Publisher display name**. |

3. Run **build-store**; download the `windows-msix` artifact (`.appx`). The job
   asserts the `runFullTrust` capability is present in the generated
   `AppxManifest.xml` before uploading (the app needs full Win32 access to
   enumerate processes and focus windows).
4. In Partner Center, create a submission and upload the `.appx` under
   **Packages**. The Store re-signs the package on publish, so no Windows
   code-signing certificate is needed here.

These identity values must match Partner Center exactly or the upload is
rejected. They are injected at build time and are **not** stored in the repo.

### `runFullTrust` justification (for the submission)

Microsoft Store asks you to justify the restricted `runFullTrust` capability.
Paste something like:

> Multi-Claude HUD is a developer tool that shows the live status of the user's
> own Claude Code terminal sessions. It needs full-trust Win32 access to (1)
> enumerate the user's own running `claude` processes to detect active sessions,
> and (2) bring a chosen terminal window to the foreground when the user clicks
> its status light (AttachConsole, SetForegroundWindow, UI Automation). It does
> not modify other processes. Its only network traffic is optional, encrypted
> LAN status sharing among the user's own devices, which does nothing until the
> user sets a shared key in Settings.

---

## Notes

- `build-store.yml` runs on `workflow_dispatch` only; wire it to `release:
  published` later if you want store packages built on every release.
- MSIX requires the Windows SDK's `makeappx`/`signtool`, which the
  `windows-latest` runner already provides.
- Access control on the LAN is a shared passphrase (`lanKey`, AES-256-GCM): with
  no passphrase the app is local-only, and peers only ever see each other when
  they set the identical passphrase. The Mac App Store build omits LAN entirely.
