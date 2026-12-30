// Store screenshots: render the real overlay + settings pages offscreen with
// sample data, then capture PNGs (raw-*.png; composited by compose.cjs).
// Run via: node tools/store-shots/run.mjs
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const [repo, outDir] = process.argv.slice(-2);
app.setPath("userData", path.join(require("node:os").tmpdir(), "mch-store-shots"));
app.disableHardwareAcceleration();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const save = async (w, name) => {
  const img = await w.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, name), img.toPNG());
  console.log("shot", name, img.getSize());
};
const mk = (width, height, transparent) =>
  new BrowserWindow({
    width, height, show: false, frame: false, transparent,
    backgroundColor: transparent ? "#00000000" : "#0e1116",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, offscreen: true, zoomFactor: 2 },
  });

app.whenReady().then(async () => {
  // Block the overlay's hub connection so a real local hub can't replace the sample data.
  require("electron").session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*"] }, (_d, cb) => cb({ cancel: true }));
  // Overlay: window is 620x1000 CSS px (as in the app), captured at 2x.
  const o = mk(1240, 2000, true);
  o.webContents.setFrameRate(30);
  await o.loadFile(path.join(repo, "overlay", "overlay.html"));
  await wait(1800); // let chips appear + appear-animations finish
  await save(o, "raw-overlay.png");
  o.webContents.send("shot:cursor", { x: 560, y: 60 });
  await wait(1200);
  await save(o, "raw-overlay-hover.png");

  const s = mk(1200, 1360, false);
  await s.loadFile(path.join(repo, "overlay", "settings.html"));
  await s.webContents.insertCSS("::-webkit-scrollbar{display:none}");
  await wait(800);
  await save(s, "raw-settings.png");
  s.webContents.send("hud:tab", "report");
  for (const [range, view] of [["week", "graph"], ["week", "numbers"]]) {
    const ok = await s.webContents.executeJavaScript(
      `(() => { const r = document.querySelector('[data-range="${range}"]'); const v = document.querySelector('[data-view="${view}"]'); if (r) r.click(); if (v) v.click(); return !!(r && v); })()`
    );
    await wait(700);
    await save(s, `raw-report-${range}-${view}${ok ? "" : "-MISSING"}.png`);
  }
  app.quit();
});
