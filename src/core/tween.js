// Tiny tween manager with easings. Times are in milliseconds.
export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outBounce: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  outSine: (t) => Math.sin((t * Math.PI) / 2),
  arc: (t) => Math.sin(t * Math.PI), // 0 -> 1 -> 0
};

export class Tweens {
  constructor() {
    this.list = [];
  }

  /** add({dur, delay, ease, update(k, raw), done()}) */
  add(o) {
    const tw = { dur: Math.max(1, o.dur), delay: o.delay || 0, ease: o.ease || ease.linear, update: o.update, done: o.done, t: 0, dead: false };
    this.list.push(tw);
    return tw;
  }

  /** Tween numeric properties of obj. */
  to(obj, props, dur, easing = ease.outQuad, o = {}) {
    const from = {};
    let started = false;
    return this.add({
      dur,
      delay: o.delay,
      ease: easing,
      update: (k) => {
        if (!started) {
          started = true;
          for (const key of Object.keys(props)) from[key] = obj[key];
        }
        for (const key of Object.keys(props)) obj[key] = from[key] + (props[key] - from[key]) * k;
        if (o.update) o.update(k);
      },
      done: () => {
        for (const key of Object.keys(props)) obj[key] = props[key];
        if (o.done) o.done();
      },
    });
  }

  update(dt) {
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const tw = list[i];
      if (tw.dead) continue;
      let d = dt;
      if (tw.delay > 0) {
        tw.delay -= d;
        if (tw.delay > 0) continue;
        d = -tw.delay;
        tw.delay = 0;
      }
      tw.t += d;
      const raw = Math.min(1, tw.t / tw.dur);
      if (tw.update) tw.update(tw.ease(raw), raw);
      if (raw >= 1) {
        tw.dead = true;
        if (tw.done) tw.done();
      }
    }
    this.list = list.filter((t) => !t.dead);
  }

  get active() {
    return this.list.length;
  }

  clear() {
    this.list = [];
  }
}
