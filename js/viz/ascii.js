// ASCII Art: the album cover redrawn as live, full-screen text art in the cover's own colours.
// Strokes follow the cover's shapes, a ring of light pulses from the brightest spot on every beat,
// the background wiggles and ripples with the bass, and on a song change the old cover scrambles
// away and the new one decodes in. No lyrics. Port of AsciiArt.swift (Metal → WebGL).
import { player, el } from '../core.js';
import { beats } from '../audio.js';

const CHARS = [' ', '.', '-', '|', '/', '\\', '=', '%', '#', '@', '0', '&', '8', '1', '+', '*', ':'];
const SPACE = 0, DOT = 1, DASH = 2, BAR = 3, SLASH = 4, BACKSLASH = 5, EQUALS = 6;
const BRIGHT = [7, 8, 9, 10, 11, 12];
const SCRAMBLE = [10, 13, 7, 14, 15, 6, 8];
const CELL_ASPECT = 1.8;
const PT_PER_COLUMN = 6.7;     // same character size as the Mac version (220 columns on a MacBook Air)

let seed = (Date.now() >>> 0) || 1;
const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
const pick = list => list[(rnd() * list.length) | 0];
const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

function gridSize(cols, rows, a) {
  const fillRows = Math.round(cols * a / CELL_ASPECT);
  if (fillRows >= rows) return [cols, fillRows];
  const fillCols = Math.round(rows * CELL_ASPECT / Math.max(0.05, a));
  return [Math.max(cols, fillCols), rows];
}

