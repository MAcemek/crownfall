// localStorage persistence. Every read is guarded; corrupt data falls back to defaults.
import { newMeta, serializeRun, deserializeRun } from '../rules/index.js';

const KEY_SETTINGS = 'crownfall.settings';
const KEY_META = 'crownfall.meta';
const KEY_RUN = 'crownfall.run';

export const DEFAULT_SETTINGS = Object.freeze({
  master: 8,
  music: 6,
  sfx: 8,
  shake: true,
  fastEnemy: false,
  alwaysThreats: false,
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
  const s = { ...DEFAULT_SETTINGS };
  try {
    const o = JSON.parse(read(KEY_SETTINGS));
    if (o && typeof o === 'object') {
      s.master = clampVol(o.master, s.master);
      s.music = clampVol(o.music, s.music);
      s.sfx = clampVol(o.sfx, s.sfx);
      if (typeof o.shake === 'boolean') s.shake = o.shake;
      if (typeof o.fastEnemy === 'boolean') s.fastEnemy = o.fastEnemy;
      if (typeof o.alwaysThreats === 'boolean') s.alwaysThreats = o.alwaysThreats;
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
  const base = newMeta();
  try {
    const o = JSON.parse(read(KEY_META));
    if (o && typeof o === 'object' && o.version === base.version) {
      return { ...base, ...o, unlocked: Array.isArray(o.unlocked) ? o.unlocked : [], bestByAscension: o.bestByAscension && typeof o.bestByAscension === 'object' ? o.bestByAscension : {} };
    }
  } catch (e) {
    /* defaults */
  }
  return base;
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
