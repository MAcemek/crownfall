// Pattern-based music with a lookahead scheduler. Original compositions, synthesized live.
import { audio } from './audio.js';

const mtof = audio.mtof;

function bell(m, t, bus, v = 0.1, dur = 2.4) {
  audio.tone({ type: 'sine', f: mtof(m), dur, v, a: 0.004, at: t, bus, lp: 4200 });
  audio.tone({ type: 'sine', f: mtof(m) * 2.76, dur: dur * 0.35, v: v * 0.3, a: 0.003, at: t, bus });
  audio.tone({ type: 'sine', f: mtof(m) * 5.4, dur: dur * 0.15, v: v * 0.12, a: 0.003, at: t, bus });
}

function pad(notes, t, dur, bus, v = 0.02, lp = 800, attack = 0.9) {
  for (const n of notes) {
    const f = mtof(n);
    audio.tone({ type: 'square', f, detune: -7, dur, v, a: attack, hold: true, lp, at: t, bus });
    audio.tone({ type: 'square', f, detune: 7, dur, v, a: attack, hold: true, lp, at: t, bus });
    audio.tone({ type: 'triangle', f, dur, v: v * 2.2, a: attack, hold: true, lp: lp * 1.5, at: t, bus });
  }
}

// chords: [bass root midi, intervals]
const CH = {
  Dm: [38, [0, 3, 7]], F: [41, [0, 4, 7]], Bb: [34, [0, 4, 7]], C: [36, [0, 4, 7]],
  Gm: [43, [0, 3, 7]], A: [45, [0, 4, 7]],
};
function padBase(root) {
  let b = root;
  while (b < 46) b += 12;
  return b;
}

// ---------------------------------------------------------------- title
const TITLE_PROG = ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A'];
const TITLE_BELLS = [[6, 74], [12, 69], [2, 77], [10, 74], [8, 70], [14, 67], [4, 73], [10, 76]];
function titleStep({ bar, s, t, sd, bus }) {
  const [root, iv] = CH[TITLE_PROG[bar]];
  const base = padBase(root);
  if (s === 0 && bar % 2 === 0) {
    pad(iv.map((i) => base + i), t, sd * 32 + 0.4, bus, 0.018, 520, 1.6);
    audio.tone({ type: 'sine', f: mtof(root), dur: sd * 32, v: 0.16, a: 1.2, hold: true, at: t, bus });
  }
  const b = TITLE_BELLS[bar];
  if (s === b[0]) bell(b[1], t, bus, 0.07, 3.6);
}

// ---------------------------------------------------------------- court (gameplay)
const COURT_PROG = ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A', 'Dm', 'F', 'Bb', 'C', 'Gm', 'Dm', 'A', 'A'];
// motif for the first half, used on the second loop of three: [bar, step, midi, len]
const MOTIF = [
  [0, 0, 69, 6], [0, 8, 65, 4], [0, 12, 67, 4], [1, 0, 64, 6], [1, 8, 62, 8],
  [2, 0, 70, 6], [2, 8, 69, 4], [2, 12, 65, 4], [3, 0, 62, 12],
  [4, 0, 67, 6], [4, 8, 70, 4], [4, 12, 69, 4], [5, 0, 67, 6], [5, 8, 65, 6],
  [6, 0, 69, 4], [6, 4, 73, 4], [6, 8, 76, 6], [7, 0, 74, 12],
];
function courtStep({ bar, s, t, sd, loop, bus }) {
  const [root, iv] = CH[COURT_PROG[bar]];
  const base = padBase(root);
  const v = loop % 3;
  if (s === 0) pad(iv.map((i) => base + i), t, sd * 16 + 0.3, bus, 0.017, 760, 0.7);
  // plucked bass
  const pluck = (m, len = 0.8, vol = 0.3) => audio.tone({ type: 'triangle', f: mtof(m), dur: len, v: vol, a: 0.008, lp: 650, at: t, bus });
  if (s === 0) pluck(root, 1.1, 0.34);
  if (s === 8) pluck(root + (v === 2 ? 7 : 0), 0.9, 0.26);
  if (v === 1 && s === 11) pluck(root + 12, 0.5, 0.16);
  if (v === 2 && (s === 5 || s === 14)) pluck(root + (s === 5 ? 7 : 12), 0.5, 0.16);
  // bells
  const tones = [base + 24, base + 24 + iv[1], base + 24 + iv[2], base + 36];
  if (v === 0) {
    if ((bar % 4 === 1 || bar % 4 === 3) && (s === 4 || s === 10)) bell(tones[(s / 2) % 4], t, bus, 0.07, 2.2);
  } else if (v === 1) {
    if (bar >= 8 && s % 2 === 0) bell(tones[(s / 2 + bar) % 4], t, bus, 0.055, 1.8);
  } else if (s === 2 || s === 7 || s === 12) bell(tones[(s + bar) % 4], t, bus, 0.06, 2.0);
  // melody on the middle loop, first half
  if (v === 1 && bar < 8) {
    for (const [b, st, m, len] of MOTIF) {
      if (b === bar && st === s) {
        audio.tone({ type: 'triangle', f: mtof(m), dur: len * sd * 1.05, v: 0.11, a: 0.04, lp: 1900, at: t, bus });
        audio.tone({ type: 'sine', f: mtof(m + 12), dur: len * sd, v: 0.025, a: 0.05, at: t, bus });
      }
    }
  }
}

