// Constellation: lyrics land word by word as gold sparkle stars joined by lines; a comet marks
// the current word; older words shrink into small labels. Port of Constellation.swift.
import { player, rng, hashString, easeOut3, fitCanvas, el, rgba } from '../core.js';
import { lyrics, isTimed, timedWords, titleVariants, artistVariants, normalize, isMinor } from '../lyrics.js';
import { beats } from '../audio.js';

const GOLD = [0.86, 0.73, 0.48];
const MAX_PER_GROUP = 16, GROUP_SPACING = 1600, HALF_W = 470, HALF_H = 210;
const FONT = 'ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif';

function metadataWords(t) {
  if (!t) return [];
  const title = titleVariants(t.name).at(-1) || t.name;
  let out = title.split(' ').filter(Boolean);
  out = out.concat((artistVariants(t.artist)[0] || t.artist).split(' ').filter(Boolean));
  if (normalize(t.album) !== normalize(title)) out = out.concat(t.album.split(' ').filter(Boolean).slice(0, 4));
  return out.slice(0, 12);
}

function tokens(lines, meta) {
  const ws = timedWords(lines);
  const toks = [];
  for (const w of ws) {
    const cur = toks.at(-1);
    if (cur && cur.line === w.line && cur.count < 3 && w.time - cur.last < 0.22) {
      cur.text += ' ' + w.text; cur.last = w.time; cur.count++;
    } else toks.push({ text: w.text, time: w.time, last: w.time, count: 1, line: w.line });
  }
  const groups = [];
  if (toks.length && toks[0].time > 3 && meta.length) {
    const n = Math.min(meta.length, 10);
    const step = Math.min(0.55, (toks[0].time - 1.2) / n);
    groups.push(Array.from({ length: n }, (_, i) => [meta[i], 0.4 + i * step]));
  }
  let cur = [], lastTime = -Infinity;
  for (const t of toks) {
    if (cur.length && (cur.length >= MAX_PER_GROUP || t.time - lastTime > 3.5)) { groups.push(cur); cur = []; }
    cur.push([t.text, t.time]); lastTime = t.last;
  }
  if (cur.length) groups.push(cur);
  return groups;
}

