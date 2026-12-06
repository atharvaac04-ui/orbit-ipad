// Lyrics: LRCLIB (several smart searches) → plain lyrics timed automatically. Same logic as the Mac app.
import { emit, position, player } from './core.js';

export const lyrics = { lines: [], status: 'idle', key: '' };
export const isTimed = () => lyrics.status === 'synced' || lyrics.status === 'estimated';
const cache = new Map();

export function lyricPosition() { return position(); }

export function loadLyrics(t) {
  lyrics.key = t.id;
  if (cache.has(t.id)) { const c = cache.get(t.id); lyrics.lines = c.lines; lyrics.status = c.status; emit('lyrics'); return; }
  lyrics.lines = []; lyrics.status = 'loading'; emit('lyrics');
  fetchLyrics(t).then(r => {
    cache.set(t.id, r);
    if (cache.size > 40) cache.delete(cache.keys().next().value);
    if (lyrics.key !== t.id) return;
    lyrics.lines = r.lines; lyrics.status = r.status; emit('lyrics');
  }).catch(() => {
    if (lyrics.key !== t.id) return;
    lyrics.lines = []; lyrics.status = 'notFound'; emit('lyrics');
  });
}

export function setLyricsDirect(lines, status) { lyrics.lines = lines; lyrics.status = status; emit('lyrics'); }

// ---------- Matching helpers ----------
export function normalize(s) {
  return (s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export function titleVariants(name) {
  const out = [name];
  const add = s => { const v = s.trim(); if (v && !out.includes(v)) out.push(v); };
  let s = name.replace(/\s*[([](feat|ft|with|prod)\.?[^)\]]*[)\]]/gi, '');
  add(s);
  s = s.replace(/\s+-\s+.*$/, ''); add(s);
  s = s.replace(/\s*[([][^)\]]*[)\]]/g, ''); add(s);
  return out;
}
export function artistVariants(artist) {
  const parts = artist.split(/[,&]/).map(x => x.trim()).filter(Boolean);
  const out = [];
  if (parts[0]) out.push(parts[0]);
  if (!out.includes(artist)) out.push(artist);
  for (const p of parts.slice(1)) if (!out.includes(p)) out.push(p);
  return out;
}

async function request(path, params) {
  const url = 'https://lrclib.net' + path + '?' + new URLSearchParams(params).toString();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (r.status !== 200) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(timer); }
}

function score(obj, t) {
  let s = 0;
  const d = obj.duration || 0;
  if (Math.abs(d - t.duration) < 3) s += 2; else if (Math.abs(d - t.duration) < 10) s += 1; else if (d > 0) s -= 2;
  const name = normalize(obj.trackName);
  const want = normalize(titleVariants(t.name).at(-1));
  if (name && (name === want || name.startsWith(want) || want.startsWith(name))) s += 2;
  const artist = normalize(obj.artistName);
  if (artistVariants(t.artist).some(a => { const n = normalize(a); return n && artist.includes(n); })) s += 1;
  return s;
}
const synced = obj => {
  if (!obj?.syncedLyrics) return null;
  const p = parseLRC(obj.syncedLyrics);
  return p.length ? p : null;
};

async function fetchLyrics(t) {
  const titles = titleVariants(t.name), artists = artistVariants(t.artist);
  let plain = null;
  const exact = await request('/api/get', {
    track_name: t.name, artist_name: artists[0] || t.artist, album_name: t.album, duration: String(Math.round(t.duration)),
  });
  if (exact && !Array.isArray(exact)) {
    if (exact.instrumental === true) return { lines: [], status: 'instrumental' };
    const r = synced(exact);
    if (r) return { lines: r, status: 'synced' };
    plain = exact.plainLyrics || null;
  }
  const candidates = [], queries = [];
  for (const title of titles.slice(0, 3)) for (const artist of artists.slice(0, 2)) queries.push({ track_name: title, artist_name: artist });
  queries.push({ q: `${titles.at(-1)} ${artists[0] || ''}` });
  for (const q of queries) {
    const arr = await request('/api/search', q);
    if (Array.isArray(arr)) {
      candidates.push(...arr);
      if (candidates.some(c => score(c, t) >= 3 && synced(c))) break;
    }
  }
  const ranked = candidates.filter(c => score(c, t) >= 1).sort((a, b) => score(b, t) - score(a, t));
  const best = ranked.find(c => synced(c));
  if (best) return { lines: synced(best), status: 'synced' };
  if (ranked[0]?.instrumental === true) return { lines: [], status: 'instrumental' };
  if (!plain) plain = ranked.map(c => c.plainLyrics).find(p => p) || null;
  if (plain && t.duration > 20) {
    const est = estimate(plain, t.duration);
    if (est.length) return { lines: est, status: 'estimated' };
  }
  return { lines: [], status: 'notFound' };
}