function blur(src, gc, gr, passes) {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < gr; y++) {
      const y0 = Math.max(0, y - 1), y1 = Math.min(gr - 1, y + 1);
      for (let x = 0; x < gc; x++) {
        const x0 = Math.max(0, x - 1), x1 = Math.min(gc - 1, x + 1);
        let s = 0, c = 0;
        for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { s += a[yy * gc + xx]; c++; }
        b[y * gc + x] = s / c;
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

/** Where the eye goes (the subject): local contrast + colour difference, weighted to the centre.
 *  (The Mac uses Apple Vision for this; browsers don't have it, so this is a lightweight stand-in.) */
function saliency(L, R, G, B, gc, gr) {
  const n = gc * gr;
  const Lm = blur(L, gc, gr, 10);
  const Rm = blur(R, gc, gr, 10), Gm = blur(G, gc, gr, 10), Bm = blur(B, gc, gr, 10);
  const out = new Float32Array(n);
  let mx = 1e-4;
  for (let y = 0; y < gr; y++) for (let x = 0; x < gc; x++) {
    const k = y * gc + x;
    const dc = Math.hypot(R[k] - Rm[k], G[k] - Gm[k], B[k] - Bm[k]) / 255;
    const v = Math.abs(L[k] - Lm[k]) * 1.5 + dc;
    const nx = x / gc - 0.5, ny = y / gr - 0.5;
    out[k] = v * Math.exp(-(nx * nx + ny * ny) * 3.2);
    if (out[k] > mx) mx = out[k];
  }
  const sm = blur(out, gc, gr, 3);
  let m2 = 1e-4; for (let k = 0; k < n; k++) if (sm[k] > m2) m2 = sm[k];
  for (let k = 0; k < n; k++) sm[k] /= m2;
  return sm;
}

function analyze(img, cols, rows) {
  const aspect = (img.naturalHeight || img.height) / Math.max(1, img.naturalWidth || img.width);
  const [gc, gr] = gridSize(cols, rows, aspect);
  if (gc <= 2 || gr <= 2) return null;
  const n = gc * gr, w = gc * 2, h = gr * 2;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x2 = cv.getContext('2d', { willReadFrequently: true });
  x2.fillStyle = '#000'; x2.fillRect(0, 0, w, h);
  x2.imageSmoothingQuality = 'high';
  x2.drawImage(img, 0, 0, w, h);
  let px;
  try { px = x2.getImageData(0, 0, w, h).data; } catch (e) { console.warn('Cover not readable', e); return null; }
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), L = new Float32Array(n);
  for (let y = 0; y < gr; y++) for (let x = 0; x < gc; x++) {
    let rs = 0, gs = 0, bs = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const o = ((y * 2 + j) * w + x * 2 + i) * 4; rs += px[o]; gs += px[o + 1]; bs += px[o + 2]; }
    const k = y * gc + x;
    R[k] = rs / 4; G[k] = gs / 4; B[k] = bs / 4;
    L[k] = (0.2126 * R[k] + 0.7152 * G[k] + 0.0722 * B[k]) / 255;
  }
  const Lb = blur(L, gc, gr, 1), Ls = blur(L, gc, gr, 6), Ll = blur(L, gc, gr, 4);
  let best = -1, lx = 0, ly = 0;
  for (let k = 0; k < n; k++) if (Ll[k] > best) { best = Ll[k]; lx = k % gc; ly = (k / gc) | 0; }
  const sal = blur(saliency(L, R, G, B, gc, gr), gc, gr, 2);

  const stroke = (gx, gy) => {
    let a = Math.atan2(gy, gx) * 180 / Math.PI + 90;
    a %= 180; if (a < 0) a += 180;
    if (a < 22.5 || a >= 157.5) return DASH;
    if (a < 67.5) return BACKSLASH;
    if (a < 112.5) return BAR;
    return SLASH;
  };
  const glyph = new Uint8Array(n), flow = new Float32Array(n);
  const cw = 5, ch = 5 * CELL_ASPECT;
  for (let y = 0; y < gr; y++) {
    const yu = Math.max(0, y - 1), yd = Math.min(gr - 1, y + 1), yN = y / Math.max(1, gr - 1);
    for (let x = 0; x < gc; x++) {
      const k = y * gc + x, xl = Math.max(0, x - 1), xr = Math.min(gc - 1, x + 1);
      const gx = (Lb[y * gc + xr] - Lb[y * gc + xl]) / (2 * cw), gy = (Lb[yd * gc + x] - Lb[yu * gc + x]) / (2 * ch);
      const m = Math.hypot(gx, gy) * 60;
      const sgx = (Ls[y * gc + xr] - Ls[y * gc + xl]) / (2 * cw), sgy = (Ls[yd * gc + x] - Ls[yu * gc + x]) / (2 * ch);
      const sm = Math.hypot(sgx, sgy) * 60;
      const flat = Math.max(0, 1 - m / 1.2), s = sal[k];
      flow[k] = flat * (1 - smoothstep(0.25, 0.6, s)) * (0.35 + 0.65 * smoothstep(0.3, 0.7, yN));
      const l = L[k];
      if (l < 0.015) glyph[k] = SPACE;
      else if (l < 0.05) glyph[k] = (x + y) % 2 === 1 ? DOT : SPACE;
      else if (l > 0.8) glyph[k] = BRIGHT[(x * 7 + y * 13) % BRIGHT.length];
      else if (m > 0.35) glyph[k] = stroke(gx, gy);
      else if (sm > 0.08) glyph[k] = stroke(sgx, sgy);
      else glyph[k] = (yN > 0.55 && s < 0.3) ? DASH : BAR;
    }
  }
  for (let k = 0; k < n; k++) {            // brighten, keeping each colour's hue
    const mx = Math.max(R[k], G[k], B[k], 1);
    const sc = Math.min(4, 255 * (0.42 + 0.58 * Math.sqrt(L[k])) / mx);
    R[k] *= sc; G[k] *= sc; B[k] *= sc;
  }
  const rowPhase = Float32Array.from({ length: gr }, () => rnd() * 6.283);
  return { gc, gr, R, G, B, lum: L, glyph, flow, lightX: lx, lightY: ly, rowPhase };
}

