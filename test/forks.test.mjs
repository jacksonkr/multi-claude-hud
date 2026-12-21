import { test } from "node:test";
import assert from "node:assert/strict";
import { attachForks } from "../overlay/shared.mjs";

const ids = (r) => r.ordered.map((s) => s.id);

// The live VOID shape: an interactive parent that parked job "j1", and the
// background fork carrying that job id.
const parent = { id: "parent", host: "pc", parkedJobId: "j1" };
const fork = { id: "fork", host: "pc", parked: true, jobId: "j1" };
const other = { id: "other", host: "pc" };

test("a fork is moved directly under the session that parked it", () => {
  // Sorted with the fork far from its parent: it still lands right below it.
  const r = attachForks([fork, other, parent]);
  assert.deepEqual(ids(r), ["other", "parent", "fork"]);
  assert.equal(r.parentOf.get("fork"), "parent");
  assert.equal(r.parentOf.size, 1);
});

test("a fork whose parent isn't visible keeps its own place", () => {
  const r = attachForks([fork, other]);
  assert.deepEqual(ids(r), ["fork", "other"]);
  assert.equal(r.parentOf.size, 0);
});

test("pairing requires the same host and a matching job id", () => {
  const elsewhere = { ...parent, id: "p2", host: "mac" };
  assert.equal(attachForks([elsewhere, fork]).parentOf.size, 0);
  const wrongJob = { ...parent, id: "p3", parkedJobId: "j9" };
  assert.equal(attachForks([wrongJob, fork]).parentOf.size, 0);
});

test("a fork is never another fork's parent (nothing gets dropped)", () => {
  const forkOfFork = { id: "ff", host: "pc", parked: true, jobId: "j2" };
  const forkAsParent = { ...fork, parkedJobId: "j2" };
  const r = attachForks([forkAsParent, forkOfFork]);
  assert.deepEqual(ids(r).sort(), ["ff", "fork"]); // both still shown
  assert.equal(r.parentOf.size, 0);
});

test("lists without forks are unchanged", () => {
  const list = [other, { id: "x", host: "pc" }, parent];
  assert.deepEqual(ids(attachForks(list)), ["other", "x", "parent"]);
});
