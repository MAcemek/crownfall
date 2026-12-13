// localStorage persistence. Every read is guarded; corrupt data falls back to defaults.
import { newMeta, normalizeMeta, serializeRun, deserializeRun } from '../rules/index.js';
import { mergeKeys } from './keys.js';

const KEY_SETTINGS = 'crownfall.settings';
const KEY_META = 'crownfall.meta';
const KEY_RUN = 'crownfall.run';

export const DEFAULT_SETTINGS = Object.freeze({
  master: 8,
  music: 6,
  sfx: 8,
  shake: true,
  animSpeed: 'NORMAL', // NORMAL | FAST | INSTANT (replaces the old fastEnemy toggle)
  reducedEffects: false,
  alwaysThreats: false,
  tutorialSeen: false,
});

function read(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function write(key, str) {
  try {
    window.localStorage.setItem(key, str);
    return true;
  } catch (e) {
    return false;
  }
}

function remove(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (e) {
    /* ignore */
  }
}

const clampVol = (v, d) => (Number.isFinite(v) ? Math.max(0, Math.min(10, Math.round(v))) : d);

export function loadSettings() {
  const s = { ...DEFAULT_SETTINGS, keys: mergeKeys(null) };
  try {
    const o = JSON.parse(read(KEY_SETTINGS));
    if (o && typeof o === 'object') {
      s.master = clampVol(o.master, s.master);
      s.music = clampVol(o.music, s.music);
      s.sfx = clampVol(o.sfx, s.sfx);
      if (typeof o.shake === 'boolean') s.shake = o.shake;
      if (o.animSpeed === 'NORMAL' || o.animSpeed === 'FAST' || o.animSpeed === 'INSTANT') s.animSpeed = o.animSpeed;
      else if (o.fastEnemy === true) s.animSpeed = 'FAST'; // migrate the v1 setting
      if (typeof o.reducedEffects === 'boolean') s.reducedEffects = o.reducedEffects;
      s.keys = mergeKeys(o.keys);
      if (typeof o.alwaysThreats === 'boolean') s.alwaysThreats = o.alwaysThreats;
      if (typeof o.tutorialSeen === 'boolean') s.tutorialSeen = o.tutorialSeen;
    }
  } catch (e) {
    /* defaults */
  }
  return s;
}

export function saveSettings(s) {
  write(KEY_SETTINGS, JSON.stringify(s));
}

export function loadMeta() {
  try {
    const o = JSON.parse(read(KEY_META));
    if (o && typeof o === 'object') {
      const m = normalizeMeta(o);
      m.highScores = m.highScores.filter((h) => h && Number.isFinite(h.score)).slice(0, 10);
      m.dailies = Array.isArray(m.dailies) ? m.dailies.filter((d) => d && typeof d.date === 'string').slice(0, 30) : [];
      return m;
    }
  } catch (e) {
    /* defaults */
  }
  return normalizeMeta(null);
}

export function saveMeta(m) {
  write(KEY_META, JSON.stringify(m));
}

export function loadRun() {
  const str = read(KEY_RUN);
  if (!str) return null;
  try {
    const run = deserializeRun(str);
    if (run && run.phase !== 'dead' && run.phase !== 'won') return run;
  } catch (e) {
    /* corrupt */
  }
  return null;
}

export function saveRun(run) {
  try {
    write(KEY_RUN, serializeRun(run));
  } catch (e) {
    /* ignore */
  }
}

export function clearRun() {
  remove(KEY_RUN);
}

export function hasSavedRun() {
  return loadRun() !== null;
}
