// Multi-Claude HUD — desktop overlay (Electron main process).
//
// A frameless, transparent, always-on-top, click-through window pinned to a
// corner of the primary display, showing one status light per Claude terminal:
//   • green  — actively working
//   • yellow — stopped (idle), less than the red threshold ago
//   • red    — stopped for the red threshold (default 5 min) or longer
//
// Everything is driven from the tray ("quick-launch") icon: opacity, sort
// order, favorites (pinned to top), and a full Settings window. Settings
// persist across restarts in the app's userData folder.

const {
  app,
  BrowserWindow,
  screen,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  dialog,
  shell,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { pathToFileURL } = require("node:url");
const { execFile } = require("node:child_process");

let net = null; // LAN/local networking engine (loaded after app ready)
let onboardingWin = null;

// In the Mac App Store (sandboxed) build, process scanning and reading
// ~/.claude are forbidden, so we switch to the event/hook data source
// (overlay/event-source.mjs) instead of the scanning net engine. Electron sets
// process.mas only in MAS builds; CLAUDE_HUD_FORCE_EVENT=1 forces it in dev so
// the path can be exercised off a Mac.
const SANDBOXED = process.mas === true;
const USE_EVENTS = SANDBOXED || process.env.CLAUDE_HUD_FORCE_EVENT === "1";
// Apple rejects outside donation links, so the Mac App Store build has none.
const DONATE_URL = SANDBOXED ? null : "https://buymeacoffee.com/bluernd";
const openDonate = () => DONATE_URL && shell.openExternal(DONATE_URL);
const EVENT_PORT = Number(process.env.CLAUDE_HUD_EVENT_PORT || 4517);

// ---- Settings (persisted) -------------------------------------------------

const SETTINGS_PATH = path.join(app.getPath("userData"), "hud-settings.json");

const H_POS = ["left", "center", "right"];
const V_POS = ["top", "middle", "bottom"];
const SORT_MODES = ["status", "alpha", "lifetime", "recent"];
const SORT_LABELS = {
  status: "Status (working first)",
  alpha: "Name (A–Z)",
  lifetime: "Lifetime (oldest first)",
  recent: "Recently finished",
};
const SORT_DIRS = ["desc", "asc"];
// Each mode's natural direction — mirrors SORT_DEFAULT_DIR in shared.mjs (which
// this CommonJS file can't import). Selecting a mode resets the direction to it.
const SORT_DEFAULT_DIR = { status: "desc", alpha: "asc", lifetime: "asc", recent: "desc" };
// What "descending" / "ascending" mean for each mode, for the tray menu.
const SORT_DIR_LABELS = {
  status: { desc: "Working first", asc: "Idle first" },
  alpha: { desc: "Z → A", asc: "A → Z" },
  lifetime: { desc: "Newest first", asc: "Oldest first" },
  recent: { desc: "Most recently finished first", asc: "Finished longest ago first" },
};

const DEFAULTS = {
  opacity: 0.6,
  hoverOpaque: true, // lift a chip to 100% while the mouse is over it
  hoverZoom: 200, // how much the panel grows on hover, relative to its resting size
  baseScale: 100, // resting size of the panel, in percent (20–200)
  hPos: "right", // window horizontal placement: left | center | right
  vPos: "top", // window vertical placement: top | middle | bottom
  align: "right", // circle/chip alignment within the panel: left | center | right
  sortMode: "status",
  sortDir: "desc", // asc | desc — direction for sortMode (see SORT_DEFAULT_DIR)
  favManual: false, // true = favorites use their drag order instead of the sort
  soundMode: "off", // off | any | waiting (→ yellow) | done (→ red)
  soundScope: "all", // all | favorites — which lights may chime
  soundVolume: 100, // chime loudness in percent (0–200)
  favorites: [], // stable keys "host::name" pinned to the top
  hidden: [], // stable keys hidden from the overlay
  // LAN sharing (secure, opt-in). Needs a key before anything leaves/enters.
  // off | send (this machine only) | receive (other machines only) | all.
  lanMode: "receive",
  lanKey: "",
};
const LAN_MODES = ["off", "send", "receive", "all"];

// The window is kept large and transparent so the panel can zoom on hover (up
// to ~300%) without being clipped; only the panel's pixels are ever visible.
const WIN_W = 620;
const WIN_H = 1000;
const WIN_MARGIN = 14;

function readHubFromConfig() {
  try {
    const cfg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "hud.config.json"), "utf8")
    );
    if (cfg.hub) return cfg.hub;
  } catch {
    /* none */
  }
  return null;
}
const HUB = process.env.CLAUDE_HUD_URL || readHubFromConfig() || "http://localhost:4500";

