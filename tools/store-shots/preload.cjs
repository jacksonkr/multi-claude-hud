// Store screenshots only: a stand-in for overlay/preload.js fed with SAMPLE
// (fictional) terminals, so the real overlay/settings pages render as in use.
const { contextBridge, ipcRenderer } = require("electron");

// "--shots-mas" (Mac App Store shots): the sandboxed build shows only this
// Mac's terminals and has no LAN sharing, so use one host and report sandboxed.
const MAS = process.argv.includes("--shots-mas");
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const now = Date.now();

const settings = {
  opacity: 1, hoverOpaque: true, hoverZoom: 200, baseScale: 100, align: "right", vPos: "top",
  sortMode: "status", sortDir: "desc", favManual: false, soundMode: "waiting", soundScope: "all",
  soundVolume: 80, favorites: [(MAS ? "macbook" : "studio-mac") + "::api-server"], hidden: [], lanMode: MAS ? "off" : "all",
  lanKey: "", redMinutes: 10,
};

const S = (id, name, host0, status, since, extra = {}) => { const host = MAS ? "macbook" : host0; return {
  id, pid: 1000 + id.length, host, user: "dev", cwd: "/Users/dev/code/" + name, project: name, name,
  platform: host === "desktop" ? "win32" : "darwin", status, bg: false, parked: false, jobId: "",
  parkedJobId: "", activity: status, source: "local", startedAt: now - 5 * DAY, updatedAt: now,
  lastWorkingAt: status === "working" ? now : now - since, statusSince: now - since, ...extra,
}; };
const SESSIONS = [
  S("a", "api-server", "studio-mac", "working", 4 * MIN),
  S("b", "web-app", "studio-mac", "waiting", 38_000),
  S("c", "mobile", "desktop", "working", 1 * HOUR + 5 * MIN),
  S("d", "docs-site", "desktop", "idle", 12 * MIN, { bg: true }),
  S("e", "data-pipeline", "desktop", "idle", 25 * MIN, { parkedJobId: "j1" }),
  S("f", "data-pipeline", "desktop", "working", 25 * MIN, { parked: true, jobId: "j1" }),
  S("g", "infra", "studio-mac", "idle", 3 * DAY),
];

// Report rows: fractions of the range per state [working, waiting, bg, idle].
const ROWS = [
  { name: "api-server", host: "studio-mac", active: true, f: [0.41, 0.07, 0.03, 0.34] },
  { name: "web-app", host: "studio-mac", active: true, f: [0.22, 0.12, 0, 0.5] },
  { name: "mobile", host: "desktop", active: true, f: [0.36, 0.05, 0.06, 0.29] },
  { name: "docs-site", host: "desktop", active: true, f: [0.09, 0.02, 0.18, 0.47] },
  { name: "data-pipeline", host: "desktop", active: true, parked: true, f: [0.27, 0, 0.04, 0.12] },
  { name: "infra", host: "studio-mac", active: true, f: [0.05, 0.01, 0, 0.9] },
];

contextBridge.exposeInMainWorld("hud", {
  getSettings: () => Promise.resolve(settings),
  onSettings: () => {},
  onSessions: (cb) =>
    setTimeout(() => cb(SESSIONS.filter((s) => !s.parked).map((s) => ({ key: `${s.host}::${s.name}`, name: s.name, host: s.host }))), 50),
  onCursor: (cb) => ipcRenderer.on("shot:cursor", (_e, pt) => cb(pt)),
  setClickThrough: () => {},
  onData: (cb) => setTimeout(() => SESSIONS.forEach((s) => cb({ type: "update", session: s })), 50),
  update: () => {},
  sendSessions: () => {},
  openSettings: () => {},
  onTab: (cb) => ipcRenderer.on("hud:tab", (_e, t) => cb(t)),
  report: (ms) => {
    const to = Date.now();
    return Promise.resolve({
      from: to - ms, to, since: to - ms,
      rows: ROWS.map((r, i) => {
        const [g, y, b, d] = r.f.map((x) => Math.round(x * ms));
        return { id: "r" + i, name: r.name, host: MAS ? "macbook" : r.host, parked: !!r.parked, active: r.active, green: g, yellow: y, bg: b, red: d, alive: g + y + b + d };
      }),
    });
  },
  onboardingState: () => Promise.resolve({ needed: false, sandboxed: MAS, hasAccess: true, hooksInstalled: true }),
  activate: () => Promise.resolve(true),
  activateTty: () => Promise.resolve(true),
});
