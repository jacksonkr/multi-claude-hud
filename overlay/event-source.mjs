// Event-driven data source for the sandboxed macOS (Mac App Store) build.
//
// The App Sandbox forbids enumerating other processes or reading ~/.claude, so
// the overlay's normal scan path (net.mjs → scanLocal) can't run there. Instead
// this engine runs a loopback-only HTTP listener that Claude Code hooks POST
// lifecycle events to (installed by the onboarding flow), folds them through the
// shared hub core, and emits the SAME update/remove messages the renderer
// already consumes from net.mjs — so overlay.html needs no changes.
//
// It intentionally does NOT do LAN sharing or WSL pass-through (both depend on
// scanning / UDP broadcast we keep off for the first sandboxed release), so it
// only ever shows this machine's own terminals.

import http from "node:http";
import { createHub } from "../lib/hub-core.mjs";

// Loopback port the installed hooks report to. Must match what the onboarding
// flow writes into the hook command (see lib/hooks-config via main.js).
export const EVENT_PORT = Number(process.env.CLAUDE_HUD_EVENT_PORT || 4517);

// Map the hub's event-vocabulary status (idle|working|attention|ended) onto the
// renderer's (working|waiting|idle) that shared.mjs colorOf understands.
function overlayStatus(s) {
  if (s === "working") return "working";
  if (s === "attention" || s === "waiting") return "waiting";
  return "idle"; // idle, ended, or anything unexpected
}

// Turn a hub record into the record shape overlay.html renders. Mirrors the
// fields lib/record.mjs → toRecord produces for the scan path.
function toOverlayRecord(r) {
  const started = r.startedAt || Date.now();
  return {
    id: r.id,
    host: r.host || "",
    user: r.user || "",
    cwd: r.cwd || "",
    project: r.project || "",
    name: r.name || "", // hooks carry no stable name; keyOf falls back to project
    platform: process.platform, // the local machine (always this host here)
    status: overlayStatus(r.status),
    bg: false, // no background-task detection in event mode
    activity: r.activity || "",
    source: "local",
    pid: r.pid || null,
    tty: r.tty || "",
    startedAt: started,
    lastWorkingAt: r.lastWorkingAt || started,
  };
}

export function createEventSource({ onData, port = EVENT_PORT } = {}) {
  const emit = (msg) => {
    try {
      onData(msg);
    } catch {}
  };

  const hub = createHub({
    onUpdate: (r) => emit({ type: "update", session: toOverlayRecord(r) }),
    onRemove: (id) => emit({ type: "remove", id }),
  });

  let server = null;

  function readBody(req) {
    return new Promise((resolve) => {
      let data = "";
      req.on("data", (c) => {
        data += c;
        if (data.length > 1_000_000) req.destroy();
      });
      req.on("end", () => resolve(data));
      req.on("error", () => resolve(""));
    });
  }

  return {
    snapshot: () => hub.snapshot().map(toOverlayRecord),
    applySettings() {
      /* no LAN/WSL in sandboxed event mode */
    },
    start() {
      hub.startEviction();
      server = http.createServer(async (req, res) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Headers", "content-type");
        if (req.method === "OPTIONS") return res.writeHead(204).end();

        if (req.method === "POST" && req.url === "/event") {
          try {
            const body = await readBody(req);
            hub.applyEvent(body ? JSON.parse(body) : {});
            res.writeHead(200, { "content-type": "application/json" });
            res.end('{"ok":true}');
          } catch {
            res.writeHead(400).end();
          }
          return;
        }
        if (req.method === "GET" && req.url === "/healthz") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true, sessions: hub.size() }));
          return;
        }
        res.writeHead(404).end();
      });
      server.on("error", () => {
        /* port in use / transient — stay quiet, the overlay still runs */
      });
      // Loopback only: nothing off this machine can reach it.
      server.listen(port, "127.0.0.1");
    },
    stop() {
      hub.stop();
      if (server) {
        try {
          server.close();
        } catch {}
        server = null;
      }
    },
  };
}