// ---------- WebGL ----------
const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision highp float;
uniform sampler2D data; uniform sampler2D atlas;
uniform vec2 cell; uniform vec2 pan; uniform vec2 dataSize; uniform vec2 atlasSize; uniform float H;
void main(){
  vec2 p = vec2(gl_FragCoord.x, H - gl_FragCoord.y) + pan * cell;
  vec2 c = floor(p / cell);
  if (c.x >= dataSize.x || c.y >= dataSize.y) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 d = texture2D(data, (c + 0.5) / dataSize);
  float g = floor(d.a * 255.0 + 0.5);
  if (g < 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 l = floor(mod(p, cell));
  vec2 ap = vec2(g * cell.x + l.x, l.y);
  float a = texture2D(atlas, (ap + 0.5) / atlasSize).r;
  gl_FragColor = vec4(d.rgb * a, 1.0);
}`;

export function createAscii(root) {
  const layer = el('div', 'viz-layer ascii', root);
  const canvas = el('canvas', 'viz-canvas', layer);
  const hud = el('div', 'ascii-hud', layer);
  const hudTL = el('div', 'tl', hud), hudTR = el('div', 'tr', hud), hudBL = el('div', 'bl', hud);
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  let prog = null, uni = {}, dataTex = null, atlasTex = null;
  let Wpx = 0, Hpx = 0, cw = 0, chh = 0, cols = 0, rows = 0, buf = null;

  if (gl) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog); gl.useProgram(prog);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const u of ['data', 'atlas', 'cell', 'pan', 'dataSize', 'atlasSize', 'H']) uni[u] = gl.getUniformLocation(prog, u);
    gl.uniform1i(uni.data, 0); gl.uniform1i(uni.atlas, 1);
    const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    dataTex = tex(); atlasTex = tex();
  }

  function makeAtlas() {
    const w = cw * CHARS.length, h = chh;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    const size = Math.min(cw / 0.62, chh * 0.78);
    x.font = `${size}px ui-monospace, Menlo, "SF Mono", monospace`;
    const m = x.measureText('M');
    const asc = m.fontBoundingBoxAscent || size * 0.78, desc = m.fontBoundingBoxDescent || size * 0.22;
    const baseline = h - ((h - (asc + desc)) / 2 + desc);
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    CHARS.forEach((s, i) => { if (!i) return; const lw = x.measureText(s).width; x.fillText(s, i * cw + (cw - lw) / 2, baseline); });
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c);
    gl.uniform2f(uni.atlasSize, w, h);
  }

  function resize(w, h) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    Wpx = Math.round(w * dpr); Hpx = Math.round(h * dpr);
    canvas.width = Wpx; canvas.height = Hpx; canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const columns = Math.max(100, Math.min(240, w / PT_PER_COLUMN));
    cw = Math.max(6, Math.round(Wpx / columns));
    chh = Math.round(cw * CELL_ASPECT);
    cols = Math.ceil(Wpx / cw); rows = Math.ceil(Hpx / chh);
    buf = new Uint8Array((cols + 1) * (rows + 1) * 4);
    const s = Math.max(0.85, Math.min(1.6, w / 1440));
    hud.style.fontSize = 12 * s + 'px';
    hud.style.padding = `${16 * s}px ${22 * s}px ${18 * s}px`;
    if (!gl) return;
    gl.viewport(0, 0, Wpx, Hpx);
    makeAtlas();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols + 1, rows + 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.uniform2f(uni.cell, cw, chh); gl.uniform2f(uni.dataSize, cols + 1, rows + 1); gl.uniform1f(uni.H, Hpx);
    eng.gridCols = -1;      // re-analyse at the new size
  }

  // ---------- Engine (port of AsciiEngine) ----------
  const eng = {
    cur: null, pending: null, artVer: -1, gen: 0, trStart: null, awaiting: false, p1: null, p2: null,
    gridCols: 0, gridRows: 0, lastT: 0, animT: 0, speed: 1, beatsSeen: 0, beatTimes: [], period: 0.55, beatIndex: 0,
    hud: { bpm: 0, bar: 1, beat: 1 },
  };
  const SCR_END = 0.75, DEC_END = 1.9;

  function makeNoise(w, h) {
    const n = w * h; eng.p1 = new Float32Array(n); eng.p2 = new Float32Array(n);
    for (let k = 0; k < n; k++) { const fx = (k % w) / Math.max(1, w); eng.p1[k] = rnd() * 0.3 + fx * 0.35; eng.p2[k] = 0.8 + rnd() * 0.5 + fx * 0.45; }
  }

  function trackBeats(t, playing) {
    if (beats.count === eng.beatsSeen) return;
    eng.beatsSeen = beats.count;
    if (!playing) return;
    eng.beatTimes.push(t);
    if (eng.beatTimes.length > 24) eng.beatTimes.splice(0, eng.beatTimes.length - 24);
    eng.beatIndex++;
    const gaps = [];
    for (let i = 1; i < eng.beatTimes.length; i++) {
      let d = eng.beatTimes[i] - eng.beatTimes[i - 1];
      if (!(d > 0.25 && d < 1.6)) continue;
      while (d < 0.4) d *= 2;
      while (d > 0.8) d /= 2;
      gaps.push(d);
    }
    let bpm = 0;
    if (gaps.length >= 4) { gaps.sort((a, b) => a - b); eng.period = gaps[gaps.length >> 1]; bpm = Math.round(60 / eng.period); }
    const ni = eng.beatIndex - 1;
    eng.hud = { bpm, bar: Math.floor(ni / 4) + 1, beat: ni % 4 + 1 };
  }

  function fill(t, playing, bassNow) {
    const w = cols + 1, h = rows + 1, o = buf;
    if (t - eng.lastT > 0.004) {
      const dt = eng.lastT === 0 ? 0 : Math.min(0.1, t - eng.lastT);
      eng.lastT = t;
      eng.speed += ((playing ? 1 : 0.18) - eng.speed) * Math.min(1, dt * 3);
      eng.animT += dt * eng.speed;
      trackBeats(t, playing);
    }
    if (cols !== eng.gridCols || rows !== eng.gridRows) {
      eng.gridCols = cols; eng.gridRows = rows; eng.cur = null; eng.pending = null; eng.artVer = -1; makeNoise(w, h);
    }
    const art = player.art;
    if (art && player.artVersion !== eng.artVer) {
      eng.artVer = player.artVersion;
      const gen = ++eng.gen;
      makeNoise(w, h);
      eng.trStart = eng.cur === null ? t - SCR_END : t;
      eng.awaiting = true; eng.pending = null; eng.beatIndex = 0; eng.beatTimes = []; eng.hud = { bpm: 0, bar: 1, beat: 1 };
      const c0 = cols, r0 = rows;
      setTimeout(() => { const cover = analyze(art, c0, r0); if (gen === eng.gen) eng.pending = cover; }, 0);
    }
    let e = 99;
    if (eng.trStart !== null) {
      e = t - eng.trStart;
      if (e >= SCR_END && eng.awaiting) {
        if (eng.pending) { eng.cur = eng.pending; eng.pending = null; eng.awaiting = false; }
        eng.trStart = t - SCR_END; e = SCR_END;
      }
      if (e > DEC_END) { eng.trStart = null; e = 99; }
    }
    const scrambling = e < SCR_END, decoding = !scrambling && e < DEC_END;
    const c = eng.cur;
    if (!c) {                                    // nothing yet: a faint field of drifting characters
      const density = art ? 0.22 : 0.025;
      for (let k = 0; k < w * h; k++) {
        const o4 = k * 4;
        if (rnd() < density) { const v = 40 + rnd() * 50; o[o4] = o[o4 + 1] = o[o4 + 2] = v; o[o4 + 3] = pick(SCRAMBLE); }
        else o[o4] = o[o4 + 1] = o[o4 + 2] = o[o4 + 3] = 0;
      }
      return [0, 0];
    }
    const rangeX = Math.max(0, c.gc - cols), rangeY = Math.max(0, c.gr - rows);
    const panX = rangeX * (0.5 + 0.5 * Math.sin(eng.animT * 2 * Math.PI / 97));
    const panY = rangeY * (0.5 + 0.5 * Math.sin(eng.animT * 2 * Math.PI / 71 + 1));
    const ix = Math.floor(panX), iy = Math.floor(panY);
    const since = beats.since(t);
    const kick = playing && since < 2 ? Math.exp(-since * 6) : 0;
    const ph = Math.min(1, since / eng.period);
    const ringOn = playing && since < eng.period * 1.2;
    const ringGain = Math.min(1.2, 0.6 + beats.lastStrength);
    const maxR = Math.sqrt(c.gc * c.gc + c.gr * c.gr * 3.24);
    const ringR = ph * maxR * 0.9;
    const bassMix = playing ? Math.min(1, 0.5 * kick + 0.7 * bassNow) : 0.1;
    const wigAmp = 1.2 + 2.2 * bassMix, aT = eng.animT;
    const shimmer = playing ? 0.004 : 0.0015;
    const p1 = eng.p1, p2 = eng.p2;
    for (let y = 0; y < h; y++) {
      const cy = Math.min(c.gr - 1, y + iy);
      const wig = Math.sin(aT * 1.7 + cy * 0.5 + c.rowPhase[cy]) * wigAmp;
      for (let x = 0; x < w; x++) {
        const cx = Math.min(c.gc - 1, x + ix);
        const k = cy * c.gc + cx, fw = c.flow[k];
        let sx = cx;
        if (fw > 0.02) sx = Math.min(c.gc - 1, Math.max(0, cx + Math.round(wig * fw)));
        const s = cy * c.gc + sx;
        let ch = c.glyph[s];
        const dx = cx - c.lightX, dy = (cy - c.lightY) * CELL_ASPECT;
        const dd = Math.sqrt(dx * dx + dy * dy);
        let ring = 0;
        if (ringOn) { const q = (dd - ringR) / 3.2; if (Math.abs(q) < 4) ring = Math.exp(-q * q) * (1 - ph) * ringGain; }
        let br = 0.85 + 0.15 * kick + ring * 0.9;
        if (fw > 0.02) br *= 1 + 0.28 * fw * Math.sin(dd * 0.32 - aT * 3.2);
        const o4 = (y * w + x) * 4;
        if (ch === SPACE) {
          if (ring > 0.35 && c.lum[s] > 0.02) ch = DOT;
          else { o[o4] = o[o4 + 1] = o[o4 + 2] = o[o4 + 3] = 0; continue; }
        }
        if (ring > 0.5 && c.lum[s] < 0.8 && ch !== DOT) ch = EQUALS;
        if (rnd() < shimmer) ch = pick(SCRAMBLE);
        const pi = y * w + x;
        if (scrambling) {
          if (e > p1[pi]) { ch = pick(SCRAMBLE); br *= Math.max(0.15, 1 - (e - p1[pi]) * 2.2); }
        } else if (decoding && e < p2[pi]) {
          ch = pick(SCRAMBLE); br *= 0.35 + 0.65 * Math.max(0, 1 - (p2[pi] - e) * 2);
        }
        o[o4] = Math.min(255, c.R[s] * br); o[o4 + 1] = Math.min(255, c.G[s] * br); o[o4 + 2] = Math.min(255, c.B[s] * br); o[o4 + 3] = ch;
      }
    }
    return [panX - ix, panY - iy];
  }

  let hudKey = '';
  function frame(f) {
    if (!gl || !buf) return;
    const pan = fill(f.t, f.playing, f.bass);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dataTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols + 1, rows + 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.uniform2f(uni.pan, pan[0], pan[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const tr = player.track, hd = eng.hud;
    const key = `${hd.bpm}|${hd.bar}|${hd.beat}|${tr?.id}`;
    if (key !== hudKey) {
      hudKey = key;
      hudTL.textContent = `${hd.bpm > 0 ? hd.bpm : '--'} bpm    bar ${hd.bar}    beat ${hd.beat}`;
      hudTR.textContent = (tr?.name || 'nothing playing').toUpperCase();
      hudBL.textContent = tr ? (tr.album ? `${tr.artist}    ${tr.album}` : tr.artist) : '';
    }
  }

  return { layer, resize, frame, titleSide: 'none', noGlow: true, noBackdrop: true, destroy() { layer.remove(); const ext = gl?.getExtension('WEBGL_lose_context'); ext?.loseContext(); } };
}
