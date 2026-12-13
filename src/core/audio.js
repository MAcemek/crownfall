// WebAudio engine: master -> (music bus, sfx bus). All sound is synthesized; no samples.
let AC = null;
let master = null;
let musicBus = null;
let sfxBus = null;
let noiseBuf = null;
const vol = { master: 0.8, music: 0.6, sfx: 0.8 };

const v10 = (n) => Math.pow(Math.max(0, Math.min(10, n)) / 10, 1.6);

function applyVolumes() {
  if (!AC) return;
  const t = AC.currentTime;
  master.gain.setTargetAtTime(vol.master, t, 0.02);
  musicBus.gain.setTargetAtTime(vol.music * 0.55, t, 0.02);
  sfxBus.gain.setTargetAtTime(vol.sfx * 0.9, t, 0.02);
}

/**
 * Oscillator voice. o: {type, f, f2, sweep, dur, v, a, lp, at, bus, detune, hold, steps}
 * hold: sustain until the last 30% of dur (pads); otherwise exponential decay.
 */
function tone(o) {
  if (!AC) return;
  const t = o.at ?? AC.currentTime;
  const osc = AC.createOscillator();
  osc.type = o.type || 'square';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.detune) osc.detune.value = o.detune;
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + (o.sweep ?? o.dur));
  if (o.steps) for (const [dt, f] of o.steps) osc.frequency.setValueAtTime(f, t + dt);
  const g = AC.createGain();
  const a = o.a ?? 0.004;
  const v = o.v ?? 0.2;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + a);
  if (o.hold) {
    g.gain.setValueAtTime(v, t + o.dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + o.dur);
  } else g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  let last = osc;
  if (o.lp) {
    const f = AC.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    osc.connect(f);
    last = f;
  }
  last.connect(g);
  g.connect(o.bus || sfxBus);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