let settings = { ...DEFAULTS };
function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf8"));
  } catch {
    saved = {};
  }
  // Migrate the legacy single `corner` setting to hPos/vPos.
  if (saved.corner && saved.hPos === undefined && saved.vPos === undefined) {
    saved.hPos = saved.corner.includes("left") ? "left" : "right";
    saved.vPos = saved.corner.includes("bottom") ? "bottom" : "top";
  }
  // Circle alignment defaults to follow the horizontal placement.
  if (saved.align === undefined && saved.hPos !== undefined) saved.align = saved.hPos;
  // Pre-sortDir settings sorted in each mode's natural direction; keep that
  // rather than letting the generic "desc" default flip e.g. A–Z into Z–A.
  if (saved.sortDir === undefined) saved.sortDir = SORT_DEFAULT_DIR[saved.sortMode || "status"];
  // Migrate the legacy lanBroadcast/lanListen booleans to the single lanMode.
  if (saved.lanMode === undefined && (saved.lanBroadcast !== undefined || saved.lanListen !== undefined)) {
    const send = !!saved.lanBroadcast;
    const receive = saved.lanListen !== false;
    saved.lanMode = send && receive ? "all" : send ? "send" : receive ? "receive" : "off";
  }
  delete saved.lanBroadcast;
  delete saved.lanListen;
  settings = { ...DEFAULTS, ...saved };
  // Env overrides (first run convenience).
  if (process.env.CLAUDE_HUD_OPACITY) settings.opacity = Number(process.env.CLAUDE_HUD_OPACITY);
  if (process.env.CLAUDE_HUD_CORNER) {
    settings.hPos = process.env.CLAUDE_HUD_CORNER.includes("left") ? "left" : "right";
    settings.vPos = process.env.CLAUDE_HUD_CORNER.includes("bottom") ? "bottom" : "top";
  }
  clampSettings();
}
function clampSettings() {
  settings.opacity = Math.min(1, Math.max(0.1, Number(settings.opacity) || 0.6));
  if (!SORT_MODES.includes(settings.sortMode)) settings.sortMode = "status";
  if (!SORT_DIRS.includes(settings.sortDir)) settings.sortDir = SORT_DEFAULT_DIR[settings.sortMode];
  settings.favManual = !!settings.favManual;
  if (!["off", "any", "waiting", "done"].includes(settings.soundMode)) settings.soundMode = "off";
  if (!["all", "favorites"].includes(settings.soundScope)) settings.soundScope = "all";
  const vol = Number(settings.soundVolume);
  settings.soundVolume = Number.isFinite(vol) ? Math.min(200, Math.max(0, vol)) : 100;
  if (!Array.isArray(settings.favorites)) settings.favorites = [];
  if (!Array.isArray(settings.hidden)) settings.hidden = [];
  if (!H_POS.includes(settings.hPos)) settings.hPos = "right";
  if (!V_POS.includes(settings.vPos)) settings.vPos = "top";
  if (!H_POS.includes(settings.align)) settings.align = settings.hPos;
  delete settings.corner; // legacy, superseded by hPos/vPos
  settings.hoverOpaque = settings.hoverOpaque !== false;
  settings.hoverZoom = Math.min(400, Math.max(100, Number(settings.hoverZoom) || 200));
  settings.baseScale = Math.min(200, Math.max(20, Number(settings.baseScale) || 100));
  if (!LAN_MODES.includes(settings.lanMode)) settings.lanMode = "receive";
  settings.lanKey = String(settings.lanKey || "");
}
function saveSettings() {
  try {
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2));
  } catch {
    /* best effort */
  }
}

// Apply a partial settings change from anywhere (tray or settings window).
function updateSettings(partial) {
  settings = { ...settings, ...partial };
  clampSettings();
  saveSettings();
  applyToOverlay();
  if (net) net.applySettings(settings);
  broadcastSettings();
  buildTray();
}

// ---- Windows --------------------------------------------------------------

let win = null; // the overlay
let settingsWin = null; // the dashboard: Settings + Report tabs
let highlightWin = null; // transient glow drawn over a just-focused terminal
let tray = null;
let clickThrough = true;
let sessionCache = []; // [{key,name,host}] pushed from the overlay renderer

const iconPath = path.join(__dirname, "icon.png");
function appIcon() {
  const img = nativeImage.createFromPath(iconPath);
  return img.isEmpty() ? undefined : img;
}

// Full bounds for the overlay window on a given display. WIN_W/WIN_H are only
// a *maximum*: the window is clamped to the work area, because a laptop display
// (a MacBook especially) is often shorter than WIN_H, and an oversized window
// would hang off the bottom of the screen and clip the panel there instead.
function boundsFor(display) {
  const wa = display.workArea;
  const margin = WIN_MARGIN;
  const width = Math.min(WIN_W, Math.max(160, wa.width - margin * 2));
  const height = Math.min(WIN_H, Math.max(160, wa.height - margin * 2));
  let x;
  if (settings.hPos === "left") x = wa.x + margin;
  else if (settings.hPos === "center") x = wa.x + Math.round((wa.width - width) / 2);
  else x = wa.x + wa.width - width - margin; // right
  let y;
  if (settings.vPos === "top") y = wa.y + margin;
  else if (settings.vPos === "middle") y = wa.y + Math.round((wa.height - height) / 2);
  else y = wa.y + wa.height - height - margin; // bottom
  return { x, y, width, height };
}

