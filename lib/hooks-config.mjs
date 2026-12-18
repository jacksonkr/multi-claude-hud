// Shared shape of the Claude Code hooks that report to the HUD. Used by both the
// CLI installer (install-hooks.js) and the macOS App Store overlay, which
// installs the same hooks itself (it can't shell out to the CLI from inside the
// sandbox). Keeping the shape here means both install byte-identical hooks.

export const TAG = "multi-claude-hud";

// Which Claude Code hook events we report, and the matcher (if any).
export const EVENTS = [
  { name: "SessionStart" },
  { name: "UserPromptSubmit" },
  { name: "PreToolUse", matcher: "*" },
  { name: "PostToolUse", matcher: "*" },
  { name: "Notification" },
  { name: "Stop" },
  { name: "SubagentStop" },
  { name: "SessionEnd" },
];

// The command Claude Code runs for a given event. We quote the reporter path for
// spaces and force the event name so matchers/edge-cases stay correct. An
// explicit hub URL is embedded only when given (the sandboxed app does this,
// since it can't write a hud.config.json next to the read-only bundled
// reporter); the CLI omits it and relies on hud.config.json instead.
export function commandFor(reporterPath, eventName, hub) {
  const hubArg = hub ? ` --hub ${hub}` : "";
  return `node "${reporterPath}" --event ${eventName}${hubArg}`;
}

// Strip any hooks we previously installed (identified by the reporter path), so
// install is idempotent and uninstall is clean. Foreign hooks are preserved.
export function stripOurHooks(hooks) {
  const clean = {};
  for (const [event, groups] of Object.entries(hooks || {})) {
    const keptGroups = [];
    for (const group of groups || []) {
      const keptHooks = (group.hooks || []).filter(
        (h) => !(h.command && h.command.includes("hook-report.js"))
      );
      if (keptHooks.length) keptGroups.push({ ...group, hooks: keptHooks });
    }
    if (keptGroups.length) clean[event] = keptGroups;
  }
  return clean;
}

// Return a new settings object with our hooks installed (replacing any we had
// installed before). Pure — the caller persists it.
export function installHooks(settings, reporterPath, hub) {
  const next = { ...(settings || {}), hooks: stripOurHooks((settings || {}).hooks) };
  for (const ev of EVENTS) {
    const group = { hooks: [{ type: "command", command: commandFor(reporterPath, ev.name, hub) }] };
    if (ev.matcher) group.matcher = ev.matcher;
    (next.hooks[ev.name] ||= []).push(group);
  }
  return next;
}

// Return a new settings object with our hooks removed (the `hooks` key is
// dropped entirely if nothing else is left under it).
export function removeHooks(settings) {
  const next = { ...(settings || {}), hooks: stripOurHooks((settings || {}).hooks) };
  if (next.hooks && Object.keys(next.hooks).length === 0) delete next.hooks;
  return next;
}
