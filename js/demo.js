// Demo mode (open with ?demo): two made-up songs with original covers and lyrics, no Spotify needed.
// Used for testing and for showing Orbit off without logging in.
import { player, now, emit, on, position } from './core.js';
import { loadArt } from './spotify.js';
import { setLyricsDirect, parseLRC } from './lyrics.js';

const SONGS = [
  { id: 'demo-1', name: 'Paper Satellites (feat. Juno Vale)', artist: 'The Night Arcade', album: 'Low Orbit Radio', duration: 96, artUrl: 'assets/demo-cover-1.png',
    lrc: `[00:02.0]
[00:04.20]We folded every letter into paper satellites
[00:08.60]and threw them at the city just to watch them catch the light
[00:13.00]You said the sky is only noise until you call it home
[00:17.80]so I kept the radio on all night
[00:21.50]
[00:23.00]Spin me slow, spin me slow
[00:26.40]like a record that we both know
[00:29.80]every groove a place we used to go
[00:34.00]Spin me slow
[00:38.00]Counting headlights on the ceiling while the summer fades away
[00:42.50]all the static in the speakers says the things we didn't say
[00:47.20]If the signal finds you tell me what the stars look like from there
[00:52.00]I'll be waiting on the frequency we share
[00:57.00]
[00:59.00]Spin me slow, spin me slow
[01:02.40]like a record that we both know
[01:05.80]every groove a place we used to go
[01:10.00]Spin me slow` },
  { id: 'demo-2', name: 'Glasshouse', artist: 'Mira Okoye', album: 'Weather Systems', duration: 80, artUrl: 'assets/demo-cover-2.png',
    lrc: `[00:03.00]Morning in a glasshouse
[00:06.00]every window full of rain
[00:09.20]I keep the plants alive by talking
[00:12.40]and they never say my name
[00:16.00]Run run run until the lights go green
[00:19.20]faster than the weather on the screen
[00:23.00]
[00:25.00]Hold on, hold on
[00:28.00]the sun is coming through
[00:31.20]Hold on, hold on
[00:34.40]I'm coming back to you` },
];

let idx = 0;
function load(i) {
  idx = (i + SONGS.length) % SONGS.length;
  const s = SONGS[idx];
  player.track = { id: s.id, name: s.name, artist: s.artist, album: s.album, duration: s.duration, artUrl: s.artUrl };
  player.basePos = 0; player.baseTime = now(); player.playing = true; player.pausedSince = null; player.noDevice = false;
  loadArt(s.artUrl);
  setLyricsDirect(parseLRC(s.lrc), 'synced');
  emit('track', player.track); emit('state');
}

export function startDemo() {
  const p = new URLSearchParams(location.search);
  load(Number(p.get('song') || 0));
  const seek = Number(p.get('t') || 0);
  if (seek) { player.basePos = seek; player.baseTime = now(); }
  if (p.has('paused')) { player.playing = false; player.pausedSince = now() - Number(p.get('paused') || 0); }
  if (p.has('nothing')) { player.track = null; player.noDevice = true; player.playing = false; }
  on('demo-playPause', () => {
    player.basePos = position(); player.baseTime = now();
    player.playing = !player.playing; player.pausedSince = player.playing ? null : now(); emit('state');
  });
  on('demo-next', () => load(idx + 1));
  on('demo-previous', () => load(idx - 1));
  setInterval(() => { if (player.playing && position() >= SONGS[idx].duration - 0.05) load(idx + 1); }, 250);
}