function createOverlay() {
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = boundsFor(display);

  win = new BrowserWindow({
    x,
    y,
    width,
    height,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    // Windows/Linux: not focusable, so it stays out of the taskbar and Alt-Tab.
    // On macOS a non-focusable transparent panel can fail to appear at all, so
    // leave it focusable there — showInactive() + dock.hide() already keep it
    // from stealing focus or showing in the app switcher.
    focusable: process.platform !== "darwin",
    show: false,
    icon: appIcon(),
    type: process.platform === "darwin" ? "panel" : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: "no-user-gesture-required", // allow the alert chime
    },
  });

  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // The window stays fully opaque; the configured opacity is applied per-item
  // in CSS so a hovered chip can rise to 100%.
  win.setOpacity(1);
  win.setIgnoreMouseEvents(clickThrough, { forward: true });

  startKeepOnTop();

  if (process.env.CLAUDE_HUD_DEBUG) {
    win.webContents.on("console-message", (_e, _l, msg) => console.log("[overlay]", msg));
    win.webContents.on("render-process-gone", (_e, d) => console.log("[overlay gone]", d.reason));
  }

  win.loadFile(path.join(__dirname, "overlay.html"), {
    query: { hub: HUB },
  });
  win.once("ready-to-show", () => win.showInactive()); // never steal focus

  // (Re)send the current local + LAN sessions to the renderer on each load.
  win.webContents.on("did-finish-load", () => {
    if (!net) return;
    for (const session of net.snapshot()) win.webContents.send("hud:data", { type: "update", session });
  });

  const reposition = () => win && win.setBounds(boundsFor(screen.getPrimaryDisplay()));
  screen.on("display-metrics-changed", reposition);
  screen.on("display-added", reposition);
  screen.on("display-removed", reposition);

  startCursorTracking();
  startKeepOnTop();
}

// Some apps (e.g. 1Password) also mark their windows always-on-top; whichever
// was raised last wins, so they can land above the HUD. Periodically re-assert
// the top spot so the overlay reclaims it within a second or two. moveTop only
// changes z-order — it never activates the window or steals focus.
let keepOnTopTimer = null;
function startKeepOnTop() {
  if (keepOnTopTimer) clearInterval(keepOnTopTimer);
  keepOnTopTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    try {
      win.setAlwaysOnTop(true, "screen-saver");
      win.moveTop();
    } catch {}
  }, 1500);
  if (keepOnTopTimer.unref) keepOnTopTimer.unref();
}

// The overlay is permanently click-through, so it can't rely on DOM mouse
// events for hover. Instead the main process polls the global cursor position
// and tells the renderer where the cursor is *relative to the window* (or null
// when outside). The renderer hit-tests that point against the chips. This
// never captures clicks — pass-through is fully preserved.
let cursorTimer = null;
function startCursorTracking() {
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    let p, b;
    try {
      p = screen.getCursorScreenPoint();
      b = win.getBounds();
    } catch {
      return;
    }
    const inside =
      p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
    win.webContents.send("hud:cursor", inside ? { x: p.x - b.x, y: p.y - b.y } : null);
  }, 40);
  if (cursorTimer.unref) cursorTimer.unref();
}

function applyToOverlay() {
  if (!win) return;
  // Opacity is applied in the renderer (per-item); just keep the geometry.
  win.setBounds(boundsFor(screen.getPrimaryDisplay()));
}

function broadcastSettings() {
  for (const w of [win, settingsWin]) {
    if (w && !w.isDestroyed()) w.webContents.send("hud:settings", settings);
  }
}

// The dashboard window, opened on the given tab: "settings" or "report".
function openSettings(tab = "settings") {
  if (tab !== "report") tab = "settings";
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.webContents.send("hud:tab", tab);
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 600,
    height: 680,
    title: "Multi-Claude HUD",
    icon: appIcon(),
    resizable: true,
    minimizable: true,
    fullscreenable: false,
    backgroundColor: "#0e1116",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWin.setMenuBarVisibility(false);
  settingsWin.loadFile(path.join(__dirname, "settings.html"));
  settingsWin.once("ready-to-show", () => {
    settingsWin.webContents.send("hud:sessions", sessionCache);
    settingsWin.webContents.send("hud:settings", settings);
    settingsWin.webContents.send("hud:tab", tab);
  });
  settingsWin.on("closed", () => (settingsWin = null));
}

// ---- Tray -----------------------------------------------------------------

function trayImage() {
  const img = nativeImage.createFromPath(iconPath);
  if (img.isEmpty()) return img;
  return img.resize({ width: 18, height: 18, quality: "best" });
}

function toggleFavorite(key) {
  const favs = new Set(settings.favorites);
  favs.has(key) ? favs.delete(key) : favs.add(key);
  updateSettings({ favorites: [...favs] });
}