export function estimate(plain, duration) {
  const lines = [];
  for (const raw of plain.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) { if (lines.length && lines.at(-1) !== '') lines.push(''); } else lines.push(l);
  }
  const weights = lines.map(l => l ? Math.max(3, syllables(l)) + 2 : 4);
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total) return [];
  const start = Math.min(18, duration * 0.08), end = duration * 0.95;
  let t = start;
  return lines.map((l, i) => { const o = { time: t, text: l }; t += (end - start) * weights[i] / total; return o; });
}

export function parseLRC(text) {
  const re = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const ms = [...raw.matchAll(re)];
    if (!ms.length) continue;
    const last = ms.at(-1);
    let lyric = raw.slice(last.index + last[0].length).trim();
    lyric = lyric.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
    for (const m of ms) out.push({ time: Number(m[1]) * 60 + Number(m[2].replace(':', '.')), text: lyric });
  }
  return out.sort((a, b) => a.time - b.time);
}

// ---------- Word timing (shared by Constellation, Messages and the kinetic lyrics) ----------
export function syllables(text) {
  let total = 0;
  for (const word of text.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean)) {
    let count = 0, prev = false;
    for (const ch of word) {
      const v = 'aeiouyáéíóúàèìòùäëïöüâêîôû'.includes(ch);
      if (v && !prev) count++;
      prev = v;
    }
    if (word.endsWith('e') && count > 1 && !word.endsWith('le')) count--;
    total += Math.max(1, count);
  }
  return Math.max(1, total);
}

export function timedWords(lines) {
  const out = [];
  lines.forEach((line, i) => {
    const ws = line.text.split(' ').filter(Boolean);
    if (!ws.length) return;
    const next = i + 1 < lines.length ? lines[i + 1].time : line.time + 6;
    const span = Math.max(0.3, Math.min(next, line.time + 8) - line.time);
    const syl = ws.map(syllables);
    const total = syl.reduce((a, b) => a + b, 0);
    const win = Math.min(span * 0.92, Math.max(0.35, total * 0.21));
    let before = 0;
    ws.forEach((w, k) => { out.push({ text: w, time: line.time + win * before / total, line: i }); before += syl[k]; });
  });
  return out;
}

// ---------- Kinetic chunks: long lines become several short ones ----------
let chunkKey = '';
export let chunks = [];
export function updateChunks() {
  const L = lyrics.lines;
  const k = `${lyrics.key}|${L.length}|${L[0]?.time ?? -1}|${L.at(-1)?.time ?? -1}`;
  if (k === chunkKey) return chunks;
  chunkKey = k;
  const timed = timedWords(L);
  const out = [];
  let i = 0;
  L.forEach((line, li) => {
    if (!line.text.trim()) { out.push({ time: line.time, words: [], times: [] }); return; }
    const ws = [];
    while (i < timed.length && timed[i].line < li) i++;
    while (i < timed.length && timed[i].line === li) ws.push(timed[i++]);
    if (!ws.length) return;
    const parts = ws.length <= 9 ? 1 : Math.ceil(ws.length / 7);
    const per = Math.ceil(ws.length / parts);
    for (let s = 0; s < ws.length; s += per) {
      const slice = ws.slice(s, s + per), t0 = slice[0].time;
      out.push({ time: t0, words: slice.map(w => w.text), times: slice.map(w => w.time - t0) });
    }
  });
  chunks = out;
  return chunks;
}
export function chunkIndex(pos) {
  let lo = 0, hi = chunks.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (chunks[mid].time <= pos) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}

export const MINOR = new Set(['a', 'an', 'the', 'i', "i'm", 'im', "i've", "i'll", "i'd", 'to', 'of', 'in', 'on', 'it', "it's", 'its',
  'is', 'and', 'or', 'for', 'my', 'me', 'you', "you're", 'we', 'be', 'so', 'at', 'by', 'oh', 'but', 'as',
  'if', 'your', 'do', 'no', 'up', 'that', 'with', 'just', 'this', 'was', 'are', 'am', 'he', 'she', 'they',
  'from', 'can', 'all', 'got', 'get', 'yeah', 'ooh', 'ah', 'into', 'our', 'his', 'her', 'what', 'when']);
export function isMinor(word) {
  const w = word.toLowerCase().replace(/’/g, "'").replace(/^[\p{P}]+|[\p{P}]+$/gu, '');
  return MINOR.has(w) || [...w].length <= 1;
}

export function subtitle() {
  const t = player.track;
  if (!t) return '';
  let s = t.artist.toUpperCase();
  if (lyrics.status === 'loading') s += '  ·  FINDING LYRICS';
  else if (lyrics.status === 'instrumental') s += '  ·  INSTRUMENTAL';
  else if (lyrics.status === 'notFound' || lyrics.status === 'unsynced') s += '  ·  NO SYNCED LYRICS';
  return s;
}