/** Filtered noise burst. o: {dur, v, ft, f, f2, q, at, a, bus} */
function noise(o) {
  if (!AC) return;
  const t = o.at ?? AC.currentTime;
  const src = AC.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = AC.createBiquadFilter();
  f.type = o.ft || 'lowpass';
  f.frequency.setValueAtTime(o.f || 1000, t);
  if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.dur);
  f.Q.value = o.q || 0.7;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.v ?? 0.2, t + (o.a ?? 0.003));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(o.bus || sfxBus);
  src.start(t, Math.random() * 0.8);
  src.stop(t + o.dur + 0.05);
}

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const R = {
  uiMove() { tone({ type: 'square', f: 880, f2: 700, dur: 0.04, v: 0.05, lp: 3000 }); },
  uiSelect() {
    const t = AC.currentTime;
    tone({ type: 'square', f: 520, dur: 0.06, v: 0.08, lp: 3000, at: t });
    tone({ type: 'square', f: 780, dur: 0.1, v: 0.08, lp: 3000, at: t + 0.05 });
  },
  step() {
    noise({ dur: 0.05, v: 0.12, f: 500, f2: 200 });
    tone({ type: 'triangle', f: 150, f2: 80, dur: 0.07, v: 0.16 });
  },
  strike() {
    noise({ dur: 0.09, v: 0.22, ft: 'bandpass', f: 1800, f2: 500, q: 1.2 });
    tone({ type: 'square', f: 240, f2: 70, dur: 0.12, v: 0.14, lp: 1800 });
  },
  burst() {
    noise({ dur: 0.3, v: 0.3, ft: 'highpass', f: 4200, f2: 400, q: 0.8 });
    noise({ dur: 0.18, v: 0.2, f: 2400, f2: 300 });
    tone({ type: 'sawtooth', f: 1100, f2: 90, dur: 0.24, v: 0.14, lp: 3200 });
  },
  hit() {
    noise({ dur: 0.05, v: 0.2, ft: 'bandpass', f: 2200, q: 1 });
    tone({ type: 'square', f: 320, f2: 110, dur: 0.1, v: 0.12, lp: 2200 });
  },
  kill() {
    noise({ dur: 0.32, v: 0.3, f: 1400, f2: 120, q: 0.9 });
    tone({ type: 'square', f: 180, f2: 38, dur: 0.28, v: 0.16, lp: 1200 });
    tone({ type: 'sawtooth', f: 90, f2: 40, dur: 0.22, v: 0.12, lp: 500, at: AC.currentTime + 0.03 });
  },
  kindle() {
    const t = AC.currentTime;
    for (let i = 0; i < 6; i++) tone({ type: 'triangle', f: mtof(62 + i * 4), dur: 0.22, v: 0.09, a: 0.02, at: t + i * 0.05 });
    tone({ type: 'sine', f: 400, f2: 1600, dur: 0.4, v: 0.08 });
    noise({ dur: 0.35, v: 0.07, ft: 'highpass', f: 2500, f2: 6000 });
  },
  playerHurt() {
    tone({ type: 'sine', f: 120, f2: 40, dur: 0.3, v: 0.34 });
    tone({ type: 'square', f: 150, dur: 0.22, v: 0.1, lp: 900, steps: [[0.04, 130], [0.08, 106], [0.12, 92], [0.16, 74]] });
    noise({ dur: 0.15, v: 0.2, f: 600, f2: 120 });
  },
  ward() {
    const t = AC.currentTime;
    tone({ type: 'sine', f: 1318, dur: 0.35, v: 0.12, at: t });
    tone({ type: 'sine', f: 1976, dur: 0.4, v: 0.08, at: t + 0.04 });
    noise({ dur: 0.08, v: 0.08, ft: 'highpass', f: 4000 });
  },
  promote() {
    tone({ type: 'sawtooth', f: 200, f2: 900, dur: 0.35, v: 0.12, lp: 2600 });
    tone({ type: 'square', f: 400, f2: 1800, dur: 0.3, v: 0.05, lp: 3000, at: AC.currentTime + 0.05 });
  },
  spawn() {
    noise({ dur: 0.35, v: 0.12, ft: 'bandpass', f: 300, f2: 1200, q: 2, a: 0.1 });
    tone({ type: 'sine', f: 180, f2: 320, dur: 0.3, v: 0.1, a: 0.1 });
  },
  hazardWarn() {
    const t = AC.currentTime;
    tone({ type: 'square', f: 440, dur: 0.1, v: 0.08, lp: 2000, at: t });
    tone({ type: 'square', f: 311, dur: 0.14, v: 0.08, lp: 2000, at: t + 0.12 });
  },
  lightning() {
    noise({ dur: 0.35, v: 0.4, ft: 'highpass', f: 800, f2: 100, q: 0.5 });
    tone({ type: 'sawtooth', f: 70, f2: 28, dur: 0.4, v: 0.3, lp: 400 });
    tone({ type: 'square', f: 2200, f2: 200, dur: 0.12, v: 0.08, lp: 5000 });
  },
  floorClear() {
    const t = AC.currentTime;
    // minor fanfare: A C E A, last chord held
    const seq = [[57, 0], [60, 0.11], [64, 0.22], [69, 0.33]];
    for (const [m, d] of seq) {
      tone({ type: 'square', f: mtof(m), dur: 0.2, v: 0.07, lp: 2400, at: t + d });
      tone({ type: 'triangle', f: mtof(m - 12), dur: 0.22, v: 0.12, at: t + d });
    }
    for (const m of [57, 60, 64, 69]) tone({ type: 'triangle', f: mtof(m), dur: 0.9, v: 0.07, a: 0.02, at: t + 0.46 });
  },
  death() {
    const t = AC.currentTime;
    const seq = [52, 50, 47, 45, 40, 33];
    seq.forEach((m, i) => {
      tone({ type: 'sawtooth', f: mtof(m), dur: 0.55, v: 0.1, lp: 900, a: 0.03, at: t + i * 0.3 });
      tone({ type: 'triangle', f: mtof(m - 12), dur: 0.6, v: 0.14, a: 0.03, at: t + i * 0.3 });
    });
    noise({ dur: 1.4, v: 0.1, f: 300, f2: 60, at: t + 0.4 });
  },
  victory() {
    const t = AC.currentTime;
    const seq = [[62, 0], [66, 0.14], [69, 0.28], [74, 0.42], [78, 0.62], [81, 0.82]];
    for (const [m, d] of seq) {
      tone({ type: 'square', f: mtof(m), dur: 0.3, v: 0.07, lp: 3000, at: t + d });
      tone({ type: 'triangle', f: mtof(m - 12), dur: 0.35, v: 0.1, at: t + d });
    }
    for (const m of [62, 66, 69, 74]) tone({ type: 'triangle', f: mtof(m), dur: 1.5, v: 0.07, a: 0.05, at: t + 1.05 });
  },
  pactPick() {
    const t = AC.currentTime;
    tone({ type: 'sine', f: 392, dur: 0.9, v: 0.18, at: t });
    tone({ type: 'sine', f: 784, dur: 0.7, v: 0.1, at: t });
    tone({ type: 'sine', f: 1046, dur: 0.5, v: 0.05, at: t + 0.02 });
    noise({ dur: 0.05, v: 0.12, ft: 'bandpass', f: 1200, q: 2 });
  },
  deny() { tone({ type: 'square', f: 140, f2: 100, dur: 0.12, v: 0.09, lp: 700 }); },
  // v2
  enemyMove() {
    // soft stone scrape
    noise({ dur: 0.13, v: 0.07, ft: 'bandpass', f: 520, f2: 240, q: 1.4, a: 0.02 });
    tone({ type: 'triangle', f: 95, f2: 62, dur: 0.1, v: 0.06, a: 0.015 });
  },
  aimOn() {
    const t = AC.currentTime;
    tone({ type: 'sine', f: 520, f2: 760, dur: 0.1, v: 0.07, at: t });
    tone({ type: 'triangle', f: 1040, dur: 0.12, v: 0.03, a: 0.02, at: t + 0.03 });
  },
  aimCancel() {
    const t = AC.currentTime;
    tone({ type: 'sine', f: 600, f2: 340, dur: 0.12, v: 0.07, at: t });
    noise({ dur: 0.05, v: 0.03, ft: 'lowpass', f: 900, at: t });
  },
  emptyClick() {
    const t = AC.currentTime;
    noise({ dur: 0.02, v: 0.16, ft: 'highpass', f: 3000, at: t });
    tone({ type: 'square', f: 1900, f2: 1500, dur: 0.03, v: 0.05, lp: 4000, at: t });
    noise({ dur: 0.025, v: 0.1, ft: 'highpass', f: 2500, at: t + 0.09 });
  },
  invalid() {
    // dull thunk
    tone({ type: 'sine', f: 110, f2: 62, dur: 0.14, v: 0.22 });
    noise({ dur: 0.05, v: 0.1, f: 380, f2: 140 });
  },
  reroll() {
    const t = AC.currentTime;
    for (let i = 0; i < 4; i++) tone({ type: 'square', f: mtof(72 + (i % 2) * 5 + i), dur: 0.05, v: 0.05, lp: 3200, at: t + i * 0.045 });
    noise({ dur: 0.18, v: 0.05, ft: 'bandpass', f: 2200, f2: 700, q: 1.5 });
  },
  highScore() {
    const t = AC.currentTime;
    const seq = [[69, 0], [73, 0.1], [76, 0.2], [81, 0.3], [85, 0.46]];
    for (const [m, d] of seq) {
      tone({ type: 'square', f: mtof(m), dur: 0.2, v: 0.06, lp: 3400, at: t + d });
      tone({ type: 'triangle', f: mtof(m - 12), dur: 0.24, v: 0.09, at: t + d });
    }
    for (const m of [69, 73, 76, 81]) tone({ type: 'triangle', f: mtof(m), dur: 1.1, v: 0.06, a: 0.03, at: t + 0.62 });
  },
  clang() {
    // v3: a blow glancing off the Warden's bastion-shield: inharmonic metal partials + a bright tick
    const t = AC.currentTime;
    noise({ dur: 0.05, v: 0.24, ft: 'highpass', f: 3200, f2: 1800, at: t });
    for (const [f, v, d] of [[1230, 0.1, 0.34], [1710, 0.075, 0.26], [2630, 0.05, 0.2], [3480, 0.03, 0.14]]) {
      tone({ type: 'square', f, f2: f * 0.985, dur: d, v, lp: 5200, at: t });
    }
    tone({ type: 'triangle', f: 410, f2: 360, dur: 0.22, v: 0.14, at: t });
  },
  kingDeath() {
    // crown clatter: bright metallic ticks that bounce and settle
    const t = AC.currentTime;
    const hits = [0, 0.11, 0.2, 0.28, 0.35, 0.41, 0.46];
    hits.forEach((d, i) => {
      const f = 1800 - i * 130;
      tone({ type: 'triangle', f, f2: f * 0.8, dur: 0.12, v: 0.09 * (1 - i * 0.1), at: t + d });
      tone({ type: 'square', f: f * 1.5, dur: 0.05, v: 0.03, lp: 5000, at: t + d });
      noise({ dur: 0.03, v: 0.06, ft: 'highpass', f: 3500, at: t + d });
    });
  },
};

export const audio = {
  init() {
    if (AC) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      AC = new Ctor();
    } catch (e) {
      AC = null;
      return;
    }
    master = AC.createGain();
    musicBus = AC.createGain();
    sfxBus = AC.createGain();
    const comp = AC.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    musicBus.connect(master);
    sfxBus.connect(master);
    master.connect(comp);
    comp.connect(AC.destination);
    const len = AC.sampleRate * 2;
    noiseBuf = AC.createBuffer(1, len, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    applyVolumes();
    this.resume();
  },
  resume() {
    if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  },
  suspend() {
    if (AC && AC.state === 'running') AC.suspend().catch(() => {});
  },
  apply(s) {
    vol.master = v10(s.master);
    vol.music = v10(s.music);
    vol.sfx = v10(s.sfx);
    applyVolumes();
  },
  get ready() {
    return !!AC && AC.state === 'running';
  },
  get ctx() {
    return AC;
  },
  get musicBus() {
    return musicBus;
  },
  sfx(name) {
    if (!AC || AC.state !== 'running') return;
    const fn = R[name];
    if (fn) {
      try {
        fn();
      } catch (e) {
        /* never let audio break the game */
      }
    }
  },
  tone,
  noise,
  mtof,
};
