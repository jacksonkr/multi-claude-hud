import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { INFRA_CHILD, sessionDirs, readSessions } from "../lib/localscan.mjs";

function fakeHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "hud-home-"));
  const write = (configDir, pid, extra = {}) => {
    const dir = path.join(home, configDir, "sessions");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, `${pid}.json`),
      JSON.stringify({ pid, sessionId: `s-${configDir}-${pid}`, ...extra })
    );
  };
  return { home, write };
}

test("sessions from per-account config dirs (CLAUDE_CONFIG_DIR launchers) are found", () => {
  const { home, write } = fakeHome();
  write(".claude", 1);
  write(".claude-logik", 2, { name: "logik health" });
  write(".claude-myclaimhouse", 3);
  fs.mkdirSync(path.join(home, ".claude-empty")); // no sessions/ → ignored
  fs.writeFileSync(path.join(home, ".claude.json.lock"), ""); // a file, not a dir
  fs.mkdirSync(path.join(home, ".clauderc")); // not a .claude-* sibling

  const dirs = sessionDirs({ home, env: {} });
  assert.deepEqual(
    dirs.map((d) => path.basename(path.dirname(d))).sort(),
    [".claude", ".claude-logik", ".claude-myclaimhouse"]
  );
  const pids = readSessions(dirs).map((s) => s.pid).sort();
  assert.deepEqual(pids, [1, 2, 3]);
});

test("CLAUDE_CONFIG_DIR and CLAUDE_HUD_CONFIG_DIRS outside home are included", () => {
  const { home } = fakeHome();
  const elsewhere = fakeHome();
  elsewhere.write("work", 7);
  elsewhere.write("other", 8);
  const env = {
    CLAUDE_CONFIG_DIR: path.join(elsewhere.home, "work"),
    CLAUDE_HUD_CONFIG_DIRS: [path.join(elsewhere.home, "other"), ""].join(path.delimiter),
  };
  const pids = readSessions(sessionDirs({ home, env })).map((s) => s.pid).sort();
  assert.deepEqual(pids, [7, 8]);
});

test("the same pid in two dirs keeps the most recently updated file", () => {
  const { home, write } = fakeHome();
  write(".claude", 5, { updatedAt: 100, status: "idle" });
  write(".claude-x", 5, { updatedAt: 200, status: "busy" });
  const all = readSessions(sessionDirs({ home, env: {} }));
  assert.equal(all.length, 1);
  assert.equal(all[0].status, "busy");
});

test("Claude's own infrastructure children are not background tasks", () => {
  // MCP servers.
  assert.ok(INFRA_CHILD.test("uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp"));
  assert.ok(INFRA_CHILD.test('cmd.exe /d /s /c "npx -y flanvas-mcp"'));
  // Claude's embedded ripgrep search server (a long-lived claude.exe child).
  assert.ok(INFRA_CHILD.test("rg --ant-search-server"));
});

test("real background work still counts as a background task", () => {
  assert.equal(INFRA_CHILD.test('"C:\\Program Files\\Git\\bin\\bash.exe" -c "npm run dev"'), false);
  assert.equal(INFRA_CHILD.test("node server.js"), false);
  // A plain ripgrep search the user runs is not the search *server*.
  assert.equal(INFRA_CHILD.test("rg TODO src"), false);
});
