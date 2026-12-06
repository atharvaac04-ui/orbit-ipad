// Screen-edge glow: two-colour light streaks chasing each other around the screen border,
// faster with the bass and flashing on big beats. Port of EdgeGlow.swift, with the border
// following the iPad's rounded screen corners.
import { blend, rgba, el } from '../core.js';
import { beats } from '../audio.js';

export function createEdgeGlow(root) {
  const canvas = el('canvas', 'edge-glow', root);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, radius = 18, per = 1;
  const st = { phase: 0, lastT: 0, flash: 0, beatsSeen: 0 };

  function resize(w, h) {
    W = w; H = h;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);       // it's soft light: no need for full resolution
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    radius = Math.min(w, h) > 700 ? 18 : 12;                  // iPad display corner radius
    per = 2 * (w + h) - 8 * radius + 2 * Math.PI * radius;
  }

  // Point on the rounded-rectangle border at fraction u (clockwise from the top-left after the corner).
  function point(u) {
    u = ((u % 1) + 1) % 1;
    let d = u * per;
    const r = radius, sw = W - 2 * r, sh = H - 2 * r, arc = Math.PI * r / 2;
    const segs = [
      ['l', r, 0, W - r, 0, sw], ['a', W - r, r, -Math.PI / 2, 0, arc],
      ['l', W, r, W, H - r, sh], ['a', W - r, H - r, 0, Math.PI / 2, arc],
      ['l', W - r, H, r, H, sw], ['a', r, H - r, Math.PI / 2, Math.PI, arc],
      ['l', 0, H - r, 0, r, sh], ['a', r, r, Math.PI, Math.PI * 1.5, arc],
    ];
    for (const s of segs) {
      const len = s[5];
      if (d <= len || s === segs[segs.length - 1]) {
        const f = len > 0 ? Math.min(1, d / len) : 0;
        if (s[0] === 'l') return [s[1] + (s[3] - s[1]) * f, s[2] + (s[4] - s[2]) * f];
        const a = s[3] + (s[4] - s[3]) * f;
        return [s[1] + Math.cos(a) * r, s[2] + Math.sin(a) * r];
      }
      d -= len;
    }
    return [0, 0];
  }

  function segment(a, b) {
    const n = Math.max(2, Math.ceil((b - a) * per / 10));
    ctx.beginPath();
    for (let i = 0; i <= n; i++) { const [x, y] = point(a + (b - a) * i / n); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
  }

  function frame(f) {
    const { t, playing, bass, pal } = f;
    const dt = st.lastT === 0 ? 0 : Math.min(0.1, Math.max(0, t - st.lastT));
    st.lastT = t;
    st.phase = (st.phase + ((playing ? 0.11 : 0.03) + bass * 0.22) * dt) % 1;
    if (beats.count !== st.beatsSeen) { st.beatsSeen = beats.count; if (beats.lastStrength > 0.6) st.flash = 1; }
    st.flash *= Math.exp(-dt * 5);
    const energy = (0.75 + 0.25 * bass + 0.35 * st.flash) * (playing ? 1 : 0.55);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const S = Math.max(0.6, W / 1440);
    const base = blend(pal.glow, pal.glow2, 0.5);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(0, 0, W, H, radius); else ctx.rect(0, 0, W, H);
    ctx.strokeStyle = rgba(base, 0.10 * energy); ctx.lineWidth = 40 * S; ctx.stroke();
    ctx.strokeStyle = rgba(base, 0.22 * energy); ctx.lineWidth = 8 * S; ctx.stroke();

    const tail = 0.2, pieces = 12;
    const layers = [[70, 0.07], [30, 0.2], [12, 0.55], [4, 1.0]];
    ctx.lineCap = 'round';
    for (const head of [st.phase, st.phase + 0.5]) {
      for (let n = 0; n < pieces; n++) {
        const a = head - tail * (n + 1) / pieces, b = head - tail * n / pieces;
        const fade = Math.pow(1 - n / pieces, 1.7);
        const col = blend(pal.glow, pal.glow2, n / 11);
        segment(a, b + 0.002);
        for (const [w, o] of layers) {
          ctx.strokeStyle = rgba(col, Math.min(1, o * fade * energy));
          ctx.lineWidth = w * S; ctx.stroke();
        }
      }
      segment(head - 0.012, head);
      ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, 0.55 * energy).toFixed(3)})`;
      ctx.lineWidth = 2.5 * S; ctx.stroke();
    }
  }

  return { canvas, resize, frame, show(v) { canvas.style.display = v ? '' : 'none'; } };
}
