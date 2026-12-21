// Persistent per-terminal state log behind the settings window's Report tab.
//
// The overlay's data engine emits a record every time a terminal changes; we
// append one line to a JSONL file whenever a terminal enters a different HUD
// state (working / waiting / bg / idle) and when it goes away, then answer
// "how long was each terminal in each state over the last <range>" with the
// pure computeHistory. Kept a year (plus headroom) so the longest report range
// always has data behind it once it's been recording that long.

import fs from "node:fs";
import { computeHistory } from "./history.mjs";

export const DAY = 86_400_000;
export const KEEP_MS = 370 * DAY;

// The HUD state a record is in: the same four states the lights show.
export function stateOf(r) {
  if (r.status === "working") return "working";
  if (r.status === "waiting") return "waiting";
  return r.bg ? "bg" : "idle";
}
// "bg" is an idle Claude whose shell/monitor is still running: same underlying
// Claude status as "idle".
const baseOf = (s) => (s === "bg" ? "idle" : s);

/**
 * @param {{file: string, heartbeatFile: string, now?: () => number, keepMs?: number}} opts
 */
export function createActivityLog({ file, heartbeatFile, now = Date.now, keepMs = KEEP_MS }) {
  /** @type {Array<{t:number,id:string,host:string,name:string,s:string,ev:string,parked?:1}>} */
  let events = [];
  const last = new Map(); // id -> its newest event
  let prevHeartbeat = 0; // when the PREVIOUS run was last known alive
  let oldestT = Infinity; // earliest moment the log covers (events can be backdated)

  // Read the log, drop anything older than the retention window, and rewrite
  // it pruned. Also read the previous run's heartbeat (see sweep()).
  function load() {
    const cutoff = now() - keepMs;
    events = [];
    let raw = "";
    try {
      raw = fs.readFileSync(file, "utf8");
    } catch {
      /* first run: no log yet */
    }
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line);
        if (e && e.id && typeof e.t === "number" && e.t >= cutoff) events.push(e);
      } catch {
        /* skip a half-written line */
      }
    }
    events.sort((a, b) => a.t - b.t);
    try {
      fs.writeFileSync(file, events.map((e) => JSON.stringify(e)).join("\n") + (events.length ? "\n" : ""));
    } catch {
      /* read-only? keep going in memory */
    }
    last.clear();
    for (const e of events) last.set(e.id, e);
    oldestT = events.length ? events[0].t : Infinity;
    try {
      prevHeartbeat = Number(JSON.parse(fs.readFileSync(heartbeatFile, "utf8")).t) || 0;
    } catch {
      prevHeartbeat = 0;
    }
  }

  function append(e) {
    events.push(e);
    last.set(e.id, e);
    if (e.t < oldestT) oldestT = e.t;
    try {
      fs.appendFileSync(file, JSON.stringify(e) + "\n");
    } catch {
      /* disk full / read-only: the in-memory log still serves this run */
    }
  }

  // A terminal's record arrived (local scan, WSL, LAN peer or hook event).
  function observe(r) {
    if (!r || !r.id) return;
    const s = stateOf(r);
    const prev = last.get(r.id);
    if (prev && prev.ev !== "end" && prev.s === s) return; // nothing changed
    const nowT = now();
    // When did it enter this state? A change of Claude's status carries its own
    // timestamp (statusSince), which is more exact than when we noticed it and
    // also covers time the overlay wasn't running. A bg flip (a shell started or
    // stopped while Claude stayed idle) has no timestamp of its own: use now.
    let t = nowT;
    const statusChanged = !prev || prev.ev === "end" || baseOf(prev.s) !== baseOf(s);
    if (statusChanged && s !== "bg" && r.statusSince) t = Math.min(nowT, r.statusSince);
    if (prev) t = Math.max(t, prev.t); // never before what's already logged
    t = Math.max(t, nowT - keepMs);
    append({
      t,
      id: r.id,
      host: r.host || "",
      name: r.name || r.project || "",
      s,
      ev: "state",
      ...(r.parked ? { parked: 1 } : {}),
    });
  }

  // A terminal went away while we were watching.
  function end(id) {
    const prev = last.get(id);
    if (!prev || prev.ev === "end") return;
    append({ ...prev, t: Math.max(now(), prev.t), ev: "end" });
  }

  // After a restart: terminals the log still has open that are NOT running any
  // more ended while the overlay was off. Close them at the last moment the
  // previous run was known to be alive (its heartbeat), not "now", so their
  // last state isn't stretched across the downtime. Call once the data engine
  // has had time to report everything that's live.
  function sweep(liveIds) {
    for (const [id, prev] of last) {
      if (prev.ev === "end" || liveIds.has(id)) continue;
      const t = Math.min(now(), Math.max(prev.t, prevHeartbeat));
      append({ ...prev, t, ev: "end" });
    }
  }

  // Record that this run is alive right now (read back by the next run's sweep).
  function beat() {
    try {
      fs.writeFileSync(heartbeatFile, JSON.stringify({ t: now() }));
    } catch {
      /* best effort */
    }
  }

  // Time per state per terminal over the last `rangeMs`. `since` is the oldest
  // moment the log covers, so the UI can say when recording started.
  function report(rangeMs, activeIds = new Set()) {
    const to = now();
    const from = to - rangeMs;
    return {
      from,
      to,
      since: Number.isFinite(oldestT) ? oldestT : to,
      rows: computeHistory(events, from, to, activeIds),
    };
  }

  return { load, observe, end, sweep, beat, report, size: () => events.length };
}
