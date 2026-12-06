// What makes the visuals move.
// Mic mode: the iPad's microphone hears the music in the room (works when Spotify plays from
// the speakers). Nothing is recorded or sent anywhere; it's analysed live in memory.
// When the mic hears nothing while Spotify plays (headphones, mic off), Orbit switches to a
// built-in, music-like animation, exactly like the Mac app does without audio access.

export const BAND_COUNT = 64;

let ctx = null, analyser = null, stream = null, source = null;
let freq = null;
let status = 'off';           // off | starting | live | denied | unsupported
const smoothed = new Float32Array(BAND_COUNT);
const sim = new Float32Array(BAND_COUNT);
let peakDb = -50;
let lastAudio = 0;            // last time real music was heard
let lastT = -1, lastResult = new Float32Array(BAND_COUNT);
let edges = null;

export const micStatus = () => status;

export async function startMic() {
  if (status === 'live' || status === 'starting') { resume(); return status; }
  if (!navigator.mediaDevices?.getUserMedia) { status = 'unsupported'; return status; }
  status = 'starting';
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = ctx || new AC();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    analyser.minDecibels = -120;
    analyser.maxDecibels = 0;
    source.connect(analyser);          // never connected to the speakers
    freq = new Float32Array(analyser.frequencyBinCount);
    edges = null;
    status = 'live';
  } catch (e) {
    console.warn('Mic unavailable', e);
    status = (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) ? 'denied' : 'unsupported';
    stopMic(true);
  }
  return status;
}

export function stopMic(keepStatus = false) {
  try { source?.disconnect(); } catch {}
  stream?.getTracks().forEach(t => t.stop());
  stream = null; source = null; analyser = null;
  if (!keepStatus) status = 'off';
}

export function resume() { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }

function bandEdges(sampleRate, n) {
  const half = n / 2, binHz = sampleRate / n, out = [];
  const fMin = 35, fMax = 16000;
  for (let b = 0; b < BAND_COUNT; b++) {
    const f0 = fMin * Math.pow(fMax / fMin, b / BAND_COUNT);
    const f1 = fMin * Math.pow(fMax / fMin, (b + 1) / BAND_COUNT);
    let lo = Math.max(1, Math.min(half - 1, Math.floor(f0 / binHz)));
    let hi = Math.max(lo, Math.min(half - 1, Math.floor(f1 / binHz)));
    const fc = Math.sqrt(f0 * f1);
    out.push([lo, hi, 3 * Math.log2(Math.max(fc, 40) / 250)]);   // +3 dB/octave tilt
  }
  return out;
}

/** Same band maths as the Mac app (log-spaced 35 Hz–16 kHz, auto-gain, fast attack, slow fall). */
function analyse() {
  if (!analyser) return false;
  analyser.getFloatFrequencyData(freq);
  if (!edges) edges = bandEdges(ctx.sampleRate, analyser.fftSize);
  let frameMax = -200;
  const db = new Float32Array(BAND_COUNT);
  for (let b = 0; b < BAND_COUNT; b++) {
    const [lo, hi, tilt] = edges[b];
    let peak = -200;
    for (let k = lo; k <= hi; k++) if (freq[k] > peak) peak = freq[k];
    const v = peak + tilt;
    db[b] = v;
    if (v > frameMax) frameMax = v;
  }
  if (frameMax > peakDb) peakDb = frameMax; else peakDb = Math.max(-55, peakDb - 0.12);
  const range = 42, floorDb = peakDb - range;
  const silent = frameMax < -72;      // room noise only: the mic isn't hearing music
  for (let b = 0; b < BAND_COUNT; b++) {
    let v = (db[b] - floorDb) / range;
    v = Math.max(0, Math.min(1, v));
    v = Math.min(1.15, Math.pow(v, 1.6));
    const prev = smoothed[b];
    smoothed[b] = v > prev ? prev + (v - prev) * 0.65 : prev + (v - prev) * 0.18;
    if (silent) smoothed[b] *= 0.8;
  }
  if (!silent) lastAudio = performance.now() / 1000;
  return true;
}

function simulated(t, playing) {
  const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.02)), 8);       // ~122 bpm kick
  const snare = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.02 + Math.PI)), 14);
  for (let b = 0; b < BAND_COUNT; b++) {
    const x = b / BAND_COUNT;
    let target = 0;
    if (playing) {
      const wobble = 0.5 + 0.5 * Math.sin(t * (2.1 + x * 5.3) + b * 1.7) * Math.cos(t * 0.7 + b * 0.31);
      const body = (1 - x) * 0.55 + 0.25;
      target = body * (0.35 + 0.65 * wobble);
      target += beat * Math.max(0, 1 - x * 4) * 0.7;
      target += snare * (x > 0.3 && x < 0.75 ? 0.45 : 0.1);
    }
    const prev = sim[b];
    sim[b] = target > prev ? prev + (target - prev) * 0.5 : prev + (target - prev) * 0.12;
  }
  return sim;
}

/** True while the mic is actually hearing music (shown in Settings). */
export function hearingMusic() {
  return status === 'live' && performance.now() / 1000 - lastAudio < 2.5;
}

/** Band values 0…~1.1 for this frame. */
export function bands(t, playing) {
  if (Math.abs(t - lastT) < 0.006) return lastResult;
  lastT = t;
  if (status === 'live' && analyse()) {
    const silentFor = performance.now() / 1000 - lastAudio;
    if (!(playing && silentFor > 2.5)) { lastResult = smoothed; return lastResult; }
  }
  lastResult = simulated(t, playing);
  return lastResult;
}

export function bass(b) { return (b[0] + b[1] + b[2] + b[3] + b[4] + b[5]) / 6; }

/** Detects kick/bass hits. Shared so every visual sees the same beats. */
export const beats = {
  average: 0.2, lastBeat: -10, lastT: 0, lastStrength: 0, count: 0,
  since(t) { return t - this.lastBeat; },
  update(b, t) {
    if (t - this.lastT <= 0.004) return;
    this.lastT = t;
    this.average = this.average * 0.96 + b * 0.04;
    if (b > this.average * 1.35 + 0.08 && t - this.lastBeat > 0.26) {
      this.lastBeat = t; this.lastStrength = b; this.count++;
    }
  },
};
