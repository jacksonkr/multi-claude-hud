import { test } from "node:test";
import assert from "node:assert/strict";
import { toRecord, reconcile, removeHost, statusOf } from "../lib/record.mjs";

test("statusOf maps busy/waiting/idle to the base status", () => {
  assert.equal(statusOf("busy"), "working");
  assert.equal(statusOf("waiting"), "waiting");
  assert.equal(statusOf("idle"), "idle");
  assert.equal(statusOf("something"), "idle");
});

test("toRecord carries bg separately from status", () => {
  const rec = toRecord({ sessionId: "m", cwd: "/x", status: "idle", bg: true, startedAt: 1 }, { host: "h" }, 100);
  assert.equal(rec.status, "idle");
  assert.equal(rec.bg, true);
  assert.equal(rec.activity, "background task running");

  const busyBg = toRecord({ sessionId: "n", cwd: "/x", status: "busy", bg: true, startedAt: 1 }, { host: "h" }, 100);
  assert.equal(busyBg.status, "working");
  assert.equal(busyBg.bg, true);
  assert.equal(busyBg.activity, "working + background task");
});

test("toRecord carries the parked flag through", () => {
  const parked = toRecord({ sessionId: "p", cwd: "/x", status: "idle", parked: true, startedAt: 1 }, { host: "h" }, 100);
  assert.equal(parked.parked, true);
  const normal = toRecord({ sessionId: "q", cwd: "/x", status: "idle", startedAt: 1 }, { host: "h" }, 100);
  assert.equal(normal.parked, false);
});

test("a session that parked its work is not shown as working", () => {
  // Claude still reports `busy`, but the work was handed to a background fork.
  const rec = toRecord({ sessionId: "p", cwd: "/x", status: "busy", bg: true, hasParkedJob: true, startedAt: 1 }, { host: "h" }, 100);
  assert.equal(rec.status, "idle"); // not "working"
  assert.equal(rec.bg, false); // the fork is a separate chip, not a child shell
  assert.equal(rec.activity, "idle");
  // Without a parked job, a busy session is still working as usual.
  const working = toRecord({ sessionId: "w", cwd: "/x", status: "busy", startedAt: 1 }, { host: "h" }, 100);
  assert.equal(working.status, "working");
});

test("toRecord carries the job-link ids (parent.parkedJobId === fork.jobId)", () => {
  const fork = toRecord({ sessionId: "f", cwd: "/x", status: "idle", jobId: "job1", startedAt: 1 }, { host: "h" }, 100);
  const parent = toRecord({ sessionId: "p", cwd: "/x", status: "idle", parkedJobId: "job1", startedAt: 1 }, { host: "h" }, 100);
  assert.equal(fork.jobId, "job1");
  assert.equal(parent.parkedJobId, "job1");
  assert.equal(parent.parkedJobId, fork.jobId); // the pairing the overlay uses
});

test("statusSince is when the session entered its status, even while working", () => {
  // lastWorkingAt is "now" for a working session, so it can't seed a timer;
  // statusSince keeps the real moment it went busy.
  const busy = toRecord({ sessionId: "b", cwd: "/x", status: "busy", startedAt: 1, statusUpdatedAt: 400 }, { host: "h" }, 1000);
  assert.equal(busy.lastWorkingAt, 1000);
  assert.equal(busy.statusSince, 400);
  const idle = toRecord({ sessionId: "i", cwd: "/x", status: "idle", startedAt: 1, statusUpdatedAt: 700 }, { host: "h" }, 1000);
  assert.equal(idle.statusSince, 700);
});

test("toRecord maps busy/waiting/idle and derives project + lastWorkingAt", () => {
  const now = 1000;
  const work = toRecord({ sessionId: "a", cwd: "/x/api", name: "api", status: "busy", startedAt: 1 }, { host: "h", source: "lan" }, now);
  assert.equal(work.status, "working");
  assert.equal(work.project, "api");
  assert.equal(work.lastWorkingAt, now); // working -> now
  assert.equal(work.source, "lan");

  const waiting = toRecord({ sessionId: "w", cwd: "/x/api", status: "waiting", startedAt: 1, statusUpdatedAt: 300 }, { host: "h" }, now);
  assert.equal(waiting.status, "waiting");
  assert.equal(waiting.lastWorkingAt, 300);

  const idle = toRecord({ sessionId: "b", cwd: "/x/web", status: "idle", startedAt: 1, statusUpdatedAt: 500 }, { host: "h" }, now);
  assert.equal(idle.status, "idle");
  assert.equal(idle.lastWorkingAt, 500);
});

test("reconcile reports adds/changes and removes vanished sessions", () => {
  const store = new Map();
  const ctx = { source: "lan" };

  let r = reconcile(store, "mac", [{ sessionId: "s1", status: "busy", startedAt: 1 }], ctx, 10);
  assert.equal(r.updates.length, 1);
  assert.equal(r.removed.length, 0);

  // Same state again -> no update emitted (no-op suppressed).
  r = reconcile(store, "mac", [{ sessionId: "s1", status: "busy", startedAt: 1 }], ctx, 10);
  assert.equal(r.updates.length, 0);

  // Status change -> update emitted.
  r = reconcile(store, "mac", [{ sessionId: "s1", status: "idle", startedAt: 1, statusUpdatedAt: 20 }], ctx, 30);
  assert.equal(r.updates.length, 1);

  // Session disappears -> removed.
  r = reconcile(store, "mac", [], ctx, 40);
  assert.deepEqual(r.removed, ["s1"]);
});

test("reconcile only touches its own host + source", () => {
  const store = new Map();
  reconcile(store, "mac", [{ sessionId: "m1", status: "busy", startedAt: 1 }], { source: "lan" }, 1);
  reconcile(store, "pc", [{ sessionId: "p1", status: "busy", startedAt: 1 }], { source: "lan" }, 1);
  // Reconciling mac with empty must not remove pc's session.
  const r = reconcile(store, "mac", [], { source: "lan" }, 2);
  assert.deepEqual(r.removed, ["m1"]);
  assert.ok(store.has("p1"));
});

test("removeHost drops all of a host's records", () => {
  const store = new Map();
  reconcile(store, "mac", [{ sessionId: "a", status: "busy", startedAt: 1 }, { sessionId: "b", status: "idle", startedAt: 1 }], { source: "lan" }, 1);
  const removed = removeHost(store, "mac", "lan").sort();
  assert.deepEqual(removed, ["a", "b"]);
  assert.equal(store.size, 0);
});
