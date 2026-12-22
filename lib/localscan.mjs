// Local discovery of this machine's live Claude terminals: enumerate running
// `claude` processes and read Claude Code's per-session files. Shared by the
// standalone scanner and the overlay's main process.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { filterLiveSessions } from "./scan.mjs";

export const DEFAULT_SESSIONS_DIR = path.join(os.homedir(), ".claude", "sessions");

// Map of live claude pid -> number of child processes it has. The child count
// lets us tell a finished session (0 children) from one still running an
// attached background shell (>0). Only genuine claude processes are included,
// which is what filterLiveSessions relies on for liveness.
export function getLiveClaudeProcs(timeoutMs = 2800) {
  return process.platform === "win32" ? winProcs(timeoutMs) : unixProcs(timeoutMs);
}

// A child must be at least this old to count as a real background task/monitor
// (rather than a quick foreground command Claude is briefly running).
const CHILD_MIN_AGE_S = 15;

// Children that are Claude's own always-present infrastructure, never a user's
// background task: MCP servers, and Claude's embedded ripgrep search server (a
// long-lived child launched as `rg --ant-search-server`). Counting the search
// server made every session that has one read as "background task running",
// so idle terminals showed the red/green split instead of plain red.
// Exported for tests; its source is also embedded in the PowerShell query.
export const INFRA_CHILD = /mcp|--ant-search-server/i;

function winProcs(timeoutMs) {
  // Count child processes that look like a navigable background task: exclude
  // Claude's own infrastructure (INFRA_CHILD) and children younger than the
  // threshold (transient foreground commands).
  const ps =
    "$now = Get-Date; " +
    "$all = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine,CreationDate; " +
    "$all | Where-Object { $_.Name -eq 'claude.exe' } | ForEach-Object { $c=$_.ProcessId; " +
    `[pscustomobject]@{ pid=$c; kids=@($all | Where-Object { $_.ParentProcessId -eq $c -and $_.CommandLine -notmatch '${INFRA_CHILD.source}' -and $_.CreationDate -and ($now - $_.CreationDate).TotalSeconds -gt ` +
    CHILD_MIN_AGE_S +
    " }).Count } } | ConvertTo-Json -Compress";
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", ps],
      { timeout: timeoutMs, windowsHide: true },
      (err, stdout) => {
        const map = new Map();
        if (err || !stdout) return resolve(map);
        try {
          let arr = JSON.parse(stdout);
          if (!Array.isArray(arr)) arr = [arr];
          for (const p of arr) map.set(Number(p.pid), Number(p.kids) || 0);
        } catch {
          /* leave empty */
        }
        resolve(map);
      }
    );
  });
}

function unixProcs(timeoutMs) {
  return new Promise((resolve) => {
    execFile(
      "ps",
      ["-axo", "pid=,ppid=,lstart=,comm=,command="],
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        const map = new Map();
        if (err || !stdout) return resolve(map);
        const nowMs = Date.now();
        const rows = [];
        const childCount = new Map();
        for (const line of stdout.split("\n")) {
          // pid ppid lstart(24 chars) comm command
          const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.{24})\s+(\S+)\s*(.*)$/);
          if (!m) continue;
          const pid = Number(m[1]);
          const ppid = Number(m[2]);
          const start = Date.parse(m[3].trim());
          rows.push({ pid, comm: m[4] });
          const ageS = Number.isFinite(start) ? (nowMs - start) / 1000 : 0;
          // Count only non-infrastructure children older than the threshold.
          if (!INFRA_CHILD.test(m[5]) && ageS > CHILD_MIN_AGE_S) {
            childCount.set(ppid, (childCount.get(ppid) || 0) + 1);
          }
        }
        for (const r of rows) {
          if (path.basename(r.comm) === "claude") map.set(r.pid, childCount.get(r.pid) || 0);
        }
        resolve(map);
      }
    );
  });
}

// Every Claude config dir's sessions folder on this machine. Claude Code keeps
// its state in ~/.claude unless CLAUDE_CONFIG_DIR points elsewhere, and people
// with several accounts (e.g. one per company) run launchers that set it to
// sibling dirs like ~/.claude-acme. Terminals started that way write their
// session files to <configDir>/sessions, so reading only ~/.claude/sessions
// made them invisible. We read:
//   - ~/.claude/sessions (the default),
//   - $CLAUDE_CONFIG_DIR/sessions, if set for this process,
//   - every ~/.claude*/sessions sibling (finds per-account dirs automatically),
//   - any extra config dirs listed in CLAUDE_HUD_CONFIG_DIRS (path-delimited),
//     for config dirs that live outside the home folder.
// Re-evaluated on every scan, so a new account dir shows up without a restart.
export function sessionDirs({ home = os.homedir(), env = process.env } = {}) {
  const configDirs = [path.join(home, ".claude")];
  if (env.CLAUDE_CONFIG_DIR) configDirs.push(env.CLAUDE_CONFIG_DIR);
  try {
    for (const e of fs.readdirSync(home, { withFileTypes: true })) {
      if (e.isDirectory() && /^\.claude[-_.]/.test(e.name)) configDirs.push(path.join(home, e.name));
    }
  } catch {
    /* unreadable home: fall back to the explicit dirs */
  }
  for (const d of (env.CLAUDE_HUD_CONFIG_DIRS || "").split(path.delimiter)) {
    if (d.trim()) configDirs.push(d.trim());
  }
  const seen = new Set();
  const out = [];
  for (const c of configDirs) {
    const dir = path.join(path.resolve(c), "sessions");
    const key = process.platform === "win32" ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    if (dir === DEFAULT_SESSIONS_DIR || fs.existsSync(dir)) out.push(dir);
  }
  return out;
}

function readSessionDir(dir) {
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const out = [];
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (j && j.sessionId && j.pid) out.push(j);
    } catch {
      /* skip unreadable / half-written file */
    }
  }
  return out;
}

// Session files from one dir, or from several (default: every config dir that
// sessionDirs() finds). A pid can only be one running process, so if the same
// pid shows up in two dirs the most recently updated file wins.
export function readSessions(dirs = sessionDirs()) {
  const list = Array.isArray(dirs) ? dirs : [dirs];
  const byPid = new Map();
  for (const dir of list) {
    for (const s of readSessionDir(dir)) {
      const prev = byPid.get(s.pid);
      if (!prev || (s.updatedAt || 0) > (prev.updatedAt || 0)) byPid.set(s.pid, s);
    }
  }
  return [...byPid.values()];
}

// Convenience: the normalized list of this machine's live sessions.
export async function scanLocal({ dir, timeoutMs = 2800 } = {}) {
  const [procs, sessions] = [await getLiveClaudeProcs(timeoutMs), readSessions(dir || sessionDirs())];
  return filterLiveSessions(sessions, procs);
}
