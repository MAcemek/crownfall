// Pointer + keyboard input. Pointer coordinates are mapped to the 384x216 internal canvas.
import { W, H } from '../gfx/palette.js';

export const input = {
  mouse: { x: -100, y: -100, inside: false, moved: false },
  keys: new Set(),
  shift: false,
  handlers: { key: null, keyup: null, pointer: null, pointerup: null, pointermove: null, wheel: null },
  lastType: 'mouse',

  init(canvas) {
    const map = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: Math.floor(((e.clientX - r.left) * W) / r.width), y: Math.floor(((e.clientY - r.top) * H) / r.height) };
    };
    const setMouse = (e) => {
      const p = map(e);
      const m = this.mouse;
      if (p.x !== m.x || p.y !== m.y) m.moved = true;
      m.x = p.x;
      m.y = p.y;
      m.inside = p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;
    };
    const info = (e) => ({ type: e.pointerType || 'mouse', id: e.pointerId });
    canvas.addEventListener('pointermove', (e) => {
      setMouse(e);
      if (this.handlers.pointermove) this.handlers.pointermove(this.mouse.x, this.mouse.y, info(e));
    });
    canvas.addEventListener('pointerenter', setMouse);
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' || !e.pointerType) this.mouse.inside = false;
    });
    canvas.addEventListener('pointerdown', (e) => {
      setMouse(e);
      this.lastType = e.pointerType || 'mouse';
      canvas.focus();
      if (e.pointerType && e.pointerType !== 'mouse') {
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch (err) {
          /* ignore */
        }
      }
      if (this.handlers.pointer) this.handlers.pointer(this.mouse.x, this.mouse.y, e.button, info(e));
      e.preventDefault();
    });
    const up = (e) => {
      setMouse(e);
      if (this.handlers.pointerup) this.handlers.pointerup(this.mouse.x, this.mouse.y, e.button, { ...info(e), cancel: e.type === 'pointercancel' });
      // a finger leaves no hover behind
      if (e.pointerType && e.pointerType !== 'mouse') this.mouse.inside = false;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.handlers.wheel) this.handlers.wheel(e.deltaY);
        e.preventDefault();
      },
      { passive: false }
    );
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^F\d+$/.test(e.code)) return;
      this.keys.add(e.code);
      this.shift = e.shiftKey;
      if (this.handlers.key) this.handlers.key(e);
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.shift = e.shiftKey;
      if (this.handlers.keyup) this.handlers.keyup(e);
      if (e.code === 'Tab') e.preventDefault();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.shift = false;
    });
  },

  isDown(code) {
    return this.keys.has(code);
  },
};

/** Direction table for the 8-way keys. */
export const DIR_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1], Numpad8: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1], Numpad2: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], Numpad4: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0], Numpad6: [1, 0],
  KeyQ: [-1, -1], Numpad7: [-1, -1],
  KeyE: [1, -1], Numpad9: [1, -1],
  KeyZ: [-1, 1], Numpad1: [-1, 1],
  KeyC: [1, 1], Numpad3: [1, 1],
};
