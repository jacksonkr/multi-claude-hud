import { test } from "node:test";
import assert from "node:assert/strict";
import { installHooks, removeHooks, EVENTS } from "../lib/hooks-config.mjs";

const REPORTER = "/app/hook-report.js";

test("installHooks adds a group for every reported event", () => {
  const s = installHooks({}, REPORTER);
  for (const ev of EVENTS) {
    assert.ok(s.hooks[ev.name], `missing ${ev.name}`);
    const cmd = s.hooks[ev.name][0].hooks[0].command;
    assert.match(cmd, /hook-report\.js/);
    assert.match(cmd, new RegExp(`--event ${ev.name}`));
  }
});

test("installHooks embeds the hub URL when given", () => {
  const s = installHooks({}, REPORTER, "http://127.0.0.1:4517");
  const cmd = s.hooks.SessionStart[0].hooks[0].command;
  assert.match(cmd, /--hub http:\/\/127\.0\.0\.1:4517/);
});

test("installHooks omits --hub when not given", () => {
  const s = installHooks({}, REPORTER);
  assert.doesNotMatch(s.hooks.SessionStart[0].hooks[0].command, /--hub/);
});

test("installHooks is idempotent (reinstall replaces, not stacks)", () => {
  let s = installHooks({}, REPORTER);
  s = installHooks(s, REPORTER);
  assert.equal(s.hooks.SessionStart.length, 1);
});

test("install preserves foreign hooks; remove strips only ours", () => {
  const foreign = { hooks: { Stop: [{ hooks: [{ type: "command", command: "echo hi" }] }] } };
  const s = installHooks(foreign, REPORTER);
  const stopCmds = s.hooks.Stop.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(stopCmds.includes("echo hi"));
  assert.ok(stopCmds.some((c) => c.includes("hook-report.js")));

  const r = removeHooks(s);
  const stopCmds2 = r.hooks.Stop.flatMap((g) => g.hooks.map((h) => h.command));
  assert.deepEqual(stopCmds2, ["echo hi"]);
});

test("removeHooks drops the hooks key when nothing of ours remains", () => {
  const s = installHooks({}, REPORTER);
  const r = removeHooks(s);
  assert.equal(r.hooks, undefined);
});
