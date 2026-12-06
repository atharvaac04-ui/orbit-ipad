// Messages: the song as an iMessage-style conversation. Lyric lines arrive as chat bubbles,
// alternating sides, words typing in as they're sung, a "typing…" bubble in the pauses.
// Port of Messages.swift.
import { player, settings, blend, rgba, luminance, el } from '../core.js';
import { lyrics, isTimed, timedWords } from '../lyrics.js';
import { beats } from '../audio.js';

const NOTE_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em"><path fill="currentColor" d="M19 3v12.6a3.4 3.4 0 1 1-2-3.1V7.2l-8 1.9v8.5a3.4 3.4 0 1 1-2-3.1V5.6z"/></svg>';
const PIN_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em"><path fill="currentColor" d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4.2A2.8 2.8 0 1 0 12 11.8 2.8 2.8 0 0 0 12 6.2z"/></svg>';

function featured(title) {
  const m = title.match(/[([](?:feat|ft|with)\.?\s+([^)\]]+)[)\]]/i);
  return m ? m[1].trim() : null;
}

/** Timed lyrics → chat messages (cached per song). */
const model = {
  key: '', messages: [], song: 0,
  update() {
    const t = player.track, L = lyrics.lines, timed = isTimed();
    const k = `${t?.id || 'none'}|${timed}|${L.length}|${L[0]?.time ?? -1}|${lyrics.status}`;
    if (k === this.key) return;
    this.key = k; this.song++;
    const out = [];
    const add = (kind, side, start, words, times, rich = false) => out.push({ id: out.length, kind, side, start, words, times, rich });
    if (!t) { this.messages = []; return; }
    add('card', 0, 0, [], []);
    const feat = featured(t.name);
    if (feat) add('chip', 0, 0.5, ['feat.', feat], [0.5, 0.5]);
    if (!timed || !L.length) {
      const note = lyrics.status === 'loading' ? 'Looking for the lyrics…'
        : lyrics.status === 'instrumental' ? 'Instrumental — just vibes 🎧' : 'No synced lyrics for this one 🎧';
      const ws = note.split(' ');
      add('note', 1, 1, ws, ws.map((_, i) => 1 + i * 0.12));
      this.messages = out; return;
    }
    const tw = timedWords(L);
    let i = 0, side = 1, leftCount = 0;
    for (let li = 0; li < L.length; li++) {
      const ws = [];
      while (i < tw.length && tw[i].line < li) i++;
      while (i < tw.length && tw[i].line === li) ws.push(tw[i++]);
      if (!ws.length) continue;
      const span = Math.max(0.3, ws.at(-1).time - ws[0].time);
      const maxPer = ws.length / span > 3.2 ? 5 : 9;
      const parts = Math.ceil(ws.length / maxPer);
      const per = Math.ceil(ws.length / Math.max(1, parts));
      for (let s = 0; s < ws.length; s += per) {
        const slice = ws.slice(s, s + per);
        let rich = false;
        if (side === 0) { leftCount++; rich = leftCount % 5 === 2; }
        add('text', side, slice[0].time, slice.map(w => w.text), slice.map(w => w.time), rich);
      }
      side = 1 - side;
    }
    this.messages = out;
  },
};

function colors(scheme, pal) {
  if (scheme === 1) {
    const main = pal.glow;
    return {
      them: rgba(blend(pal.glow2, [0, 0, 0], 0.72)), themText: rgba(pal.bar),
      you: rgba(main), youText: luminance(main) > 0.62 ? '#000' : '#fff', meta: rgba(pal.bar, 0.6),
      youRGB: main, themRGB: blend(pal.glow2, [0, 0, 0], 0.72),
    };
  }
  return {
    them: 'rgb(59,59,61)', themText: '#fff', you: 'rgb(10,133,255)', youText: '#fff', meta: 'rgba(255,255,255,0.5)',
    youRGB: [0.04, 0.52, 1], themRGB: [0.23, 0.23, 0.24],
  };
}

