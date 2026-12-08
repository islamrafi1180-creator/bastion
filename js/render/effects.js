// Short-lived visual effects: sparks, shockwaves, lightning, beams and
// floating text. They're purely cosmetic and live outside the game state.

const TAU = Math.PI * 2;

export class Effects {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.lines = [];
    this.texts = [];
    this.shake = 0;
    this.flash = 0; // red screen flash when the core is hit
    this.quality = 'high';
  }

  get density() {
    return this.quality === 'low' ? 0.4 : 1;
  }

  burst(x, y, color, count, { speed = 3, life = 0.5, size = 0.06, drag = 3 } = {}) {
    const n = Math.max(1, Math.round(count * this.density));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), max: life, size, color, drag });
    }
  }

  ring(x, y, color, radius, life = 0.4, width = 0.06) {
    this.rings.push({ x, y, color, radius, life, max: life, width });
  }

  lightning(points, color) {
    // Jagged segments between each pair of points, regenerated per bolt.
    const segs = [];
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1];
      const b = points[k];
      const steps = 6;
      let prev = a;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const jitter = s === steps ? 0 : 0.18;
        const p = { x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * jitter, y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * jitter };
        segs.push([prev, p]);
        prev = p;
      }
    }
    this.lines.push({ segs, color, life: 0.16, max: 0.16, width: 0.07 });
  }

  beam(x1, y1, x2, y2, color) {
    this.lines.push({
      segs: [
        [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ],
      ],
      color,
      life: 0.2,
      max: 0.2,
      width: 0.16,
    });
  }

  text(x, y, value, color = '#fde047') {
    this.texts.push({ x, y, value, color, life: 0.9, max: 0.9 });
  }

  addShake(amount) {
    this.shake = Math.min(0.5, this.shake + amount);
  }

  update(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const f = Math.max(0, 1 - p.drag * dt);
      p.vx *= f;
      p.vy *= f;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 1500) this.particles.splice(0, this.particles.length - 1500);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const l of this.lines) l.life -= dt;
    this.lines = this.lines.filter((l) => l.life > 0);
    for (const t of this.texts) {
      t.life -= dt;
      t.y -= dt * 0.8;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.flash = Math.max(0, this.flash - dt * 2);
  }

  clear() {
    this.particles = [];
    this.rings = [];
    this.lines = [];
    this.texts = [];
    this.shake = 0;
    this.flash = 0;
  }
}
