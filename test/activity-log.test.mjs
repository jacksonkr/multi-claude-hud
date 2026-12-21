import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createActivityLog, stateOf, DAY } from "../lib/activity-log.mjs";

const M = 60_000;

// A fresh log in its own temp dir, with a controllable clock.
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hud-activity-"));
  const clock = { t: 1_000 * DAY };
  const open = () => {
    const log = createActivityLog({
      file: path.join(dir, "activity.jsonl"),
      heartbeatFile: path.join(dir, "heartbeat.json"),
      now: () => clock.t,
    });
    log.load();
    return log;
  };
  return { dir, clock, open, lines: () => fs.readFileSync(path.join(dir, "activity.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
}

const rec = (o) => ({ id: "s1", host: "pc", name: "api", status: "idle", bg: false, ...o });

test("stateOf maps the four HUD states", () => {
  assert.equal(stateOf({ status: "working" }), "working");
  assert.equal(stateOf({ status: "working", bg: true }), "working");
  assert.equal(stateOf({ status: "waiting" }), "waiting");
  assert.equal(stateOf({ status: "idle", bg: true }), "bg");
  assert.equal(stateOf({ status: "idle" }), "idle");
});

test("logs only state changes, backdated to when the status changed", () => {
  const { clock, open, lines } = setup();
  const log = open();
  log.observe(rec({ status: "working", statusSince: clock.t - 10 * M }));
  log.observe(rec({ status: "working", statusSince: clock.t - 10 * M })); // no change
  clock.t += 5 * M;
  log.observe(rec({ status: "idle", statusSince: clock.t - 1 * M }));
  const evs = lines();
  assert.equal(evs.length, 2);
  assert.equal(evs[0].s, "working");
  assert.equal(evs[0].t, clock.t - 15 * M); // backdated to statusSince
  assert.equal(evs[1].s, "idle");
  assert.equal(evs[1].t, clock.t - 1 * M);
});

test("a shell starting while Claude stays idle is logged at 'now', not statusSince", () => {
  const { clock, open, lines } = setup();
  const log = open();
  log.observe(rec({ status: "idle", statusSince: clock.t - 30 * M }));
  clock.t += 2 * M;
  log.observe(rec({ status: "idle", bg: true, statusSince: clock.t - 32 * M }));
  const evs = lines();
  assert.equal(evs[1].s, "bg");
  assert.equal(evs[1].t, clock.t); // when we saw the shell, not when Claude went idle
});

test("report: time per state over the range, live terminals run to now", () => {
  const { clock, open } = setup();
  const log = open();
  const t0 = clock.t;
  log.observe(rec({ status: "working", statusSince: t0 }));
  clock.t = t0 + 20 * M;
  log.observe(rec({ status: "waiting", statusSince: clock.t }));
  clock.t = t0 + 30 * M;
  log.observe(rec({ status: "idle", statusSince: clock.t }));
  clock.t = t0 + 40 * M;
  log.observe(rec({ status: "idle", bg: true }));
  clock.t = t0 + 60 * M;
  const r = log.report(60 * M, new Set(["s1"]));
  const row = r.rows[0];
  assert.equal(row.green, 20 * M);
  assert.equal(row.yellow, 10 * M);
  assert.equal(row.red, 10 * M);
  assert.equal(row.bg, 20 * M); // still running: counted up to now
  assert.equal(row.active, true);
  // A shorter range clips to the window.
  assert.equal(log.report(15 * M, new Set(["s1"])).rows[0].bg, 15 * M);
});

test("a terminal that went away stops accruing time", () => {
  const { clock, open } = setup();
  const log = open();
  log.observe(rec({ status: "idle", statusSince: clock.t }));
  clock.t += 10 * M;
  log.end("s1");
  clock.t += 50 * M;
  const row = log.report(60 * M, new Set()).rows[0];
  assert.equal(row.red, 10 * M);
  assert.equal(row.active, false);
});

test("after a restart, terminals gone while the overlay was off end at its last heartbeat", () => {
  const { clock, open } = setup();
  let log = open();
  log.observe(rec({ id: "gone", status: "working", statusSince: clock.t }));
  log.observe(rec({ id: "still", status: "idle", statusSince: clock.t }));
  clock.t += 30 * M;
  log.beat(); // last sign of life of this run
  clock.t += 120 * M; // overlay off for two hours
  log = open(); // restart
  log.sweep(new Set(["still"]));
  const rows = Object.fromEntries(log.report(1 * DAY, new Set(["still"])).rows.map((r) => [r.id, r]));
  assert.equal(rows.gone.green, 30 * M); // ended at the heartbeat, not stretched to now
  assert.equal(rows.still.red, 150 * M); // still running in the same state: continuous
});

test("entries older than the retention window are pruned on load", () => {
  const { clock, open, lines } = setup();
  let log = open();
  log.observe(rec({ id: "old", status: "idle", statusSince: clock.t }));
  clock.t += 400 * DAY;
  log = open();
  assert.equal(log.size(), 0);
  assert.deepEqual(lines(), []);
});

test("report says how far back recording goes", () => {
  const { clock, open } = setup();
  const log = open();
  assert.equal(log.report(DAY).since, clock.t); // nothing yet: "since now"
  log.observe(rec({ status: "idle", statusSince: clock.t - 5 * M }));
  assert.equal(log.report(DAY).since, clock.t - 5 * M);
});