// ---------------------------------------------------------------- regent (boss)
const REG_ROOT = [33, 33, 41, 39, 33, 33, 34, 40];
const REG_PAD = [[57, 60, 63], [57, 60, 63], [53, 57, 60], [51, 55, 58], [57, 60, 63], [57, 60, 64], [58, 62, 65], [52, 56, 59]];
const REG_ARP = [69, 72, 75, 72];
function regentStep({ bar, s, t, sd, loop, bus }) {
  const r = REG_ROOT[bar];
  if (s === 0) pad(REG_PAD[bar], t, sd * 16 + 0.2, bus, 0.014, 620, 0.25);
  if (s % 2 === 0) {
    const iv = [0, 0, 12, 0, 0, 0, 6, 7][s / 2];
    audio.tone({ type: 'sawtooth', f: mtof(r + iv), dur: 0.2, v: 0.17, a: 0.004, lp: 520 + (loop % 2) * 160, at: t, bus });
  }
  if (s === 0 || s === 8 || (bar >= 4 && s === 6)) audio.tone({ type: 'sine', f: 118, f2: 42, dur: 0.2, v: 0.36, at: t, bus });
  if (s % 4 === 3) audio.tone({ type: 'square', f: mtof(REG_ARP[((s - 3) / 4 + bar) % 4]), dur: 0.1, v: 0.045, lp: 2200, at: t, bus });
  if (s === 0 && bar % 4 === 3) bell(81, t, bus, 0.05, 1.4);
  if (s === 8 && bar % 4 === 3) bell(75, t, bus, 0.05, 1.4);
}

const TRACKS = {
  title: { bpm: 54, bars: 8, step: titleStep },
  court: { bpm: 76, bars: 16, step: courtStep },
  regent: { bpm: 112, bars: 8, step: regentStep },
};

// ---------------------------------------------------------------- scheduler
let cur = null;
let wanted = null;
let timer = null;

function startTrack(name) {
  const AC = audio.ctx;
  const now = AC.currentTime;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(1, now + 1.6);
  g.connect(audio.musicBus);
  if (cur) {
    const old = cur.gain;
    old.gain.cancelScheduledValues(now);
    old.gain.setValueAtTime(old.gain.value, now);
    old.gain.linearRampToValueAtTime(0.0001, now + 1.6);
    setTimeout(() => {
      try { old.disconnect(); } catch (e) { /* ignore */ }
    }, 6000);
  }
  cur = { name, gain: g, idx: 0, next: now + 0.08 };
}

function tick() {
  timer = setTimeout(tick, 25);
  if (!audio.ready) return;
  if (wanted && (!cur || cur.name !== wanted)) startTrack(wanted);
  if (!wanted && cur) {
    cur = null;
    return;
  }
  if (!cur) return;
  const AC = audio.ctx;
  if (cur.next < AC.currentTime - 0.5) cur.next = AC.currentTime + 0.05;
  const def = TRACKS[cur.name];
  const sd = 60 / def.bpm / 4;
  while (cur.next < AC.currentTime + 0.1) {
    const bar = Math.floor(cur.idx / 16) % def.bars;
    const s = cur.idx % 16;
    const loop = Math.floor(cur.idx / (16 * def.bars));
    try {
      def.step({ bar, s, t: cur.next, sd, loop, bus: cur.gain });
    } catch (e) {
      /* never break the scheduler */
    }
    cur.idx++;
    cur.next += sd;
  }
}

export const music = {
  /** Request a track: 'title' | 'court' | 'regent'. Safe to call before audio is unlocked. */
  play(name) {
    wanted = name;
    if (!timer) tick();
  },
  stop() {
    wanted = null;
    if (cur) {
      const old = cur.gain;
      const now = audio.ctx.currentTime;
      old.gain.cancelScheduledValues(now);
      old.gain.setValueAtTime(old.gain.value, now);
      old.gain.linearRampToValueAtTime(0.0001, now + 1);
      cur = null;
    }
  },
  get current() {
    return wanted;
  },
};
