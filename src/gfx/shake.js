// Small screen shake. Offsets are always integers.
export const shake = {
  enabled: true,
  mag: 0,
  life: 0,
  dur: 1,
  ox: 0,
  oy: 0,
  add(mag, dur = 180) {
    if (!this.enabled) return;
    if (mag >= this.mag * (this.life / this.dur || 0)) {
      this.mag = mag;
      this.life = dur;
      this.dur = dur;
    }
  },
  update(dt) {
    if (this.life > 0) {
      this.life -= dt;
      const k = Math.max(0, this.life / this.dur);
      const m = this.mag * k;
      this.ox = Math.round((Math.random() * 2 - 1) * m);
      this.oy = Math.round((Math.random() * 2 - 1) * m);
    } else {
      this.ox = 0;
      this.oy = 0;
    }
  },
  offset() {
    return this.enabled ? { x: this.ox, y: this.oy } : { x: 0, y: 0 };
  },
};