function nextPoint(pts, wordLength, r) {
  const prev = pts.at(-1);
  if (!prev) return { x: -HALF_W * r.range(0.55, 0.8), y: HALF_H * r.range(-0.5, 0.5) };
  let best = prev, bestScore = -Infinity;
  for (let i = 0; i < 24; i++) {
    const ang = r.range(-Math.PI, Math.PI);
    const len = r.range(125, 195) * (1 + Math.min(wordLength, 12) * 0.02);
    const p = { x: prev.x + Math.cos(ang) * len, y: prev.y + Math.sin(ang) * len };
    let minD = Infinity;
    for (const q of pts) minD = Math.min(minD, Math.hypot(p.x - q.x, p.y - q.y));
    const e = (p.x / HALF_W) ** 2 + (p.y / HALF_H) ** 2;
    const score = Math.min(minD, 230) - Math.max(0, e - 1) * 420 + (p.x - prev.x) * 0.12 + r.range(0, 18);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

function labelSide(p, text, stars, labels) {
  const w = text.length * 11.5 + 8, h = 26;
  const rects = [{ x: p.x + 11, y: p.y - h, w, h }, { x: p.x + 11, y: p.y + 4, w, h },
    { x: p.x - 11 - w, y: p.y - h, w, h }, { x: p.x - 11 - w, y: p.y + 4, w, h }];
  const contains = (r, s) => s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h;
  const inter = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  let bestSide = 0, bestCost = Infinity;
  rects.forEach((r, side) => {
    const g = { x: r.x - 6, y: r.y - 6, w: r.w + 12, h: r.h + 12 };
    let cost = side;
    for (const s of stars) if (s !== p && contains(g, s)) cost += 10;
    for (const l of labels) if (inter(l, g)) cost += 10;
    if (cost < bestCost) { bestCost = cost; bestSide = side; }
  });
  return [bestSide, rects[bestSide]];
}

/** The song's constellations (cached per song). Without timed lyrics, stars land on the beat. */
const model = {
  words: [], groups: [], live: false, key: '', vocab: [], seenBeats: 0, liveRng: rng(99), livePts: [],
  update() {
    const t = player.track, id = t?.id || 'none', L = lyrics.lines, timed = isTimed();
    const k = `${id}|${timed}|${L.length}|${L[0]?.time ?? -1}|${L.at(-1)?.time ?? -1}`;
    if (k === this.key) return;
    this.key = k;
    const meta = metadataWords(t);
    if (timed && L.length) { this.live = false; this.build(tokens(L, meta), hashString(id)); }
    else {
      this.live = true; this.words = []; this.groups = []; this.vocab = meta;
      this.seenBeats = beats.count; this.liveRng = rng(hashString(id)); this.livePts = [];
    }
  },
  build(timed, seed) {
    const words = [], groups = [];
    const allTimes = timed.flatMap(g => g.map(x => x[1]));
    let flat = 0;
    timed.forEach((list, g) => {
      const r = rng((seed ^ Math.imul(g + 1, 0x9E3779B9)) >>> 0);
      const pts = [];
      for (const item of list) pts.push(nextPoint(pts, item[0].length, r));
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const mid = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      const offset = { x: g * GROUP_SPACING, y: g % 2 === 0 ? 0 : 140 };
      const first = words.length;
      const placed = [];
      const local = pts.map(p => ({ x: p.x - mid.x, y: p.y - mid.y }));
      list.forEach((item, k) => {
        const p = { x: local[k].x + offset.x, y: local[k].y + offset.y };
        let link = null;
        if (k >= 3 && r() < 0.3) {
          let bj = -1, bd = Infinity;
          for (let j = 0; j < k - 1; j++) { const d = Math.hypot(local[j].x - local[k].x, local[j].y - local[k].y); if (d < bd) { bd = d; bj = j; } }
          if (bj >= 0 && bd < 260) link = first + bj;
        }
        const [side, rect] = labelSide(local[k], item[0], local, placed);
        placed.push(rect);
        const gap = flat + 1 < allTimes.length ? allTimes[flat + 1] - item[1] : 1;
        words.push({ text: item[0], time: item[1], group: g, pos: p, link, minor: isMinor(item[0]), labelSide: side, anim: Math.max(0.08, Math.min(0.3, gap * 0.7)) });
        flat++;
      });
      groups.push({ first, last: words.length - 1, center: offset, w: Math.max(200, maxX - minX), h: Math.max(120, maxY - minY) });
    });
    this.words = words; this.groups = groups;
  },
  feedBeats(t) {
    if (!this.live || beats.count === this.seenBeats) return;
    this.seenBeats = beats.count;
    const per = 12, i = this.words.length, g = Math.floor(i / per), k = i % per;
    if (k === 0) this.livePts = [];
    let text = '';
    if (i < this.vocab.length) text = this.vocab[i];
    else if (this.vocab.length && i % 4 === 0) text = this.vocab[(i / 4) % this.vocab.length];
    const p = nextPoint(this.livePts, text.length, this.liveRng);
    this.livePts.push(p);
    const offset = { x: g * GROUP_SPACING, y: g % 2 === 0 ? 0 : 140 };
    if (k === 0) this.groups.push({ first: i, last: i, center: offset, w: HALF_W * 2, h: HALF_H * 2 });
    else this.groups.at(-1).last = i;
    this.words.push({ text, time: t, group: g, pos: { x: p.x + offset.x, y: p.y + offset.y }, link: null, minor: !text || isMinor(text), labelSide: 0, anim: 0.25 });
    if (this.words.length > per * 40) this.key = '';
  },
  lastIndex(t) {
    let lo = 0, hi = this.words.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (this.words[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans;
  },
};

function sparkle(ctx, cx, cy, r) {
  const k = r * 0.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + k, cy - k, cx + r, cy);
  ctx.quadraticCurveTo(cx + k, cy + k, cx, cy + r);
  ctx.quadraticCurveTo(cx - k, cy + k, cx - r, cy);
  ctx.quadraticCurveTo(cx - k, cy - k, cx, cy - r);
  ctx.closePath();
}

export function createConstellation(root) {
  const layer = el('div', 'viz-layer', root);
  const canvas = el('canvas', 'viz-canvas', layer);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, sky = [];
  const scene = { center: { x: 0, y: 0 }, scale: 1, lastT: 0, init: false, beatsSeen: 0, lastShooting: -100, shooting: [] };

  function resize(w, h) {
    W = w; H = h; dpr = fitCanvas(canvas, w, h);
    const r = rng(0x5EED);
    sky = Array.from({ length: 70 }, (_, i) => ({ x: r(), y: r(), r: r.range(0.6, 1.6), sp: r.range(0.6, 1.8), i }));
  }

  function frame(f) {
    model.update();
    const { t } = f;
    model.feedBeats(t);
    const pos = model.live ? t : f.pos;
    const li = model.lastIndex(pos);
    const S = W / 1440;
    if (li >= 0) {
      const g = model.groups[model.words[li].group];
      const fit = Math.min(1.05, Math.min(W * 0.74 / (g.w * S + 1), H * 0.5 / (g.h * S + 1)));
      const dt = scene.init ? Math.min(0.1, Math.max(0, t - scene.lastT)) : 1;
      const k = 1 - Math.exp(-3.2 * dt);
      if (!scene.init) { scene.center = { ...g.center }; scene.scale = fit; scene.init = true; }
      else {
        scene.center.x += (g.center.x - scene.center.x) * k;
        scene.center.y += (g.center.y - scene.center.y) * k;
        scene.scale += (fit - scene.scale) * k;
      }
    }
    scene.lastT = t;
    if (beats.count !== scene.beatsSeen) {
      scene.beatsSeen = beats.count;
      if (beats.lastStrength > 0.78 && t - scene.lastShooting > 5 && f.playing) {
        scene.lastShooting = t;
        scene.shooting.push({ start: t, from: { x: 0.15 + Math.random() * 0.7, y: 0.05 + Math.random() * 0.2 }, angle: (0.35 + Math.random() * 0.25) * (Math.random() < 0.5 ? 1 : -1) + Math.PI / 2 });
      }
    }
    scene.shooting = scene.shooting.filter(s => t - s.start <= 1.2);
    const marker = f.pal.glow;           // album colours, like the Mac default
    draw(t, pos, li, f.bass, marker, S);
  }

  function draw(t, pos, li, bass, marker, S) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sc = Math.max(0.7, W / 1440);
    for (const s of sky) {                                    // twinkling sky
      const tw = 0.25 + 0.25 * Math.sin(t * s.sp + s.i);
      ctx.fillStyle = `rgba(255,255,255,${(tw * 0.5).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r * sc, 0, Math.PI * 2); ctx.fill();
    }
    for (const s of scene.shooting) shootingStar(s, t, S);
    if (li < 0 || li >= model.words.length) return;
    const words = model.words, gi = words[li].group, group = model.groups[gi];
    const Z = S * scene.scale;
    const ox = W / 2, oy = H * 0.5;
    const screen = p => ({ x: ox + (p.x - scene.center.x) * Z, y: oy + (p.y - scene.center.y) * Z });
    const sinceGroup = pos - words[group.first].time;
    const spots = [{ x: W * 0.16, y: H * 0.2 }, { x: W * 0.84, y: H * 0.8 }];
    for (let back = 1; back <= 2; back++) {
      if (gi - back < 0) continue;
      ctx.globalAlpha = 0.16 * (back === 1 ? Math.min(1, sinceGroup / 1) : 1);
      faint(words, model.groups[gi - back], spots[back - 1], S * 0.3);
    }
    if (gi > 0 && sinceGroup < 1) {
      const prev = model.groups[gi - 1];
      ctx.globalAlpha = Math.max(0, 1 - sinceGroup);
      drawGroup(words, prev.first, prev.last, -1, pos, t, 0, marker, Z, screen);
    }
    ctx.globalAlpha = 1;
    drawGroup(words, group.first, li, li, pos, t, bass, marker, Z, screen);
    ctx.globalAlpha = 1;
  }

  function shootingStar(s, t, S) {
    const age = t - s.start, p = easeOut3(age / 0.9), fade = Math.max(0, 1 - age / 1.2);
    const start = { x: s.from.x * W, y: s.from.y * H }, travel = W * 0.45 * p;
    const head = { x: start.x + Math.cos(s.angle) * travel, y: start.y + Math.sin(s.angle) * travel * 0.45 };
    const tl = 160 * S;
    const tail = { x: head.x - Math.cos(s.angle) * tl, y: head.y - Math.sin(s.angle) * tl * 0.45 };
    const g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${0.85 * fade})`);
    ctx.strokeStyle = g; ctx.lineWidth = 2 * S; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${fade})`; sparkle(ctx, head.x, head.y, 5 * S); ctx.fill();
  }

  function faint(words, group, spot, Z) {
    const p = w => ({ x: spot.x + (w.pos.x - group.center.x) * Z, y: spot.y + (w.pos.y - group.center.y) * Z });
    ctx.strokeStyle = rgba(GOLD); ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = group.first; i <= group.last; i++) { const q = p(words[i]); if (i === group.first) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y); }
    ctx.stroke();
    ctx.fillStyle = rgba(GOLD);
    for (let i = group.first; i <= group.last; i++) { const q = p(words[i]); sparkle(ctx, q.x, q.y, 4); ctx.fill(); }
  }

  function drawGroup(words, lo, hi, newest, pos, t, bass, marker, Z, screen) {
    const base = ctx.globalAlpha;
    // 1. Lines, each drawing itself out as its star lands
    ctx.lineCap = 'butt';
    for (let i = lo + 1; i <= hi; i++) {
      const grow = easeOut3((pos - words[i].time) / words[i].anim);
      const a = screen(words[i - 1].pos), b = screen(words[i].pos);
      ctx.strokeStyle = rgba(GOLD, 0.38); ctx.lineWidth = Math.max(0.7, 1.1 * Z);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * grow, a.y + (b.y - a.y) * grow); ctx.stroke();
      const l = words[i].link;
      if (l != null && l >= lo && l <= hi) {
        const c = screen(words[l].pos);
        ctx.strokeStyle = rgba(GOLD, 0.22); ctx.lineWidth = Math.max(0.6, 0.9 * Z);
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + (c.x - b.x) * grow, b.y + (c.y - b.y) * grow); ctx.stroke();
      }
    }
    // 2. Stars
    for (let i = lo; i <= hi; i++) {
      if (i === newest) continue;
      const p = screen(words[i].pos);
      const tw = 0.7 + 0.3 * Math.sin(t * 2.1 + i * 1.7);
      ctx.fillStyle = rgba(GOLD, 0.9 * tw); sparkle(ctx, p.x, p.y, 8.5 * Z); ctx.fill();
    }
    // 3. The comet shoots from the previous star to the newest one
    if (newest >= 0) {
      const w = words[newest], target = screen(w.pos);
      const travel = easeOut3((pos - w.time) / w.anim);
      let head = target;
      if (newest > lo && travel < 1) {
        const from = screen(words[newest - 1].pos);
        head = { x: from.x + (target.x - from.x) * travel, y: from.y + (target.y - from.y) * travel };
        const g = ctx.createLinearGradient(from.x, from.y, head.x, head.y);
        g.addColorStop(0, rgba(marker, 0)); g.addColorStop(1, rgba(marker, 0.9));
        ctx.strokeStyle = g; ctx.lineWidth = 2.2 * Z; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(head.x, head.y); ctx.stroke();
      }
      const pulse = 1 + bass * 0.45, gr = 26 * Z * pulse;
      const rg = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, gr);
      rg.addColorStop(0, rgba(marker, 0.55)); rg.addColorStop(1, rgba(marker, 0));
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(head.x, head.y, gr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(marker); sparkle(ctx, head.x, head.y, 12 * Z * pulse); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; sparkle(ctx, head.x, head.y, 4 * Z); ctx.fill();
    }
    // 4. Words: the newest is big and bold, older ones shrink into small labels
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    for (let i = lo; i <= hi; i++) {
      const w = words[i];
      if (!w.text) continue;
      const appear = easeOut3((pos - w.time) / w.anim);
      if (appear <= 0) continue;
      const shrinkDur = i + 1 < words.length ? Math.max(0.12, Math.min(0.45, words[i + 1].anim * 1.4)) : 0.45;
      const shrink = i === newest ? 0 : (i + 1 < words.length ? easeOut3((pos - words[i + 1].time) / shrinkDur) : 1);
      const phrase = w.text.includes(' ');
      const big = (w.minor ? 48 : (phrase ? 54 : 66)) * Z, small = 20 * Z;
      const fs = Math.max(4, (big + (small - big) * shrink) * (0.85 + 0.15 * appear));
      ctx.font = `700 ${fs}px ${FONT}`;
      const mw = ctx.measureText(w.text).width, mh = fs * 1.19;
      const p = screen(w.pos);
      const bigO = { x: p.x - mw / 2, y: p.y - 14 * Z - mh };
      let smallO;
      switch (w.labelSide) {
        case 1: smallO = { x: p.x + 11 * Z, y: p.y + 4 * Z }; break;
        case 2: smallO = { x: p.x - 11 * Z - mw, y: p.y - mh + 2 * Z }; break;
        case 3: smallO = { x: p.x - 11 * Z - mw, y: p.y + 4 * Z }; break;
        default: smallO = { x: p.x + 11 * Z, y: p.y - mh + 2 * Z };
      }
      const o = { x: bigO.x + (smallO.x - bigO.x) * shrink, y: bigO.y + (smallO.y - bigO.y) * shrink };
      ctx.globalAlpha = base * appear * (0.78 + 0.22 * (1 - shrink));
      ctx.fillStyle = rgba(GOLD);
      if (i === newest) { ctx.shadowColor = rgba(GOLD, 0.55); ctx.shadowBlur = 14 * Z * dpr; }
      ctx.fillText(w.text, o.x, o.y + fs * 0.1);
      ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    }
    ctx.globalAlpha = base;
  }

  return { layer, resize, frame, titleSide: 'left', destroy() { layer.remove(); } };
}
