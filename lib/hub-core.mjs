// The hub's in-memory state machine, extracted from server.js so it can run
// both inside the standalone hub server (dashboard product) AND in-process
// inside the sandboxed macOS overlay (Mac App Store build), where scanning
// processes is forbidden and the only data source is Claude Code hook events.
//
// It owns the session store and knows how to fold in two kinds of input:
//   • applyEvent(event) — a single Claude Code lifecycle hook (push model)
//   • applyScan(scan)   — a full per-machine snapshot from the scanner
// and it evicts long-silent sessions (covers terminals that crashed without
// sending SessionEnd). All output is via injected callbacks, so the caller
// decides how to broadcast (SSE, IPC, …) and whether to log history.

import { projectName, deriveStatus, deriveActivity, truncate } from "./derive.mjs";
import { statusOf } from "./record.mjs";

const DEFAULT_EVICT_MS = 30 * 60_000;

/**
 * @param {object} opts
 * @param {(record:object)=>void} [opts.onUpdate] called when a session changes
 * @param {(id:string)=>void} [opts.onRemove] called when a session is removed
 * @param {(entry:{kind:'state'|'end',id:string,host:string,name:string,status:string})=>void} [opts.onLog]
 *        called for scan-sourced status transitions (history logging)
 * @param {()=>number} [opts.now] clock (injectable for tests)
 * @param {number} [opts.evictMs] silence before a session is evicted
 */
export function createHub({
  onUpdate = () => {},
  onRemove = () => {},
  onLog = () => {},
  now = () => Date.now(),
  evictMs = DEFAULT_EVICT_MS,
} = {}) {
  /** @type {Map<string, object>} sessionId -> record */
  const sessions = new Map();
  /** @type {Map<string, string>} id -> last broadcast signature (de-dupes scans) */
  const signatures = new Map();
  let timer = null;

  // --- Hook events (push model) --------------------------------------------
  function applyEvent(event) {
    const id = event.session_id || `${event.host || "unknown"}:${event.cwd || "?"}`;
    const ts = now();

    if (event.hook_event_name === "SessionEnd") {
      sessions.delete(id);
      signatures.delete(id);
      onRemove(id);
      return;
    }

    const prev = sessions.get(id) || {};
    const status = deriveStatus(event);
    const record = {
      id,
      host: event.host || prev.host || "unknown",
      user: event.user || prev.user || "",
      cwd: event.cwd || prev.cwd || "",
      project: projectName(event.cwd || prev.cwd),
      model: event.model || prev.model || "",
      version: event.version || prev.version || "",
      // Carried through so a local overlay can offer click-to-focus. The hub
      // reporter adds these on Unix; they're absent (null/"") otherwise.
      pid: event.pid || prev.pid || null,
      tty: event.tty || prev.tty || "",
      platform: event.platform || prev.platform || "",
      status,
      activity: deriveActivity(event),
      event: event.hook_event_name,
      startedAt: prev.startedAt || ts,
      updatedAt: ts,
      // Last moment this session was actively working — drives the green →
      // yellow → red light. Stays put while the session sits idle.
      lastWorkingAt: status === "working" ? ts : prev.lastWorkingAt || prev.startedAt || ts,
    };

    // Keep the most informative prompt around even as status flips.
    if (event.hook_event_name === "UserPromptSubmit" && event.prompt) {
      record.lastPrompt = truncate(event.prompt, 200);
    } else {
      record.lastPrompt = prev.lastPrompt || "";
    }

    sessions.set(id, record);
    onUpdate(record);
  }

  // --- Scanner snapshots (poll model) --------------------------------------
  function applyScan(scan) {
    const host = scan.host || "unknown";
    const ts = now();
    const incoming = new Set();

    for (const s of scan.sessions || []) {
      if (!s.sessionId) continue;
      const id = s.sessionId;
      incoming.add(id);
      const prev = sessions.get(id) || {};
      const status = statusOf(s.status); // working | waiting | idle
      const bg = !!s.bg;
      const cwd = s.cwd || prev.cwd || "";
      const record = {
        id,
        host,
        user: scan.user || prev.user || "",
        cwd,
        project: projectName(cwd),
        name: s.name || prev.name || "",
        platform: scan.platform || prev.platform || "",
        status,
        bg,
        activity:
          status === "working" ? (bg ? "working + background task" : "working")
          : status === "waiting" ? "waiting for you"
          : bg ? "background task running"
          : "idle",
        source: "scan",
        startedAt: s.startedAt || prev.startedAt || ts,
        updatedAt: ts,
        lastWorkingAt: status === "working" ? ts : s.statusUpdatedAt || prev.lastWorkingAt || ts,
      };

      onLog({ kind: "state", id, host, name: record.name || record.project, status });

      const sig = `${record.status}|${record.bg}|${record.lastWorkingAt}|${record.name}|${record.project}`;
      sessions.set(id, record);
      if (sig !== signatures.get(id)) {
        signatures.set(id, sig);
        onUpdate(record);
      }
    }

    // Remove scan-sourced sessions from this host that vanished (terminal closed).
    for (const [id, rec] of sessions) {
      if (rec.source === "scan" && rec.host === host && !incoming.has(id)) {
        onLog({ kind: "end", id, host: rec.host, name: rec.name || rec.project, status: "idle" });
        sessions.delete(id);
        signatures.delete(id);
        onRemove(id);
      }
    }
  }

  function evictOnce() {
    const cutoff = now() - evictMs;
    for (const [id, s] of sessions) {
      if (s.updatedAt < cutoff) {
        sessions.delete(id);
        signatures.delete(id);
        onRemove(id);
      }
    }
  }

  return {
    applyEvent,
    applyScan,
    evictOnce,
    snapshot: () => [...sessions.values()],
    activeIds: () => new Set(sessions.keys()),
    get: (id) => sessions.get(id),
    has: (id) => sessions.has(id),
    size: () => sessions.size,
    startEviction(intervalMs = 60_000) {
      timer = setInterval(evictOnce, intervalMs);
      timer.unref?.();
      return timer;
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
