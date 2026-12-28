# Privacy Policy — Multi-Claude HUD

_Last updated: December 28, 2026_

Multi-Claude HUD is a desktop overlay that shows a status light for each Claude
Code terminal you have open. It runs entirely on your own computers. **We don't
collect, store or receive any of your data.** There are no accounts, no
analytics, no ads, no crash reporting and no automatic update checks, and the
app never contacts a server run by us or anyone else.

## What the app reads on your computer

To work out which Claude Code terminals are open and what each is doing, the
app reads:

- **Claude Code's session files**: the small status files Claude Code keeps in
  the `sessions` folder of each Claude config folder (for example
  `~/.claude/sessions`). These hold a terminal's name, working folder, process
  ID and status (working, waiting, idle). The app never reads your
  conversations, prompts or code.
- **The list of running processes**, to check that each session's Claude
  process is still running and whether it has a background task running.
- **WSL distributions** (Windows only), which it scans the same way when they
  are running.

The **Mac App Store version** reads none of the above. Instead, with your
permission, it adds small "hooks" to Claude Code's settings file
(`~/.claude/settings.json`, which it backs up first). The hooks tell the app
when a terminal starts, stops working, waits for you, or closes. They send that
only to the app itself, over a connection that never leaves your Mac
(`127.0.0.1`).

## What the app stores on your computer

In the app's own data folder, and nowhere else:

- **Your settings** (placement, opacity, favorites, sort order, sounds, and
  your LAN network key if you set one).
- **An activity log** used by the Report tab: when each terminal changed state,
  with its name and machine name. It is kept for one year and older entries
  are deleted automatically.

Uninstalling the app and deleting its data folder removes all of it.

## What the app sends, and only if you turn it on

- **LAN sharing** is off until you set a network key in Settings. When it's on,
  the app broadcasts this computer's terminal list (machine name, user name,
  operating system, and each terminal's name, working folder, process ID and
  status) to other devices on your local network that have the same key. Every
  message is encrypted with AES-256-GCM using a key derived from your
  passphrase. Devices without the passphrase can't read or forge them. Nothing
  is sent beyond your local network.
- **The optional hub** (`server.js`, which you run yourself from the source
  code) collects the same information from your own machines. It runs on a
  computer you control, and nothing is sent anywhere else.

## Permissions the app may ask for

- **Control of Terminal / your terminal app** (macOS Automation, or Windows
  window activation): used only to bring a terminal to the front when you click
  its light. You can refuse; the lights still work.
- **Access to your `~/.claude` folder** (Mac App Store version): used only to
  install and update the hooks described above.

## Children

The app is a developer tool. It isn't aimed at children and collects nothing
from anyone.

## Changes

If this policy changes, the new version will be posted at this address with a
new "Last updated" date.

## Contact

Questions or concerns: open an issue at
<https://github.com/jacksonkr/multi-claude-hud/issues>.

Multi-Claude HUD is an independent project and is not affiliated with or
endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic, PBC.
