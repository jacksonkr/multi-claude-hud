// Final store screenshots: real overlay page (sample data) on a desktop
// backdrop, plus Settings/Report captures framed on the same backdrop.
// Run via: node tools/store-shots/run.mjs (runs capture.cjs first for raw-*.png)
const { app, BrowserWindow, session } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const [repo, outDir, onlyTag, onlyN] = process.argv.slice(-4);
app.setPath("userData", path.join(require("node:os").tmpdir(), "mch-store-shots"));
app.disableHardwareAcceleration();
// Fail fast instead of hanging until run.mjs times out.
process.on("unhandledRejection", (e) => { console.log("shot-error", (e && e.stack) || e); app.exit(1); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const backdrop = fs.readFileSync(path.join(__dirname, "backdrop.cjs"), "utf8");
const dataUrl = (f) => "data:image/png;base64," + fs.readFileSync(path.join(outDir, f)).toString("base64");

const SIZES = [
  { tag: "mac", w: 1440, h: 900 }, // → 2880x1800
  { tag: "ms", w: 1920, h: 1080 }, // → 3840x2160
];

const SHOTS = [
  { n: 1, page: "overlay", title: "Every Claude Code terminal, at a glance", sub: "Green while it works, yellow when it needs you, red when it's done. Always on top, out of your way.", opacity: 0.85 },
  { n: 2, page: "overlay", hover: true, title: "Hover to zoom. Click to jump.", sub: "Move the mouse near the panel to see every name. Click a light to bring that terminal to the front.", opacity: 1,
    // The sandboxed Mac App Store build can't focus terminals.
    mac: { title: "Hover to zoom in", sub: "Move the mouse near the panel and it comes forward, zoomed in, with every name." } },
  { n: 3, page: "blank", image: "raw-report-week-graph.png", cropH: 500, title: "See where the time went", sub: "How long each terminal spent working, waiting on you and idle, from the last hour to the last year." },
  { n: 4, page: "blank", image: "raw-report-week-numbers.png", cropH: 500, title: "Exact numbers for any range", sub: "Every terminal's time in each state, with totals." },
  { n: 5, page: "blank", image: "raw-settings.png", cropH: 600, title: "Make it yours", sub: "Placement, opacity, favorites, sorting, alert sounds and encrypted LAN sharing.",
    mac: { sub: "Placement, opacity, favorites, sorting and alert sounds." } },
];

async function shoot(size, shot) {
  const w = new BrowserWindow({
    width: size.w * 2, height: size.h * 2, show: false, frame: false, enableLargerThanScreen: true,
    backgroundColor: "#0a0d14",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, offscreen: true, zoomFactor: 2, additionalArguments: size.tag === "mac" ? ["--shots-mas"] : [] },
  });
  w.setSize(size.w * 2, size.h * 2);
  if (shot.page === "overlay") {
    for (let i = 0; i < 3; i++) { try { await w.loadFile(path.join(repo, "overlay", "overlay.html")); break; } catch (e) { console.log("retry", e.message); await wait(500); } }
  }
  else await w.loadURL("data:text/html,<!doctype html><html><body style='margin:0'></body></html>");
  await wait(300);
  const opts = { title: shot.title, sub: shot.sub, terminals: shot.page === "overlay" };
  // Mac App Store shots use the sandboxed-build captures (raw-mas-*).
  const imgFile = shot.image && size.tag === "mac" ? shot.image.replace(/^raw-/, "raw-mas-") : shot.image;
  if (imgFile) Object.assign(opts, { image: dataUrl(imgFile), cropH: shot.cropH });
  await w.webContents.executeJavaScript(backdrop + `;window.__backdrop(${JSON.stringify(opts)});` +
    (shot.opacity ? `document.getElementById('app').style.opacity='${shot.opacity}';` : ""));
  await wait(1800);
  if (shot.hover) {
    w.webContents.send("shot:cursor", { x: size.w - 40, y: 8 });
    await wait(1200);
  }
  const img = await w.webContents.capturePage();
  const name = `${size.tag}-${shot.n}.png`;
  fs.writeFileSync(path.join(outDir, name), img.toPNG());
  console.log("shot", name, img.getSize());
  w.destroy();
}

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*"] }, (_d, cb) => cb({ cancel: true }));
  const base = SHOTS.find((s) => String(s.n) === onlyN);
  const shot = onlyTag === "mac" && base.mac ? { ...base, ...base.mac } : base;
  await shoot(SIZES.find((s) => s.tag === onlyTag), shot);
  app.quit();
});
