// Halo Wave: the album cover in a circle with three wavy rings that move with the music,
// bass ripples spreading outwards, and kinetic lyrics beside it. Port of HeroViews.swift + the
// Mac full-screen layout.
import { player, rgba, fitCanvas, el } from '../core.js';
import { beats } from '../audio.js';
import { createKinetic } from '../kinetic.js';

export function createHalo(root) {
  const layer = el('div', 'viz-layer', root);
  const canvas = el('canvas', 'viz-canvas', layer);
  const ctx = canvas.getContext('2d');
  const kinetic = createKinetic(layer);
  let W = 0, H = 0, dpr = 1, ring = 400, cx = 0, cy = 0, s = 1;
  const ripples = { list: [], lastBass: 0, lastFire: 0 };

  function resize(w, h) {
    W = w; H = h; dpr = fitCanvas(canvas, w, h);
    if (h > w) {                                   // portrait: ring on top, lyrics underneath
      s = Math.min(w / 820, h / 1300);
      ring = 580 * s; cx = w / 2; cy = h * 0.36;
      kinetic.setBox({ fontSize: 66 * s, width: w * 0.84, height: 360 * s, alignment: 'center', cx: w / 2, cy: h * 0.74 });
    } else {                                       // landscape: lyrics left, ring right (as on the Mac)
      s = Math.min(w / 1440, h / 900);
      const lw = 640 * s, gap = 50 * s;
      ring = 580 * s;
      const total = lw + gap + ring, x0 = (w - total) / 2;
      cx = x0 + lw + gap + ring / 2; cy = h / 2;
      kinetic.setBox({ fontSize: 66 * s, width: lw, height: 580 * s, alignment: 'right', cx: x0 + lw / 2, cy: h / 2 });
    }
  }

  function value(bands, i, n, t) {
    const half = n >> 1, k = i <= half ? i : n - i;
    const b = Math.min(bands.length - 1, Math.floor(k * bands.length / (half + 1)));
    return bands[b] * (0.86 + 0.14 * Math.sin(i * 12.9898 + t * 2.3));
  }

  function frame(f) {
    const { t, playing, pal } = f;
    const raw = f.bands;
    const bass = f.bass;
    const punch = playing ? Math.exp(-beats.since(t) * 7) : 0;
    const bands = playing ? raw : Array.from(raw, (v, i) => Math.max(v, 0.07 + 0.05 * Math.sin(t * 1.4 + i * 0.25)));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Bass ripples
    if (bass > 0.5 && bass - ripples.lastBass > 0.06 && t - ripples.lastFire > 0.28) { ripples.list.push(t); ripples.lastFire = t; }
    ripples.lastBass = bass;
    ripples.list = ripples.list.filter(r0 => t - r0 <= 1.8);
    ctx.lineWidth = 2 * s;
    for (const r0 of ripples.list) {
      const age = t - r0, rad = 160 * s + age * 620 * s;
      ctx.strokeStyle = rgba(pal.glow, Math.max(0, 1 - age / 1.8) * 0.35);
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    }

    const vs = ring / 400;                         // the Mac ring is designed on a 400-pt canvas
    const R = ring * 0.44 / 2;
    const b2 = bass + punch * 0.25;
    // Album-coloured glow that breathes with the bass
    const glowR = R * (2.0 + b2 * 0.55);
    const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, glowR);
    g.addColorStop(0, rgba(pal.glow, 0.62 + 0.3 * b2)); g.addColorStop(0.5, rgba(pal.glow, 0.22)); g.addColorStop(1, rgba(pal.glow, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fill();

    // Three wavy rings
    const r0 = R + 9 * vs;
    const amps = [0.85, 0.6, 0.38], ops = [0.9, 0.55, 0.35];
    for (let L = 0; L < 3; L++) {
      const n = 96, amp = R * amps[L], phase = L * 0.9 + t * 0.15;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 - Math.PI / 2 + phase * 0.1;
        const rr = r0 + 4 * vs + value(bands, i, n, t) * amp;
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ctx.beginPath();
      const m0 = mid(pts[n - 1], pts[0]); ctx.moveTo(m0[0], m0[1]);
      for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
      ctx.closePath();
      const fg = ctx.createRadialGradient(cx, cy, R, cx, cy, R * 2);
      fg.addColorStop(0, rgba(pal.bar, 0)); fg.addColorStop(1, rgba(pal.bar, 0.14 * ops[L]));
      ctx.fillStyle = fg; ctx.fill();
      ctx.strokeStyle = rgba(pal.bar, ops[L]); ctx.lineWidth = (L === 0 ? 2.2 : 1.4) * vs; ctx.stroke();
    }

    // Cover, punched by the kicks
    const sc = 1 + bass * 0.035 + punch * 0.045;
    const cr = R * sc;
    ctx.save();
    ctx.shadowColor = rgba(pal.glow, 0.55); ctx.shadowBlur = ring * 0.06 * 2 * dpr;
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.clip();
    const art = player.art;
    if (art) {
      const aw = art.naturalWidth, ah = art.naturalHeight, k = Math.max(2 * cr / aw, 2 * cr / ah);
      ctx.drawImage(art, cx - aw * k / 2, cy - ah * k / 2, aw * k, ah * k);
    } else {
      const lg = ctx.createLinearGradient(0, cy - cr, 0, cy + cr);
      lg.addColorStop(0, 'rgb(46,46,46)'); lg.addColorStop(1, 'rgb(15,15,15)');
      ctx.fillStyle = lg; ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = `${cr * 0.6}px -apple-system, system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♪', cx, cy);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = Math.max(1, cr * 2 * 0.006);
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.stroke();

    kinetic.frame(f.pos);
  }

  return { layer, resize, frame, titleSide: 'left', destroy() { layer.remove(); } };
}
