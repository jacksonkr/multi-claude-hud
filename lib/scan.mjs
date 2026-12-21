// Pure part of the scanner: given the session-file objects read from
// ~/.claude/sessions and the set of currently-running claude PIDs, return the
// normalized list of live sessions to report to the hub.
//
// We keep a session iff its PID is a live claude process. We deliberately do
// NOT compare process start time to the file's startedAt: `claude --continue`
// (resume) keeps the original, older startedAt, which a start-time match would
// wrongly reject. PID reuse by non-claude programs is already excluded because
// `liveClaudePids` only ever contains genuine claude processes.

/**
 * @param {Array<object>} sessionFiles parsed ~/.claude/sessions/<pid>.json objects
 * @param {Set<number>|Map<number, any>} liveClaudePids PIDs of running claude processes
 */
export function filterLiveSessions(sessionFiles, liveClaudePids) {
  // liveClaudePids may be a Set (liveness only) or a Map pid -> child count.
  const kidsOf =
    typeof liveClaudePids.get === "function" ? (pid) => liveClaudePids.get(pid) || 0 : () => 0;
  const live = [];
  for (const s of sessionFiles) {
    if (!s || !s.sessionId || !s.pid) continue;
    if (!liveClaudePids.has(s.pid)) continue;
    live.push({
      sessionId: s.sessionId,
      pid: s.pid, // kept so the overlay can focus this terminal (local only)
      cwd: s.cwd || "",
      name: s.name && s.name !== "-" ? s.name : "",
      status: s.status || "idle",
      // A live child process ⇒ an attached shell/monitor is still working.
      bg: kidsOf(s.pid) > 0,
      // A parked/backgrounded claude job (its own `claude` process, kind "bg",
      // spawned from an interactive session). Distinct from `bg` above, which
      // is about a session's child processes. The overlay fades parked chips.
      parked: s.kind === "bg",
      // The link between a background fork and the interactive session that
      // parked it: a fork carries its own `jobId`; the parent carries that same
      // id in `parkedJobId`. parent.parkedJobId === fork.jobId pairs them, so
      // clicking a fork's chip can blink its parent.
      jobId: s.jobId || "",
      parkedJobId: s.parkedJobId || "",
      // This (interactive) session has PARKED its work to a background fork
      // (see `parked` above). It's back at an idle prompt even though Claude
      // may still report it `busy`, so the HUD must not show it as working.
      hasParkedJob: !!s.parkedJobId,
      startedAt: s.startedAt || 0,
      statusUpdatedAt: s.statusUpdatedAt || s.updatedAt || s.startedAt || 0,
    });
  }
  return live;
}
