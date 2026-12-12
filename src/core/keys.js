// Key bindings. Primary keys are rebindable (settings.keys); the arrow keys, numpad and Enter are
// fixed secondary keys that always work.
export const KEY_ACTIONS = [
  ['up', 'UP'], ['down', 'DOWN'], ['left', 'LEFT'], ['right', 'RIGHT'],
  ['upLeft', 'UP-LEFT'], ['upRight', 'UP-RIGHT'], ['downLeft', 'DOWN-LEFT'], ['downRight', 'DOWN-RIGHT'],
  ['aim', 'AIM'], ['fire', 'FIRE'], ['kindle', 'KINDLE'], ['threats', 'THREATS'], ['pause', 'PAUSE'],
];

export const DEFAULT_KEYS = Object.freeze({
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD',
  upLeft: 'KeyQ', upRight: 'KeyE', downLeft: 'KeyZ', downRight: 'KeyC',
  aim: 'KeyF', fire: 'Space', kindle: 'KeyR', threats: 'Tab', pause: 'Escape',
});

const VEC = {
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0],
  upLeft: [-1, -1], upRight: [1, -1], downLeft: [-1, 1], downRight: [1, 1],
};

// fixed secondary keys: code -> action
export const SECONDARY = {
  ArrowUp: 'up', Numpad8: 'up', ArrowDown: 'down', Numpad2: 'down', ArrowLeft: 'left', Numpad4: 'left',
  ArrowRight: 'right', Numpad6: 'right', Numpad7: 'upLeft', Numpad9: 'upRight', Numpad1: 'downLeft', Numpad3: 'downRight',
  Enter: 'fire', NumpadEnter: 'fire', Escape: 'pause',
};

export const isReserved = (code) => code in SECONDARY || /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(code) || /^F\d+$/.test(code);

/** Merge user overrides over defaults; ignore anything invalid. */
export function mergeKeys(o) {
  const out = { ...DEFAULT_KEYS };
  if (o && typeof o === 'object') {
    for (const [k] of KEY_ACTIONS) if (typeof o[k] === 'string' && o[k] && !isReserved(o[k])) out[k] = o[k];
    if (typeof o.pause === 'string' && o.pause === 'Escape') out.pause = 'Escape';
  }
  return out;
}

/** Action name for a key code ('up', ..., 'aim', 'fire', ...) or null. */
export function actionOf(code, keys = DEFAULT_KEYS) {
  for (const [a] of KEY_ACTIONS) if (keys[a] === code) return a;
  return SECONDARY[code] || null;
}

/** Direction vector for a key code, or null. */
export function dirOf(code, keys = DEFAULT_KEYS) {
  const a = actionOf(code, keys);
  return a && VEC[a] ? VEC[a] : null;
}

export function dirVec(action) {
  return VEC[action] || null;
}

export function codeLabel(code) {
  if (!code) return '-';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'NUM' + code.slice(6).toUpperCase();
  const map = { Space: 'SPACE', Escape: 'ESC', Tab: 'TAB', Enter: 'ENTER', Backspace: 'BKSP', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\' };
  return (map[code] || code).toUpperCase();
}
