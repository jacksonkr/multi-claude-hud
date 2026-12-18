import { test } from "node:test";
import assert from "node:assert/strict";
import { createHub } from "../lib/hub-core.mjs";

function collect(evictMs = 1000) {
  const updates = [];
  const removes = [];
  const logs = [];
  let clock = 1000;
  const hub = createHub({
    onUpdate: (r) => updates.push(r),
    onRemove: (id) => removes.push(id),
    onLog: (e) => logs.push(e),
    now: () => clock,
    evictMs,
  });
  return { hub, updates, removes, logs, setClock: (v) => (clock = v) };
}

test("applyEvent: SessionStart creates an idle session", () => {
  const { hub, updates } = collect();
  hub.applyEvent({ hook_event_name: "SessionStart", session_id: "a", cwd: "/x/web", host: "h" });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].id, "a");
  assert.equal(updates[0].status, "idle");
  assert.equal(updates[0].project, "web");
});

test("applyEvent: UserPromptSubmit -> working, keeps prompt", () => {
  const { hub, updates } = collect();
  hub.applyEvent({ hook_event_name: "SessionStart", session_id: "a" });
  hub.applyEvent({ hook_event_name: "UserPromptSubmit", session_id: "a", prompt: "hello" });
  const last = updates.at(-1);
  assert.equal(last.status, "working");
  assert.equal(last.lastPrompt, "hello");
});

test("applyEvent: Notification -> attention", () => {
  const { hub, updates } = collect();
  hub.applyEvent({ hook_event_name: "Notification", session_id: "a" });
  assert.equal(updates.at(-1).status, "attention");
});

test("applyEvent: SessionEnd removes the session", () => {
  const { hub, removes } = collect();
  hub.applyEvent({ hook_event_name: "SessionStart", session_id: "a" });
  hub.applyEvent({ hook_event_name: "SessionEnd", session_id: "a" });
  assert.deepEqual(removes, ["a"]);
  assert.equal(hub.size(), 0);
});

test("applyEvent carries pid/tty through for focus", () => {
  const { hub, updates } = collect();
  hub.applyEvent({ hook_event_name: "SessionStart", session_id: "a", pid: 1234, tty: "ttys003" });
  assert.equal(updates.at(-1).pid, 1234);
  assert.equal(updates.at(-1).tty, "ttys003");
});

test("evictOnce removes sessions silent longer than evictMs", () => {
  const c = collect(1000);
  c.hub.applyEvent({ hook_event_name: "SessionStart", session_id: "a" }); // updatedAt = 1000
  c.setClock(2500); // 1500ms of silence > evictMs
  c.hub.evictOnce();
  assert.deepEqual(c.removes, ["a"]);
  assert.equal(c.hub.size(), 0);
});

test("applyScan maps status and reconciles vanished sessions", () => {
  const c = collect();
  c.hub.applyScan({
    host: "h",
    sessions: [
      { sessionId: "s1", status: "busy", cwd: "/x/api", name: "api" },
      { sessionId: "s2", status: "idle", cwd: "/x/web", name: "web" },
    ],
  });
  assert.equal(c.hub.get("s1").status, "working"); // busy -> working
  assert.equal(c.hub.get("s2").status, "idle");
  // s1 disappears from the next snapshot → removed + logged as ended.
  c.hub.applyScan({ host: "h", sessions: [{ sessionId: "s2", status: "idle", cwd: "/x/web", name: "web" }] });
  assert.ok(c.removes.includes("s1"));
  assert.ok(c.logs.some((l) => l.kind === "end" && l.id === "s1"));
});

test("snapshot and activeIds reflect the store", () => {
  const { hub } = collect();
  hub.applyEvent({ hook_event_name: "SessionStart", session_id: "a" });
  hub.applyEvent({ hook_event_name: "SessionStart", session_id: "b" });
  assert.equal(hub.snapshot().length, 2);
  assert.deepEqual([...hub.activeIds()].sort(), ["a", "b"]);
});
