// Injected into a page to paint a store-screenshot desktop behind it:
// gradient wallpaper, a caption, and (optionally) faux terminal windows or a
// framed image of another app window. Sample content only.
window.__backdrop = function ({ title, sub, terminals = true, image = null, imageW = 600, imageH = 680, cropH = null }) {
  const W = innerWidth, H = innerHeight;
  const root = document.documentElement;
  const GRAD =
    "radial-gradient(1200px 800px at 18% 85%, #24304a 0%, transparent 60%)," +
    "radial-gradient(900px 700px at 85% 10%, #1d2a3f 0%, transparent 55%)," +
    "linear-gradient(160deg, #121826 0%, #0a0d14 100%)";
  root.style.background = "#0a0d14";
  document.body.style.background = "transparent";

  const bd = document.createElement("div");
  bd.style.cssText = "position:fixed;inset:0;z-index:-1;pointer-events:none;font-family:'Segoe UI Variable','Segoe UI',-apple-system,'SF Pro Display',system-ui,sans-serif;background:" + GRAD + ";";
  document.body.prepend(bd);

  const cap = document.createElement("div");
  cap.style.cssText = `position:absolute;left:${Math.round(W * 0.055)}px;top:${Math.round(H * 0.11)}px;max-width:${Math.round(W * (image ? 0.4 : 0.5))}px;color:#f2f5fa;`;
  const h = document.createElement("div");
  h.textContent = title;
  h.style.cssText = `font-size:${Math.round(W * 0.034)}px;font-weight:700;line-height:1.08;letter-spacing:-0.02em;`;
  const p = document.createElement("div");
  p.textContent = sub;
  p.style.cssText = `margin-top:${Math.round(W * 0.012)}px;font-size:${Math.round(W * 0.0145)}px;line-height:1.4;color:#a9b4c6;`;
  cap.append(h, p);
  bd.append(cap);

  const win = (x, y, w, hgt, name, lines) => {
    const el = document.createElement("div");
    el.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${hgt}px;border-radius:12px;background:#0f131b;border:1px solid #263042;box-shadow:0 24px 60px rgba(0,0,0,.45);overflow:hidden;`;
    const bar = document.createElement("div");
    bar.style.cssText = "height:30px;display:flex;align-items:center;gap:7px;padding:0 12px;background:#161c27;border-bottom:1px solid #222b3a;color:#7d889b;font-size:12px;";
    for (const c of ["#3a4352", "#3a4352", "#3a4352"]) {
      const d = document.createElement("span");
      d.style.cssText = `width:11px;height:11px;border-radius:50%;background:${c};`;
      bar.append(d);
    }
    const t = document.createElement("span");
    t.textContent = name;
    t.style.cssText = "margin-left:10px;";
    bar.append(t);
    el.append(bar);
    if (lines) {
      const body = document.createElement("pre");
      body.style.cssText = "margin:0;padding:14px 16px;font:13px/1.65 'Cascadia Mono',Consolas,'SF Mono',Menlo,monospace;color:#c9d1d9;white-space:pre-wrap;";
      for (const [txt, col] of lines) {
        const s = document.createElement("div");
        s.textContent = txt;
        if (col) s.style.color = col;
        body.append(s);
      }
      el.append(body);
    }
    bd.append(el);
    return el;
  };

  if (terminals) {
    const tw = Math.round(W * 0.34), th = Math.round(H * 0.4);
    win(Math.round(W * 0.055), Math.round(H * 0.42), tw, th, "~/code/api-server", [
      ["> add rate limiting to the public endpoints", "#e6edf3"],
      ["", null],
      ["  Reading src/routes/public.ts", "#8b949e"],
      ["  Reading src/middleware/index.ts", "#8b949e"],
      ["  Editing src/middleware/rate-limit.ts", "#8b949e"],
      ["  Running npm test", "#8b949e"],
      ["", null],
      ["  42 passing", "#3fb950"],
    ]);
    win(Math.round(W * 0.055 + tw * 0.62), Math.round(H * 0.56), tw, th, "~/code/web-app", [
      ["> migrate the settings page to the new form library", "#e6edf3"],
      ["", null],
      ["  Edited 6 files", "#8b949e"],
      ["", null],
      ["  Allow running: npm run build ?", "#e3b341"],
      ["  1. Yes   2. No", "#e3b341"],
    ]);
  }

  if (image) {
    const shownH = cropH || imageH;
    const x = Math.round(W - imageW - W * 0.07), y = Math.round((H - shownH - 30) / 2);
    const el = win(x, y, imageW, shownH + 30, "Multi-Claude HUD", null);
    const img = document.createElement("img");
    img.src = image;
    img.style.cssText = `display:block;width:${imageW}px;height:${imageH}px;`;
    el.append(img);
  }
};