export function createMessages(root) {
  const layer = el('div', 'viz-layer', root);
  const wrap = el('div', 'm-wrap', layer);
  const list = el('div', 'm-list', wrap);
  const typingRow = el('div', 'm-typing', list);
  const typingBubble = el('div', 'm-typing-bubble', typingRow);
  const dots = [0, 1, 2].map(() => el('span', 'm-dot', typingBubble));
  let W = 0, H = 0, S = 1, colW = 400;
  const rows = new Map();   // key → { el, bubble, textEl, words, tail, receiptEl }
  let lastSong = -1, typingSide = null, schemeKey = '';

  function resize(w, h) {
    W = w; H = h;
    const portrait = h > w;
    S = portrait ? Math.max(0.7, w / 1000) : Math.max(0.6, w / 1440);
    colW = portrait ? w * 0.84 : Math.min(w * 0.46, 760 * S);
    Object.assign(wrap.style, { left: (w - colW) / 2 + 'px', width: colW + 'px', top: h * 0.12 + 'px', height: h * 0.74 + 'px' });
    list.style.gap = 6 * S + 'px';
    typingBubble.style.padding = `${13 * S}px ${16 * S}px`;
    typingBubble.style.gap = 10 * S * 0.6 + 'px';
    dots.forEach(d => { d.style.width = d.style.height = 10 * S + 'px'; });
    clearRows();
  }

  function clearRows() { rows.forEach(r => r.el.remove()); rows.clear(); schemeKey = ''; }

  function buildRow(m, c) {
    const right = m.side === 1;
    const row = el('div', 'm-row ' + (right ? 'right' : 'left'));
    const hrow = el('div', 'm-hrow', row);
    hrow.style[right ? 'paddingLeft' : 'paddingRight'] = colW * 0.18 + 'px';
    const bw = el('div', 'm-bwrap', hrow);
    const fill = right ? c.you : c.them, ink = right ? c.youText : c.themText;
    const bubble = el('div', 'm-bubble', bw);
    bubble.style.background = fill; bubble.style.color = ink;
    bubble.style.borderRadius = 22 * S + 'px';
    const r = { el: row, bubble, bw, words: -1, tail: null, receiptEl: null, side: m.side, fill, rgb: right ? c.youRGB : c.themRGB };
    const tr = player.track || {};
    if (m.kind === 'card') {
      bubble.classList.add('m-card');
      Object.assign(bubble.style, { padding: 12 * S + 'px', gap: 14 * S + 'px' });
      const img = el('div', 'm-card-art', bubble);
      Object.assign(img.style, { width: 74 * S + 'px', height: 74 * S + 'px', borderRadius: 12 * S + 'px' });
      if (tr.artUrl) img.style.backgroundImage = `url("${tr.artUrl}")`;
      const col = el('div', 'm-card-text', bubble);
      col.style.maxWidth = colW * 0.5 + 'px'; col.style.gap = 3 * S + 'px';
      const a = el('div', 'm-card-title', col); a.textContent = tr.name || ''; a.style.fontSize = 19 * S + 'px';
      const b = el('div', 'm-card-artist', col); b.textContent = tr.artist || ''; b.style.fontSize = 15 * S + 'px';
      const d = el('div', 'm-card-album', col); d.innerHTML = NOTE_SVG; d.style.fontSize = 12 * S + 'px'; d.style.gap = 5 * S + 'px';
      const sp = el('span', '', d); sp.textContent = tr.album || '';
    } else if (m.kind === 'chip') {
      bubble.classList.add('chip');
      Object.assign(bubble.style, { padding: `${8 * S}px ${14 * S}px`, fontSize: 15 * S + 'px', borderRadius: '999px' });
      r.textEl = bubble;
    } else {
      if (m.rich && tr.artUrl) {
        const strip = el('div', 'm-strip', bubble);
        strip.style.height = 38 * S + 'px';
        strip.style.backgroundImage = `linear-gradient(to bottom, transparent, ${fill}), url("${tr.artUrl}")`;
      }
      const inner = el('div', 'm-inner', bubble);
      inner.style.padding = `${11 * S}px ${17 * S}px`; inner.style.gap = 4 * S + 'px';
      r.textEl = el('div', 'm-text', inner);
      r.textEl.style.fontSize = 24 * S + 'px';
      if (m.rich) {
        const det = el('div', 'm-details', inner);
        det.innerHTML = PIN_SVG;
        const sp = el('span', '', det); sp.textContent = `${tr.album || ''} · ${tr.artist || ''}`;
        Object.assign(det.style, { fontSize: 12 * S + 'px', gap: 5 * S + 'px', opacity: 0.65 });
      }
      const tail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      tail.setAttribute('viewBox', '0 0 16 16');
      tail.classList.add('m-tail');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', right ? 'M0 0Q0 16 16 16Q7.2 16 0 7.2Z' : 'M16 0Q16 16 0 16Q8.8 16 16 7.2Z');
      path.setAttribute('fill', fill);
      tail.appendChild(path);
      Object.assign(tail.style, { width: 16 * S + 'px', height: 16 * S + 'px', bottom: -1 * S + 'px', [right ? 'right' : 'left']: -6 * S + 'px' });
      bw.appendChild(tail);
      r.tail = tail;
    }
    const rec = el('div', 'm-receipt', row);
    Object.assign(rec.style, { fontSize: 12 * S + 'px', color: c.meta, paddingRight: 6 * S + 'px', marginTop: 3 * S + 'px' });
    r.receiptEl = rec;
    // Pop in from the bubble's bottom corner
    bw.style.transformOrigin = right ? '100% 100%' : '0% 100%';
    bw.classList.add('m-enter');
    requestAnimationFrame(() => requestAnimationFrame(() => bw.classList.remove('m-enter')));
    return r;
  }

  function frame(f) {
    model.update();
    const c = colors(settings.chatScheme, f.pal);
    const sk = `${settings.chatScheme}|${c.you}|${c.them}`;
    if (model.song !== lastSong || sk !== schemeKey) { clearRows(); lastSong = model.song; schemeKey = sk; }
    const pos = isTimed() ? f.pos : f.pos;
    const all = model.messages;
    const shown = all.filter(m => m.start <= pos);
    const recent = shown.slice(-9);
    const lastYou = [...recent].reverse().find(m => m.side === 1 && m.kind !== 'card')?.id;

    // Which rows are new / gone → animate everything else sliding up (FLIP).
    const keys = new Set(recent.map(m => `${model.song}:${m.id}`));
    let changed = false;
    for (const k of [...rows.keys()]) if (!keys.has(k)) { changed = true; }
    for (const k of keys) if (!rows.has(k)) changed = true;
    let before = null;
    if (changed) { before = new Map(); rows.forEach((r, k) => before.set(k, r.el.getBoundingClientRect().top)); }
    for (const k of [...rows.keys()]) if (!keys.has(k)) { rows.get(k).el.remove(); rows.delete(k); }

    recent.forEach((m, k) => {
      const key = `${model.song}:${m.id}`;
      let r = rows.get(key);
      if (!r) { r = buildRow(m, c); rows.set(key, r); list.insertBefore(r.el, typingRow); }
      const typed = m.kind === 'card' ? 0 : Math.max(1, m.times.filter(x => x <= pos).length);
      if (r.textEl && typed !== r.words) { r.words = typed; r.textEl.textContent = m.words.slice(0, typed).join(' '); }
      const nextSide = k + 1 < recent.length ? recent[k + 1].side : -1;
      const tail = nextSide !== m.side && m.kind !== 'card';
      if (r.tail) r.tail.style.display = tail ? '' : 'none';
      r.bubble.style.boxShadow = tail ? `0 0 ${36 * S}px ${rgba(r.rgb, 0.25 + 0.3 * f.bass)}` : 'none';
      let receipt = '';
      if (m.id === lastYou) receipt = k === recent.length - 1 ? 'Delivered' : 'Read ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (r.receiptEl.textContent !== receipt) { r.receiptEl.textContent = receipt; r.receiptEl.style.display = receipt ? '' : 'none'; }
    });

    // "Typing…" during a pause before the next bubble, dots bouncing on the beat
    let typing = null;
    const next = all.find(m => m.start > pos);
    if (next && f.playing) {
      const lastWord = shown.at(-1)?.times.at(-1) ?? -10;
      if (next.start - pos < 2.2 && pos - lastWord > 0.6) typing = next.side;
    }
    if (typing !== typingSide) {
      if (typing !== null) {
        typingRow.className = 'm-typing ' + (typing === 1 ? 'right' : 'left');
        typingBubble.style.background = typing === 1 ? c.you : c.them;
      }
      typingRow.classList.toggle('on', typing !== null);
      typingSide = typing;
      changed = true;
    }
    if (typing !== null) {
      const punch = Math.exp(-beats.since(f.t) * 6) * (f.playing ? 1 : 0);
      const col = typing === 1 ? c.youText : c.themText;
      dots.forEach((d, i) => {
        const wave = Math.max(0, Math.sin(f.t * 7 - i * 0.9));
        d.style.background = col;
        d.style.opacity = (0.45 + 0.55 * wave).toFixed(3);
        d.style.transform = `translateY(${(-wave * (0.35 + punch * 0.5) * 10 * S).toFixed(1)}px)`;
      });
    }

    if (before) {
      rows.forEach((r, k) => {
        if (!before.has(k)) return;
        const dy = before.get(k) - r.el.getBoundingClientRect().top;
        if (Math.abs(dy) < 0.5) return;
        r.el.style.transition = 'none';
        r.el.style.transform = `translateY(${dy}px)`;
        requestAnimationFrame(() => {
          r.el.style.transition = 'transform 380ms cubic-bezier(.25,1.15,.5,1)';
          r.el.style.transform = '';
        });
      });
    }
  }

  return { layer, resize, frame, titleSide: 'left', destroy() { layer.remove(); } };
}