function buildTray() {
  if (!tray) {
    try {
      const img = trayImage();
      tray = new Tray(img);
      // If the icon didn't load at runtime, fall back to a text label (macOS)
      // so the menu-bar item is still visible and clickable.
      if (img.isEmpty() && process.platform === "darwin") tray.setTitle("HUD");
    } catch {
      return;
    }
    tray.setToolTip("Multi-Claude HUD");
    tray.on("click", openSettings); // left-click opens settings
  }

  const favSet = new Set(settings.favorites);
  const favItems = sessionCache.length
    ? sessionCache.map((s) => ({
        label: s.name + (s.host ? `  ·  ${s.host}` : ""),
        type: "checkbox",
        checked: favSet.has(s.key),
        click: () => toggleFavorite(s.key),
      }))
    : [{ label: "No terminals reporting", enabled: false }];

  const opacityItems = [10, 25, 40, 60, 80, 100].map((pct) => ({
    label: `${pct}%`,
    type: "radio",
    checked: Math.round(settings.opacity * 100) === pct,
    click: () => updateSettings({ opacity: pct / 100 }),
  }));

  // Picking a mode also resets the direction to that mode's natural one.
  const sortItems = SORT_MODES.map((m) => ({
    label: SORT_LABELS[m],
    type: "radio",
    checked: settings.sortMode === m,
    click: () => updateSettings({ sortMode: m, sortDir: SORT_DEFAULT_DIR[m] }),
  }));

  const dirItems = SORT_DIRS.map((d) => ({
    label: SORT_DIR_LABELS[settings.sortMode][d],
    type: "radio",
    checked: settings.sortDir === d,
    click: () => updateSettings({ sortDir: d }),
  }));

  const menu = Menu.buildFromTemplate([
    // Arrow functions: a menu click passes (menuItem, window, event), which
    // must not land in openSettings' `tab` parameter.
    { label: "Settings…", click: () => openSettings("settings") },
    { label: "Report…", click: () => openSettings("report") },
    { type: "separator" },
    { label: "Favorites (pin to top)", submenu: favItems },
    { label: "Sort by", submenu: sortItems },
    { label: "Sort order", submenu: dirItems },
    {
      label: "Favorites in manual (drag) order",
      type: "checkbox",
      checked: settings.favManual,
      click: (item) => updateSettings({ favManual: item.checked }),
    },
    { label: "Opacity", submenu: opacityItems },
    { type: "separator" },
    {
      label: "Opaque on mouse-over",
      type: "checkbox",
      checked: settings.hoverOpaque,
      click: (item) => updateSettings({ hoverOpaque: item.checked }),
    },
    { label: "Reload overlay", click: () => win && win.reload() },
    {
      // Full process relaunch (main + net engine + tray), unlike "Reload
      // overlay" which only refreshes the renderer window.
      label: "Restart",
      click: () => {
        app.relaunch();
        app.quit();
      },
    },
    { type: "separator" },
    ...(DONATE_URL ? [{ label: "Buy me a coffee", click: openDonate }] : []),
    { label: "Quit", click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

// ---- Terminal activation --------------------------------------------------
// Bring the terminal hosting a local claude pid to the foreground: switch to
// its desktop/Space and give it keyboard focus. On success the renderer also
// flashes a highlight over the window; on failure it shakes the chip instead.
//
// Windows: a session's console window (from AttachConsole + GetConsoleWindow)
// has an OWNER window — the GUI terminal window hosting it (a Windows Terminal
// window, VS Code, ...); a classic conhost console has no owner and is itself
// the window. We foreground that owner (or the console itself), then — if it's a
// tabbed terminal — select the tab whose name matches the session's console
// title, which Windows Terminal mirrors as the tab name, via UI Automation.
// Processes with no console at all (the desktop app, sub-agents) return false.
//
// macOS: the claude process runs on a controlling tty; each Terminal.app tab
// exposes its tty, so we match the exact tab (no ambiguity), select it, raise
// its window and activate Terminal — macOS animates the Space switch itself.
// Only Terminal.app is supported; iTerm/other hosts (no matching tty) shake.
// Returns a Promise<boolean>: true only when a window was focused.
function activateTerminal(pid) {
  return new Promise((resolve) => {
    // The sandboxed Mac App Store build can't script Terminal (that would need
    // temporary-exception entitlements), so click-to-focus is off there and
    // the chip shakes like any other unfocusable session.
    if (SANDBOXED) return resolve(false);
    const n = Number(pid);
    if (!Number.isInteger(n) || n <= 0) return resolve(false);
    if (process.platform === "darwin") return activateMac(n, resolve);
    if (process.platform !== "win32") return resolve(false);
    // Windows: run entirely in PowerShell via -EncodedCommand so there are no
    // quoting pitfalls and nothing extra needs to ship in the packaged app.
    const script = `
$ErrorActionPreference = 'SilentlyContinue'
$wantPid = ${n}
Add-Type -Namespace Hud -Name Win -MemberDefinition @"
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError=true)] public static extern bool AttachConsole(uint pid);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern bool FreeConsole();
[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();
[System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet=System.Runtime.InteropServices.CharSet.Auto)] public static extern uint GetConsoleTitle(System.Text.StringBuilder s, uint n);
[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetWindow(System.IntPtr h, uint cmd);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindow(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int cmd);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool BringWindowToTop(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint pid);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
"@
# Resolve the window representing a session (its console window's OWNER — the
# hosting GUI terminal window — when it has one, else the console window itself
# for a classic conhost) together with the console TITLE. Windows Terminal
# mirrors that title as the tab name, so it lets us pick the exact tab. Null
# when the process has no console (desktop app / sub-agent).
function Resolve-Info([uint32]$procId) {
  [void][Hud.Win]::FreeConsole()
  if (-not [Hud.Win]::AttachConsole($procId)) { return $null }
  $h = [Hud.Win]::GetConsoleWindow()
  $sb = New-Object System.Text.StringBuilder 1024
  [void][Hud.Win]::GetConsoleTitle($sb, 1024)
  [void][Hud.Win]::FreeConsole()
  if ($h -eq [System.IntPtr]::Zero) { return $null }
  $owner = [Hud.Win]::GetWindow($h, 4) # GW_OWNER
  $w = if ($owner -ne [System.IntPtr]::Zero) { $owner } else { $h }
  [pscustomobject]@{ Win = $w; Title = $sb.ToString() }
}
$info = Resolve-Info $wantPid
if ($null -eq $info -or -not [Hud.Win]::IsWindow($info.Win)) { Write-Output 'FAIL'; exit }
$goal = $info.Win
$title = ($info.Title).Trim()
# Foreground the window FIRST — this raises it, switches to its virtual desktop,
# and (for Windows Terminal) renders it so its tab strip populates the UI
# Automation tree. Works around the foreground lock (ALT tap + thread-input).
if ([Hud.Win]::IsIconic($goal)) { [void][Hud.Win]::ShowWindow($goal, 9) } # SW_RESTORE
$fg = [Hud.Win]::GetForegroundWindow()
$pidOut = [uint32]0
$t1 = [Hud.Win]::GetWindowThreadProcessId($fg, [ref]$pidOut)
$t2 = [Hud.Win]::GetCurrentThreadId()
[void][Hud.Win]::keybd_event(0x12,0,0,[System.UIntPtr]::Zero)
[void][Hud.Win]::keybd_event(0x12,0,2,[System.UIntPtr]::Zero)
[void][Hud.Win]::AttachThreadInput($t2,$t1,$true)
[void][Hud.Win]::BringWindowToTop($goal)
[void][Hud.Win]::SetForegroundWindow($goal)
[void][Hud.Win]::AttachThreadInput($t2,$t1,$false)
# Now that it's rendered, if it's a tabbed terminal switch to the tab whose name
# matches this session's console title (Windows Terminal mirrors the title as
# the tab name). Retry briefly while the window finishes rendering after the
# desktop switch; a single-tab or classic console simply has no tabs to match.
try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)
  for ($i = 0; $i -lt 4; $i++) {
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($goal)
    if ($root) {
      $tabs = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
      if ($tabs.Count -gt 0) {
        $hit = $null
        foreach ($t in $tabs) { if (($t.Current.Name).Trim() -eq $title) { $hit = $t; break } }
        if ($hit) {
          try { $hit.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select() } catch {}
        }
        break # tabs are present (matched or not); stop retrying
      }
    }
    Start-Sleep -Milliseconds 150
  }
} catch {}
# Report the window's screen rectangle so the overlay can flash a highlight over
# it. GetWindowRect returns physical pixels; the main process converts to DIP.
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public struct HudRect { public int Left; public int Top; public int Right; public int Bottom; }
public static class HudGeo { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out HudRect r); }
"@
$rc = New-Object HudRect
[void][HudGeo]::GetWindowRect($goal, [ref]$rc)
Write-Output ('OK ' + $rc.Left + ' ' + $rc.Top + ' ' + $rc.Right + ' ' + $rc.Bottom)
`;
    const b64 = Buffer.from(script, "utf16le").toString("base64");
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", b64],
      { timeout: 5000, windowsHide: true },
      (err, stdout) => {
        const out = String(stdout);
        const m = out.match(/\bOK\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)/);
        const ok = !err && (!!m || /\bOK\b/.test(out));
        console.log(`[hud] activate pid ${n} -> ${ok ? "OK" : "FAIL (no console window — desktop app, sub-agent, or remote)"}`);
        if (ok && m) {
          const left = +m[1], top = +m[2], right = +m[3], bottom = +m[4];
          highlightWindow({ x: left, y: top, width: right - left, height: bottom - top });
        }
        resolve(ok);
      }
    );
  });
}

// macOS activation: map the claude pid to its controlling tty, then ask
// Terminal.app to select the tab on that tty, raise its window and come to the
// front. AppleScript returns the window's screen bounds (points) for the
// highlight. Automation permission (System Events + Terminal) is prompted once
// by macOS on first use; if denied, this resolves false and the chip shakes.
function activateMac(n, resolve) {
  execFile("ps", ["-o", "tty=", "-p", String(n)], { timeout: 4000 }, (err, stdout) => {
    const tty = String(stdout || "").trim();
    if (err || !tty || tty === "??" || !/^[a-z0-9/]+$/i.test(tty)) {
      console.log(`[hud] activate pid ${n} -> FAIL (no tty)`);
      return resolve(false);
    }
    const dev = tty.startsWith("/dev/") ? tty : "/dev/" + tty;
    activateMacByTty(dev, resolve, `pid ${n}`);
  });
}

// Focus the Terminal.app tab whose controlling tty is `dev` (a "/dev/ttysNNN"
// path). Used both by the pid path above and directly by the sandboxed event
// build (which gets the tty from the hook, not from scanning). Degrades
// gracefully: if Automation permission is denied or no tab matches, resolves
// false and the renderer shakes the chip.
function activateMacByTty(dev, resolve, label) {
  label = label || dev;
  if (!/^\/dev\/[a-z0-9/]+$/i.test(dev)) {
    console.log(`[hud] activate ${label} -> FAIL (bad tty)`);
    return resolve(false);
  }
  const osa = [
      "on run argv",
      "  set target to item 1 of argv",
      '  tell application "System Events"',
      '    if not (exists process "Terminal") then return "FAIL"', // don't launch Terminal
      "  end tell",
      '  tell application "Terminal"',
      "    repeat with w in windows",
      "      repeat with t in tabs of w",
      '        set thisTty to ""',
      "        try",
      "          set thisTty to tty of t",
      "        end try",
      "        if thisTty is target then",
      "          set selected of t to true",
      "          set frontmost of w to true",
      "          activate",
      "          set b to bounds of w",
      '          return "OK " & (item 1 of b) & " " & (item 2 of b) & " " & (item 3 of b) & " " & (item 4 of b)',
      "        end if",
      "      end repeat",
      "    end repeat",
      "  end tell",
      '  return "FAIL"',
      "end run",
    ].join("\n");
    execFile("osascript", ["-e", osa, dev], { timeout: 6000 }, (e2, out2) => {
      const o = String(out2 || "").trim();
      const m = o.match(/\bOK\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)/);
      const ok = !e2 && !!m;
      console.log(`[hud] activate ${label} -> ${ok ? "OK" : "FAIL (" + (e2 ? e2.message.trim() : o || "no matching Terminal tab") + ")"}`);
      if (ok && m) {
        const left = +m[1], top = +m[2], right = +m[3], bottom = +m[4];
        highlightWindow({ x: left, y: top, width: right - left, height: bottom - top });
      }
      resolve(ok);
    });
}

// Flash a brief glowing border over a window that was just focused, as a visual
// "here it is" cue. On Windows the rect is physical screen pixels (from
// GetWindowRect) and is converted to Electron's DIP coordinates; on macOS it is
// already in points. The window is frameless, transparent, click-through and
// shown inactive, so it never steals the focus we just handed to the terminal,
// and it rides along to the terminal's desktop/Space (visibleOnAllWorkspaces).
// It fades out and closes itself after ~1.5s.
function highlightWindow(rectPx) {
  if (process.platform !== "win32" && process.platform !== "darwin") return;
  try {
    if (highlightWin && !highlightWin.isDestroyed()) highlightWin.close();
  } catch {}
  highlightWin = null;
  if (!rectPx || rectPx.width <= 0 || rectPx.height <= 0) return;

  // Windows GetWindowRect is in physical pixels; convert to DIP. macOS bounds
  // are already in points (Electron's coordinate unit there), so use them as-is.
  let b = rectPx;
  if (process.platform === "win32") {
    try {
      b = screen.screenToDipRect(win, rectPx);
    } catch {
      /* fall back to raw values */
    }
  }

  const isMac = process.platform === "darwin";
  let hw;
  try {
    hw = new BrowserWindow({
      x: Math.round(b.x),
      y: Math.round(b.y),
      width: Math.round(b.width),
      height: Math.round(b.height),
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      movable: false,
      // On macOS a non-focusable transparent panel can fail to paint; keep it
      // focusable there and rely on showInactive() to avoid stealing focus.
      focusable: isMac,
      skipTaskbar: true,
      show: false,
      type: isMac ? "panel" : undefined,
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
  } catch {
    return;
  }
  hw.setIgnoreMouseEvents(true, { forward: true });
  hw.setAlwaysOnTop(true, "screen-saver");
  hw.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  const html = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:transparent;overflow:hidden}
.b{position:fixed;inset:1px;border:3px solid rgba(90,200,255,0.95);border-radius:8px;
box-shadow:0 0 16px 3px rgba(90,200,255,0.75),inset 0 0 16px 2px rgba(90,200,255,0.45);
animation:f 1.5s ease-out forwards}
@keyframes f{0%{opacity:0}10%{opacity:1}65%{opacity:1}100%{opacity:0}}
</style><div class="b"></div>`;
  hw.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  hw.once("ready-to-show", () => {
    try {
      hw.showInactive();
    } catch {}
  });

  highlightWin = hw;
  setTimeout(() => {
    try {
      if (!hw.isDestroyed()) hw.close();
    } catch {}
    if (highlightWin === hw) highlightWin = null;
  }, 1600);
}

// ---- Onboarding (sandboxed macOS build) -----------------------------------
//
// In the Mac App Store build the overlay can't scan processes or read ~/.claude
// (both forbidden by the sandbox), so it relies on Claude Code hooks reporting
// to a loopback port. Those hooks live in ~/.claude/settings.json — outside the
// sandbox container — so the user grants access to their ~/.claude folder once
// (a persisted security-scoped bookmark) and we install the hooks ourselves.
// On other platforms/builds this path is never triggered (USE_EVENTS is false).

const CLAUDE_DIR = path.join(os.homedir(), ".claude");

function onboardingNeeded() {
  return USE_EVENTS && !settings.hooksInstalled;
}

function onboardingState() {
  return {
    needed: onboardingNeeded(),
    platform: process.platform,
    sandboxed: SANDBOXED,
    hasAccess: !!settings.claudeBookmark || !SANDBOXED,
    hooksInstalled: !!settings.hooksInstalled,
    eventPort: EVENT_PORT,
  };
}

// Prompt for access to ~/.claude and persist a security-scoped bookmark so we
// can reopen it on later launches without re-prompting. Only meaningful in the
// sandboxed build; elsewhere we can write ~/.claude directly.
async function grantClaudeAccess() {
  try {
    const res = await dialog.showOpenDialog({
      title: "Grant access to your Claude configuration",
      message: "Select your .claude folder so Multi-Claude HUD can install its status hooks.",
      defaultPath: CLAUDE_DIR,
      properties: ["openDirectory", "createDirectory"],
      securityScopedBookmarks: true,
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) return { ok: false };
    const dir = res.filePaths[0];
    // In MAS builds Electron returns base64 security-scoped bookmarks here.
    const bookmark = (res.bookmarks && res.bookmarks[0]) || "";
    updateSettings({ claudeDir: dir, claudeBookmark: bookmark });
    return { ok: true, path: dir };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

// Read-modify-write ~/.claude/settings.json to add our hooks, using the granted
// access. The hooks point Claude Code's bundled reporter at our loopback event
// port (embedded in the command, since the read-only bundle can't hold a
// hud.config.json next to it).
async function installMacHooks() {
  const dir = settings.claudeDir || CLAUDE_DIR;
  const bookmark = settings.claudeBookmark || "";
  let stop = null;
  try {
    if (bookmark && typeof app.startAccessingSecurityScopedResource === "function") {
      stop = app.startAccessingSecurityScopedResource(bookmark);
    }
    const { installHooks } = await import(
      pathToFileURL(path.join(__dirname, "..", "lib", "hooks-config.mjs")).href
    );
    const settingsPath = path.join(dir, "settings.json");
    let current = {};
    try {
      current = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    } catch {
      current = {};
    }
    const reporter = path.join(__dirname, "..", "hook-report.js");
    const hub = `http://127.0.0.1:${EVENT_PORT}`;
    const next = installHooks(current, reporter, hub);
    try {
      if (fs.existsSync(settingsPath)) fs.copyFileSync(settingsPath, settingsPath + ".hud-backup");
    } catch {}
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(settingsPath, JSON.stringify(next, null, 2) + "\n");
    updateSettings({ hooksInstalled: true });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  } finally {
    try {
      if (typeof stop === "function") stop();
    } catch {}
  }
}

function openOnboarding() {
  if (onboardingWin && !onboardingWin.isDestroyed()) {
    onboardingWin.show();
    onboardingWin.focus();
    return;
  }
  onboardingWin = new BrowserWindow({
    width: 560,
    height: 580,
    resizable: false,
    title: "Multi-Claude HUD — Setup",
    webPreferences: { preload: path.join(__dirname, "preload.js") },
  });
  onboardingWin.setMenuBarVisibility(false);
  onboardingWin.loadFile(path.join(__dirname, "onboarding.html"));
  onboardingWin.on("closed", () => (onboardingWin = null));
}

// ---- IPC ------------------------------------------------------------------

ipcMain.handle("hud:get", () => settings);
ipcMain.handle("hud:canDonate", () => Boolean(DONATE_URL));
ipcMain.on("hud:donate", openDonate);
ipcMain.handle("hud:activate", (_e, pid) => activateTerminal(pid));
ipcMain.handle("hud:activateTty", (_e, tty) =>
  new Promise((resolve) => {
    if (process.platform !== "darwin" || SANDBOXED) return resolve(false);
    const t = String(tty || "").trim();
    if (!t) return resolve(false);
    const dev = t.startsWith("/dev/") ? t : "/dev/" + t;
    activateMacByTty(dev, resolve, dev);
  })
);
ipcMain.on("hud:update", (_e, partial) => updateSettings(partial || {}));

// --- Onboarding (sandboxed macOS build) -----------------------------------
ipcMain.handle("hud:onboardingState", () => onboardingState());
ipcMain.handle("hud:grantClaudeAccess", () => grantClaudeAccess());
ipcMain.handle("hud:installMacHooks", () => installMacHooks());
ipcMain.on("hud:finishOnboarding", () => {
  if (onboardingWin && !onboardingWin.isDestroyed()) onboardingWin.close();
});
ipcMain.on("hud:setClickThrough", (_e, on) => {
  clickThrough = on !== false;
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(clickThrough, { forward: true });
});
ipcMain.on("hud:sessions", (_e, list) => {
  sessionCache = Array.isArray(list) ? list : [];
  buildTray();
  if (settingsWin && !settingsWin.isDestroyed())
    settingsWin.webContents.send("hud:sessions", sessionCache);
});
ipcMain.on("hud:openSettings", (_e, tab) => openSettings(tab));

// Report tab: time per state per terminal over the last `rangeMs` (clamped to
// one minute .. the retention window). Terminals live right now accrue time up
// to this moment.
ipcMain.handle("hud:report", (_e, rangeMs) => {
  const ms = Math.min(Math.max(Number(rangeMs) || 3_600_000, 60_000), 370 * 86_400_000);
  if (!activity) return { from: Date.now() - ms, to: Date.now(), since: Date.now(), rows: [] };
  const live = new Set(((net && net.snapshot()) || []).map((s) => s.id));
  return activity.report(ms, live);
});

// ---- Lifecycle ------------------------------------------------------------

app.whenReady().then(async () => {
  loadSettings();
  if (process.platform === "darwin" && app.dock) {
    const i = appIcon();
    if (i) app.dock.setIcon(i);
    app.dock.hide();
  }
  createOverlay();
  buildTray();
  await initNet();
  // First-run setup for the sandboxed build (install Claude Code hooks).
  if (onboardingNeeded()) openOnboarding();
});

// Load the data engine and start it. Normally this is the scanning net engine
// (local process scan + WSL + opt-in LAN sharing). In the sandboxed macOS build
// we instead run the event-source engine, which receives Claude Code hook
// events over a loopback port — scanning is not permitted there.
async function initNet() {
  await initActivity();
  const onData = (msg) => {
    if (win && !win.isDestroyed()) win.webContents.send("hud:data", msg);
    recordActivity(msg);
  };
  try {
    if (USE_EVENTS) {
      const { createEventSource } = await import(
        pathToFileURL(path.join(__dirname, "event-source.mjs")).href
      );
      net = createEventSource({ onData, port: EVENT_PORT });
    } else {
      const { createNetEngine } = await import(pathToFileURL(path.join(__dirname, "net.mjs")).href);
      net = createNetEngine({ onData });
    }
    net.applySettings(settings);
    net.start();
  } catch (e) {
    console.error("data engine failed to start:", e?.message || e);
  }
}

// ---- Activity log (Report tab) --------------------------------------------
// Every terminal state change is appended to activity.jsonl in userData (kept a
// year). See lib/activity-log.mjs.

let activity = null;

async function initActivity() {
  try {
    const { createActivityLog } = await import(
      pathToFileURL(path.join(__dirname, "..", "lib", "activity-log.mjs")).href
    );
    const dir = app.getPath("userData");
    activity = createActivityLog({
      file: path.join(dir, "activity.jsonl"),
      heartbeatFile: path.join(dir, "activity-heartbeat.json"),
    });
    activity.load();
    activity.beat();
    setInterval(() => activity.beat(), 60_000).unref?.();
    app.on("before-quit", () => activity.beat());
    // Once the engine has had time to report every live terminal (local scan,
    // WSL, LAN peers), close out terminals that ended while we were off.
    setTimeout(() => {
      const live = new Set(((net && net.snapshot()) || []).map((s) => s.id));
      activity.sweep(live);
    }, 20_000).unref?.();
  } catch (e) {
    activity = null; // the overlay still works; the report just stays empty
    console.error("activity log unavailable:", e?.message || e);
  }
}

function recordActivity(msg) {
  if (!activity || !msg) return;
  try {
    if (msg.type === "update") activity.observe(msg.session);
    else if (msg.type === "remove") activity.end(msg.id);
  } catch {
    /* never let logging break the overlay */
  }
}

app.on("window-all-closed", () => {
  /* keep running in the tray */
});
app.on("activate", () => {
  if (!win) createOverlay();
});
