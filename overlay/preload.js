// Preload bridge shared by the overlay and the settings window.
// Exposes a tiny, safe `window.hud` API over IPC (context-isolated).

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hud", {
  // Read current settings once (returns a Promise).
  getSettings: () => ipcRenderer.invoke("hud:get"),
  // Subscribe to live settings pushes from the main process.
  onSettings: (cb) => ipcRenderer.on("hud:settings", (_e, s) => cb(s)),
  // Subscribe to the live terminal list (settings window uses this).
  onSessions: (cb) => ipcRenderer.on("hud:sessions", (_e, list) => cb(list)),
  // Window-relative cursor position (or null when outside), polled by main —
  // used for hover detection on the click-through overlay.
  onCursor: (cb) => ipcRenderer.on("hud:cursor", (_e, pt) => cb(pt)),
  // Toggle whether the overlay window passes mouse events through.
  setClickThrough: (on) => ipcRenderer.send("hud:setClickThrough", on),
  // Session updates from the main process (local scan + LAN peers): same
  // {type:'update'|'remove'|'snapshot'} shapes the SSE stream uses.
  onData: (cb) => ipcRenderer.on("hud:data", (_e, msg) => cb(msg)),
  // Apply a partial settings change.
  update: (partial) => ipcRenderer.send("hud:update", partial),
  // The overlay pushes its current terminal list up to the main process so the
  // tray's Favorites submenu and the settings window can show them.
  sendSessions: (list) => ipcRenderer.send("hud:sessions", list),
  // Donation link: absent from the Mac App Store build (canDonate is false).
  canDonate: () => ipcRenderer.invoke("hud:canDonate"),
  donate: () => ipcRenderer.send("hud:donate"),
  openSettings: () => ipcRenderer.send("hud:openSettings"),
  // Dashboard: the main process asks the window to show a tab
  // ("settings" | "report") when it's opened from the tray.
  onTab: (cb) => ipcRenderer.on("hud:tab", (_e, tab) => cb(tab)),
  // Report tab: time per state per terminal over the last `rangeMs`.
  // Resolves { from, to, since, rows: [{ id, name, host, parked, active,
  // green, yellow, bg, red, alive }] } (durations in ms).
  report: (rangeMs) => ipcRenderer.invoke("hud:report", rangeMs),
  // Bring a local terminal to the foreground by its claude pid (switches
  // virtual desktop + gives keyboard focus). Resolves true on success, false
  // when there's no focusable window (the renderer then shakes the item).
  activate: (pid) => ipcRenderer.invoke("hud:activate", pid),
  // macOS: focus a Terminal.app tab by its controlling tty (used by the Mac App
  // Store event-mode build, where the renderer has a tty but no usable pid).
  activateTty: (tty) => ipcRenderer.invoke("hud:activateTty", tty),

  // --- First-run onboarding (sandboxed macOS build) -----------------------
  // Whether onboarding is needed and its current state.
  onboardingState: () => ipcRenderer.invoke("hud:onboardingState"),
  // Prompt for read/write access to the ~/.claude folder (security-scoped
  // bookmark). Resolves {ok, path} or {ok:false}.
  grantClaudeAccess: () => ipcRenderer.invoke("hud:grantClaudeAccess"),
  // Install the HUD's Claude Code hooks into ~/.claude/settings.json using the
  // granted access. Resolves {ok} or {ok:false, error}.
  installMacHooks: () => ipcRenderer.invoke("hud:installMacHooks"),
  // Dismiss the onboarding window.
  finishOnboarding: () => ipcRenderer.send("hud:finishOnboarding"),
});
