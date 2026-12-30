// Regenerate the Microsoft Store / Mac App Store screenshots from the real
// overlay and settings pages, fed with sample (fictional) terminals.
//
//   node tools/store-shots/run.mjs
//
// Output: store-screenshots/ at the repo root (git-ignored):
//   mac-1..5.png  2880x1800 (Mac App Store, 16:10)
//   ms-1..5.png   3840x2160 (Microsoft Store)
// Nothing is shown on screen; Electron renders offscreen.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..", "..");
const out = path.join(repo, "store-screenshots");
const electron = createRequire(import.meta.url)("electron"); // path to the binary
fs.mkdirSync(out, { recursive: true });

const run = (script, ...args) =>
  execFileSync(electron, [path.join(here, script), repo, out, ...args], { stdio: ["ignore", "pipe", "pipe"], timeout: 90_000 })
    .toString()
    .split("\n")
    .filter((l) => l.startsWith("shot"))
    .forEach((l) => console.log(l));

run("capture.cjs");
run("capture.cjs", "mas"); // Mac App Store variant: one Mac, no LAN sharing
// One process per shot: reloading the overlay page in a second window of the
// same process fails intermittently, and a fresh process is cheap.
for (const tag of ["mac", "ms"]) for (const n of [1, 2, 3, 4, 5]) run("compose.cjs", tag, String(n));
for (const f of fs.readdirSync(out)) if (f.startsWith("raw-")) fs.unlinkSync(path.join(out, f));
console.log("Screenshots in", out);
