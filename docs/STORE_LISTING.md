# Store listing — Multi-Claude HUD

Copy for the Microsoft Store (Partner Center) and Mac App Store (App Store
Connect) submissions. Field limits are noted so the text can be pasted as is.
Build and signing steps are in [DISTRIBUTION.md](./DISTRIBUTION.md).

## Shared answers

| Field | Value |
|---|---|
| App name | Multi-Claude HUD |
| Category | Developer Tools (Mac: `public.app-category.developer-tools`) |
| Price | Free |
| Privacy policy URL | https://github.com/jacksonkr/multi-claude-hud/blob/main/docs/PRIVACY.md |
| Support URL | https://github.com/jacksonkr/multi-claude-hud/issues |
| Website | https://github.com/jacksonkr/multi-claude-hud |
| Copyright | © 2026 Jackson Rollins |
| Age rating | Apple: 4+ (answer "None" to every content question). Microsoft (IARC): no violence, language, user interaction, purchases or location → Everyone / PEGI 3 |
| Data collection | None. Apple App Privacy: **Data Not Collected**. Microsoft: the app does not collect personal information |
| Contact email | _you fill in; stores require one and it isn't kept in the repo_ |

### Trademark risk (read before submitting)

The name contains **"Claude"**, which is Anthropic's trademark. Apple
(guideline 5.2.1) and Microsoft (policy 10.1.4) can reject an app whose name
uses someone else's trademark without permission. The listing text below uses
"for Claude Code" only to describe what the app works with, and says the app
is not affiliated with Anthropic. If a store pushes back on the name, the
fallback is a name without the mark, e.g. **"Terminal Lights for Claude Code"**
is still descriptive, but a name like **"Multi-Agent HUD"** or **"Agent Status
HUD"** avoids the issue entirely.

## Mac App Store (App Store Connect)

**Name** (30 max): `Multi-Claude HUD`

**Subtitle** (30 max): `Status lights for Claude Code`

**Promotional text** (170 max):

> See every Claude Code terminal at a glance: green while it works, yellow
> when it needs you, red when it's done, with a timer on every light.

**Keywords** (100 max, comma separated, no spaces needed):

```
claude code,terminal,status,overlay,hud,ai agent,developer,monitor,productivity
```

**Description** (4000 max):

> Running several Claude Code terminals at once? Multi-Claude HUD puts a small
> status light for each one in the corner of your screen, always on top and out
> of your way.
>
> • Green: Claude is working.
> • Yellow: Claude is waiting for your answer.
> • Red: Claude has finished.
> • Red and green: Claude has finished, but a background task is still running.
>
> Each light shows how long that terminal has been in its current state, and
> blinks when the state changes, so you notice the moment a terminal needs you.
>
> The panel lets clicks pass through to whatever is behind it. Move the mouse
> near it and it becomes fully visible and zooms in. Pin favorite terminals to
> the top, sort by status, name or age, pick an alert sound, and set its
> opacity and position.
>
> The Report tab shows how long each terminal spent working, waiting on you,
> running background tasks and idle, over the last hour, day, week, month or
> year, as a table or a chart.
>
> Private by design: everything stays on your Mac. No account, no analytics,
> nothing sent to any server.
>
> Setup: on first launch the app asks for access to your ~/.claude folder so it
> can add small hooks to Claude Code's settings. The hooks report status only
> to the app on your Mac. Requires Claude Code and Node.js.
>
> Multi-Claude HUD is an independent app and is not affiliated with or
> endorsed by Anthropic. Claude and Claude Code are trademarks of Anthropic,
> PBC.

**App Review notes** (for the reviewer):

> Multi-Claude HUD shows the status of the user's Claude Code (a command-line
> tool from Anthropic) terminal sessions. To test: install Claude Code
> (https://docs.claude.com/en/docs/claude-code), launch Multi-Claude HUD, follow
> the first-run screen to grant access to ~/.claude (the app adds hooks to
> ~/.claude/settings.json and backs it up first), then run `claude` in
> Terminal. A light appears in the top-right corner and changes color as the
> session works and finishes.
>
> Why the entitlements are needed:
> • Network server (127.0.0.1 only): Claude Code's hooks deliver status events
> to the app over the loopback interface. Nothing is reachable from other
> machines.
> • User-selected file access + app-scoped bookmark: to install the hooks in
> ~/.claude/settings.json after the user picks that folder.

The Mac App Store build has no click-to-focus, LAN sharing or hub: scripting
Terminal from the sandbox would need temporary-exception entitlements, which
review often questions. Don't mention those features in the Mac listing. The
Mac screenshots are rendered as the sandboxed build (one Mac, no LAN section).

## Microsoft Store (Partner Center)

**Short description** (Partner Center shows this first; keep under ~270
characters):

> Status lights for every Claude Code terminal, always on top: green while it
> works, yellow when it needs you, red when it's done. Click a light to jump to
> that terminal.

**Description** (10,000 max): use the Mac description above, but replace the
"Setup" paragraph with:

> Works with Claude Code in Windows Terminal, PowerShell, Command Prompt and
> WSL. It also finds terminals that use separate Claude accounts. Optional,
> encrypted LAN sharing shows the terminals on your other computers too.

**Product features** (up to 20, 200 characters each):

1. One status light per Claude Code terminal, always on top
2. Green working, yellow waiting on you, red finished, split for background tasks
3. Time-in-state on every light, and a blink when it changes
4. Click a light to bring its terminal to the front
5. Click-through panel that becomes fully visible and zooms in when you move the mouse near it
6. Report tab: time in each state per terminal, from the last hour to the last year
7. Favorites, sorting, opacity, placement and alert sounds
8. Finds WSL terminals and separate Claude accounts automatically
9. Optional encrypted LAN sharing between your computers
10. No account, no analytics, nothing leaves your network

**Search terms** (up to 7, 30 characters each):

`claude code`, `terminal status`, `ai agent monitor`, `developer overlay`,
`hud`, `coding assistant`, `productivity`

**Restricted capability justification (`runFullTrust`)**: see
[DISTRIBUTION.md](./DISTRIBUTION.md#runfulltrust-justification-for-the-submission).

## Screenshots

Generate them with:

```bash
npm run screenshots
```

This renders the app's real overlay and Settings/Report pages offscreen, fed
with sample terminals (fictional project names), places them on a desktop
backdrop with a caption, and writes them to `store-screenshots/` (git-ignored):
`mac-1..5.png` at 2880×1800 and `ms-1..5.png` at 3840×2160. Rerun it after UI
changes. The generator lives in `tools/store-shots/`, where the sample data
(`preload.cjs`) and captions (`compose.cjs`) can be edited.

| # | Shot | Caption |
|---|---|---|
| 1 | The overlay over a desktop, 7 lights in mixed states, including a parked job | Every Claude Code terminal, at a glance |
| 2 | Hovered: panel zoomed to 2× | Hover to zoom. Click to jump. (Mac: Hover to zoom in) |
| 3 | Report tab, Graph view, Week | See where the time went |
| 4 | Report tab, Numbers view, Week | Exact numbers for any range |
| 5 | Settings tab | Make it yours |

Sizes:

- **Mac App Store**: 16:10, one of 1280×800, 1440×900, 2560×1600 or
  2880×1800. 1 to 10 images.
- **Microsoft Store**: PNG, at least 1366×768 (1920×1080 or 3840×2160
  recommended). 1 to 10 images, at least 1 required.

The overlay is small, so crop or zoom on desktop shots so the lights are
clearly visible at store thumbnail size.
