// Pure presentation helpers shared by the overlay renderer and the test suite.

// A stable identifier for a terminal across restarts (its session id isn't
// stable, but host + name is). Used for favorites.
export const keyOf = (s) => `${s.host || ""}::${s.name || s.project || ""}`;

export const labelOf = (s) => s.name || s.project || s.host || "claude";

//   working (with or without a subprocess) → green
//   waiting on you                          → yellow
//   idle, but a subprocess still running    → red/green split (+ timer)
//   idle (finished)                         → red
// The green half of the split = the shell/monitor is still working; the red
// half = Claude itself is done.
export function colorOf(s) {
  if (s.status === "working") return "green";
  if (s.status === "waiting") return "yellow";
  if (s.bg) return "split";
  return "red";
}

// Idle duration as a single coarse unit: 10s, 2m, 1h, 1d, 3w, 5mo, 1y.
// Never compound — always the largest unit that fits.
export function idleLabel(ms) {
  const s = Math.floor(ms / 1000);
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h";
  const d = Math.floor(h / 24);
  if (d < 7) return d + "d";
  if (d < 30) return Math.floor(d / 7) + "w";
  if (d < 365) return Math.floor(d / 30) + "mo";
  return Math.floor(d / 365) + "y";
}

// Every mode below is written in its *ascending* form; "desc" simply reverses
// it. Each mode has its own natural default direction (A–Z reads ascending,
// but "most recently finished first" reads descending), so the UI resets the
// direction to this when the mode changes.
export const SORT_DEFAULT_DIR = {
  status: "desc", // working first
  alpha: "asc", // A–Z
  lifetime: "asc", // oldest start first
  recent: "desc", // most recently finished first
};
export const defaultDirFor = (mode) => SORT_DEFAULT_DIR[mode] || "desc";

// Ascending comparators. `lastWorkingAt` is the moment a terminal stopped
// working (for one that's still working it's "now"), so ascending = finished
// longest ago first, and descending = finished most recently first.
function ascComparator(mode) {
  switch (mode) {
    case "alpha":
      return (a, b) => labelOf(a).toLowerCase().localeCompare(labelOf(b).toLowerCase());
    case "lifetime":
      return (a, b) => (a.startedAt || 0) - (b.startedAt || 0);
    case "recent":
      return (a, b) => (a.lastWorkingAt || 0) - (b.lastWorkingAt || 0);
    case "status":
    default:
      return (a, b) => {
        const aw = a.status === "working" ? 1 : 0;
        const bw = b.status === "working" ? 1 : 0;
        if (aw !== bw) return aw - bw;
        return (a.lastWorkingAt || 0) - (b.lastWorkingAt || 0);
      };
  }
}

// Comparator for a given sort mode + direction (favorites are grouped
// separately by the caller, and keep their manual drag order).
export function sortComparator(mode, dir = defaultDirFor(mode)) {
  const asc = ascComparator(mode);
  return dir === "asc" ? asc : (a, b) => -asc(a, b);
}

// How far to slide a panel vertically so that a cursor at `cursorY` reveals the
// matching part of a list too tall for its container. `top`/`bot` are the
// content's natural (unscaled) extent, `originY` the transform origin, both in
// container pixels; the result is in unscaled pixels, positive = downward.
//
// Cursor at the top of the container shows the content's top edge, cursor at the
// bottom shows its bottom edge, and everything between maps linearly. Returns 0
// whenever the scaled content already fits, so short lists never move.
export function panOffset({ top, bot, containerH, scale, originY, cursorY }) {
  const y0 = originY + (top - originY) * scale;
  const y1 = originY + (bot - originY) * scale;
  const overTop = Math.max(0, -y0); // hidden above the container
  const overBot = Math.max(0, y1 - containerH); // hidden below it
  if (!overTop && !overBot) return 0;
  const t = Math.min(1, Math.max(0, cursorY / containerH));
  return overTop - t * (overTop + overBot);
}

// Group and order every visible terminal: favorites first, then "watched"
// (a shell/monitor is still running), then the rest. Hidden terminals are
// dropped. Each group is sorted independently, so the groups never interleave.
//
// Favorites follow the same sort as everything else unless `favManual` is on,
// which switches them to the manual drag order held in `favorites`.
export function orderSessions(list, settings = {}) {
  const favKeys = settings.favorites || [];
  const hidden = settings.hidden || [];
  const cmp = sortComparator(settings.sortMode, settings.sortDir);
  const isFav = (s) => favKeys.includes(keyOf(s));

  const all = [...list].filter((s) => !hidden.includes(keyOf(s)));
  const favs = all.filter(isFav);
  const dragOrder = (a, b) => favKeys.indexOf(keyOf(a)) - favKeys.indexOf(keyOf(b));
  favs.sort(settings.favManual ? dragOrder : cmp);

  const watched = all.filter((s) => !isFav(s) && s.bg).sort(cmp);
  const rest = all.filter((s) => !isFav(s) && !s.bg).sort(cmp);
  return [...favs, ...watched, ...rest];
}

// A background fork (the job a session parked) rides directly below the session
// that parked it, as a half-size sub-chip, instead of taking its own place in
// the sort. Pairing: parent.parkedJobId === fork.jobId on the same host; a
// parent must itself be a regular session (not a fork). Takes the already
// ordered, visible list and returns it with each fork moved under its parent,
// plus a fork-id -> parent-id map. A fork whose parent isn't visible keeps its
// own place as a regular chip.
export function attachForks(list) {
  const parentOf = new Map();
  for (const f of list) {
    if (!f.parked || !f.jobId) continue;
    const p = list.find((x) => x !== f && !x.parked && x.host === f.host && x.parkedJobId === f.jobId);
    if (p) parentOf.set(f.id, p.id);
  }
  const forksOf = new Map(); // parent id -> its forks, in list order
  for (const f of list) {
    const pid = parentOf.get(f.id);
    if (!pid) continue;
    if (!forksOf.has(pid)) forksOf.set(pid, []);
    forksOf.get(pid).push(f);
  }
  const ordered = [];
  for (const s of list) {
    if (parentOf.has(s.id)) continue; // placed under its parent instead
    ordered.push(s, ...(forksOf.get(s.id) || []));
  }
  return { ordered, parentOf };
}
