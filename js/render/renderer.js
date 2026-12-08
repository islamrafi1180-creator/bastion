// Draws the game onto a <canvas>. The canvas transform is set up so that
// one unit = one grid cell, which keeps all the drawing code resolution-free.
//
// Glow is done with pre-rendered radial gradient sprites drawn in "lighter"
// (additive) mode. That looks like shadowBlur but is many times faster.

import { TOWERS } from '../config.js';
import { CELL, centre } from '../core/grid.js';
import { towerStats } from '../core/combat.js';
import { drawTower, drawEnemyBody, withAlpha, polygonPath } from './shapes.js';
import { Effects } from './effects.js';

const TAU = Math.PI * 2;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.effects = new Effects();
    this.glowCache = new Map();
    this.angles = new WeakMap();
    this.trails = new WeakMap();
    this.time = 0;
    this.bg = null;
    this.bgFor = null;
    this.scale = 40;
    this.dpr = 1;
  }

  setGame(game) {
    this.game = game;
    this.effects.clear();
    this.bgFor = null;
    this.resize();
  }

  /** Fit the canvas to its container, keeping whole cells square. */
  resize() {
    if (!this.game) return;
    const parent = this.canvas.parentElement;
    const css = getComputedStyle(parent);
    const width = parent.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const height = parent.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    const { cols, rows } = this.game.grid;
    const scale = Math.max(8, Math.min(width / cols, height / rows));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(cols * scale);
    const h = Math.floor(rows * scale);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.scale = w / cols;
    this.dpr = dpr;
    this.bgFor = null;
  }

  /** Convert a mouse/touch position into a grid cell. */
  cellAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / (rect.width / this.game.grid.cols);
    const y = (clientY - rect.top) / (rect.height / this.game.grid.rows);
    const c = Math.floor(x);
    const r = Math.floor(y);
    if (c < 0 || r < 0 || c >= this.game.grid.cols || r >= this.game.grid.rows) return null;
    return { c, r, x, y };
  }

  glow(color) {
    let sprite = this.glowCache.get(color);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 64;
      const g = sprite.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, withAlpha(color, 0.9));
      grad.addColorStop(0.25, withAlpha(color, 0.45));
      grad.addColorStop(1, withAlpha(color, 0));
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      this.glowCache.set(color, sprite);
    }
    return sprite;
  }

  drawGlow(x, y, radius, color, alpha = 1) {
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.glow(color), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  }

  // ---- events → effects ----------------------------------------------------------------------

  handle(events, { goldText = true } = {}) {
    const fx = this.effects;
    for (const ev of events) {
      switch (ev.type) {
        case 'spawn':
          fx.ring(ev.x, ev.y, '#e879f9', 0.6, 0.35);
          break;
        case 'build':
          fx.ring(ev.x, ev.y, ev.color, 0.8, 0.35);
          fx.burst(ev.x, ev.y, ev.color, ev.tower === 'wall' ? 4 : 10, { speed: 2.5, life: 0.4 });
          break;
        case 'upgrade':
          fx.ring(ev.x, ev.y, ev.color, 1.2, 0.5, 0.08);
          fx.burst(ev.x, ev.y, ev.color, 18, { speed: 3.5, life: 0.6 });
          break;
        case 'sell':
          fx.burst(ev.x, ev.y, '#94a3b8', 12, { speed: 2.5 });
          if (goldText) fx.text(ev.x, ev.y, `+${ev.value}`);
          break;
        case 'hit':
          fx.burst(ev.x, ev.y, ev.color, 3, { speed: 2, life: 0.25, size: 0.05 });
          break;
        case 'chain':
          fx.lightning(ev.points, ev.color);
          for (const p of ev.points.slice(1)) fx.burst(p.x, p.y, ev.color, 3, { speed: 2, life: 0.25 });
          break;
        case 'beam':
          fx.beam(ev.x1, ev.y1, ev.x2, ev.y2, ev.color);
          fx.burst(ev.x2, ev.y2, ev.color, 8, { speed: 3, life: 0.35 });
          break;
        case 'explosion':
          fx.ring(ev.x, ev.y, ev.color, ev.r, 0.35, 0.1);
          fx.burst(ev.x, ev.y, ev.color, 16, { speed: 3.5, life: 0.45 });
          fx.addShake(0.04);
          break;
        case 'kill':
          fx.burst(ev.x, ev.y, ev.color, 8 + ev.size * 40, { speed: 3 + ev.size * 4, life: 0.55, size: 0.05 + ev.size * 0.08 });
          fx.ring(ev.x, ev.y, ev.color, ev.size * 2.2, 0.3);
          if (goldText) fx.text(ev.x, ev.y - 0.2, `+${ev.reward}`);
          if (ev.boss) {
            fx.addShake(0.4);
            fx.ring(ev.x, ev.y, '#fde047', 3, 0.8, 0.12);
            fx.burst(ev.x, ev.y, '#fde047', 60, { speed: 6, life: 1 });
          }
          break;
        case 'leak':
          fx.flash = 0.7;
          fx.addShake(ev.cost > 1 ? 0.4 : 0.18);
          fx.burst(ev.x, ev.y, '#ef4444', 20, { speed: 4, life: 0.6 });
          break;
        case 'heal':
          fx.ring(ev.x, ev.y, '#4ade80', ev.r, 0.5, 0.05);
          break;
        case 'early':
        case 'cleared':
          break;
        default:
      }
    }
  }

  // ---- drawing --------------------------------------------------------------------------------

  render(dt, view = {}) {
    const g = this.game;
    if (!g) return;
    this.time += dt;
    this.effects.quality = view.quality || 'high';
    this.effects.update(dt);
    const ctx = this.ctx;
    const s = this.scale * this.dpr;

    // Background (cached until the grid or canvas size changes).
    if (this.bgFor !== g.grid || !this.bg || this.bg.width !== this.canvas.width) this.#paintBackground();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.bg, 0, 0);

    // Camera shake
    let ox = 0;
    let oy = 0;
    if (view.shake !== false && this.effects.shake > 0) {
      ox = (Math.random() - 0.5) * this.effects.shake;
      oy = (Math.random() - 0.5) * this.effects.shake;
    }
    ctx.setTransform(s, 0, 0, s, ox * s, oy * s);

    this.#drawRoutes(view);
    this.#drawPortals();
    this.#drawCore();
    this.#drawHover(view);
    this.#drawTowers(view);
    this.#drawEnemies();
    this.#drawProjectiles();
    this.#drawEffects();

    // Screen-space overlays
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.#drawTexts();
    if (this.effects.flash > 0) {
      const w = this.canvas.width;
      const h = this.canvas.height;
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
      grad.addColorStop(0, 'rgba(239,68,68,0)');
      grad.addColorStop(1, `rgba(239,68,68,${0.35 * this.effects.flash})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }

  #paintBackground() {
    const g = this.game;
    const { cols, rows, cells } = g.grid;
    const s = this.scale * this.dpr;
    const bg = this.bg && this.bg.width === this.canvas.width && this.bg.height === this.canvas.height ? this.bg : document.createElement('canvas');
    bg.width = this.canvas.width;
    bg.height = this.canvas.height;
    const ctx = bg.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const grad = ctx.createRadialGradient(bg.width / 2, bg.height / 2, 0, bg.width / 2, bg.height / 2, bg.width * 0.7);
    grad.addColorStop(0, '#0b1324');
    grad.addColorStop(1, '#05070e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, bg.width, bg.height);

    ctx.setTransform(s, 0, 0, s, 0, 0);
    // Grid lines
    ctx.lineWidth = 1 / s;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      ctx.moveTo(c, 0);
      ctx.lineTo(c, rows);
    }
    for (let r = 0; r <= rows; r++) {
      ctx.moveTo(0, r);
      ctx.lineTo(cols, r);
    }
    ctx.stroke();

    for (let i = 0; i < cells.length; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const type = cells[i];
      if (type === CELL.ROCK) {
        ctx.beginPath();
        ctx.roundRect(c + 0.04, r + 0.04, 0.92, 0.92, 0.12);
        ctx.fillStyle = '#111a2b';
        ctx.fill();
        ctx.lineWidth = 0.03;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c + 0.2, r + 0.2);
        ctx.lineTo(c + 0.8, r + 0.2);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.stroke();
      } else if (type === CELL.PATH) {
        ctx.fillStyle = 'rgba(232, 121, 249, 0.05)';
        ctx.fillRect(c, r, 1, 1);
      } else if (type === CELL.SPAWN) {
        ctx.fillStyle = 'rgba(232, 121, 249, 0.1)';
        ctx.fillRect(c, r, 1, 1);
      } else if (type === CELL.EXIT) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
        ctx.fillRect(c, r, 1, 1);
      }
    }
    this.bg = bg;
    this.bgFor = g.grid;
  }

  #pathLine(path) {
    const ctx = this.ctx;
    const grid = this.game.grid;
    ctx.beginPath();
    path.forEach((i, k) => {
      const p = centre(grid, i);
      if (k === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
  }

  #drawRoutes(view) {
    const ctx = this.ctx;
    const preview = view.preview;
    const showPreview = preview && preview.paths && (preview.ok || preview.soft);
    if (view.showRoute !== false || showPreview) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([0.14, 0.22]);
      ctx.lineDashOffset = -this.time * 0.9;
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = showPreview ? 'rgba(34, 211, 238, 0.15)' : 'rgba(34, 211, 238, 0.38)';
      for (const p of this.game.paths) {
        this.#pathLine(p);
        ctx.stroke();
      }
      if (showPreview) {
        ctx.strokeStyle = preview.ok ? 'rgba(74, 222, 128, 0.75)' : 'rgba(250, 204, 21, 0.6)';
        for (const p of preview.paths) {
          this.#pathLine(p);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  #drawPortals() {
    const ctx = this.ctx;
    const g = this.game;
    ctx.globalCompositeOperation = 'lighter';
    for (const sIdx of g.grid.spawns) {
      const p = centre(g.grid, sIdx);
      this.drawGlow(p.x, p.y, 0.9, '#c026d3', 0.55 + Math.sin(this.time * 3) * 0.1);
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const sIdx of g.grid.spawns) {
      const p = centre(g.grid, sIdx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(this.time * 1.5);
      ctx.setLineDash([0.18, 0.12]);
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = '#e879f9';
      ctx.beginPath();
      ctx.arc(0, 0, 0.34, 0, TAU);
      ctx.stroke();
      ctx.rotate(-this.time * 3);
      ctx.beginPath();
      ctx.arc(0, 0, 0.2, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  #drawCore() {
    const ctx = this.ctx;
    const g = this.game;
    const ratio = Math.max(0, g.lives / g.startLives);
    const color = ratio > 0.5 ? '#22d3ee' : ratio > 0.25 ? '#facc15' : '#ef4444';
    for (const e of g.grid.exits) {
      const p = centre(g.grid, e);
      const pulse = 1 + Math.sin(this.time * 2.4) * 0.06;
      ctx.globalCompositeOperation = 'lighter';
      this.drawGlow(p.x, p.y, 1.5 * pulse, color, 0.6);
      ctx.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.translate(p.x, p.y);
      // Lives ring
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.beginPath();
      ctx.arc(0, 0, 0.46, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 0.46, -Math.PI / 2, -Math.PI / 2 + TAU * ratio);
      ctx.stroke();
      // Crystal
      ctx.rotate(this.time * 0.6);
      polygonPath(ctx, 6, 0.28 * pulse);
      ctx.fillStyle = withAlpha(color, 0.25);
      ctx.fill();
      ctx.lineWidth = 0.05;
      ctx.stroke();
      ctx.rotate(-this.time * 1.4);
      polygonPath(ctx, 3, 0.14);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
  }

  #drawHover(view) {
    const ctx = this.ctx;
    const h = view.hover;
    if (!h) return;
    const { c, r } = h;
    if (view.buildType) {
      const def = TOWERS[view.buildType];
      const ok = view.preview?.ok;
      ctx.save();
      ctx.translate(c + 0.5, r + 0.5);
      if (ok || view.preview?.soft) {
        drawTower(ctx, view.buildType, def, { ghost: true, time: this.time });
        const st = def.levels[0];
        if (st.range) this.#rangeCircle(st.range, def.color, 0.08);
      }
      ctx.lineWidth = 0.05;
      ctx.strokeStyle = ok ? 'rgba(74, 222, 128, 0.9)' : 'rgba(239, 68, 68, 0.9)';
      ctx.strokeRect(-0.5, -0.5, 1, 1);
      if (!ok && !view.preview?.soft) {
        ctx.beginPath();
        ctx.moveTo(-0.25, -0.25);
        ctx.lineTo(0.25, 0.25);
        ctx.moveTo(0.25, -0.25);
        ctx.lineTo(-0.25, 0.25);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.lineWidth = 0.035;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.strokeRect(c + 0.02, r + 0.02, 0.96, 0.96);
    }
  }

  #rangeCircle(range, color, fillAlpha = 0.06) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(0, 0, range, 0, TAU);
    ctx.fillStyle = withAlpha(color, fillAlpha);
    ctx.fill();
    ctx.setLineDash([0.12, 0.1]);
    ctx.lineDashOffset = -this.time * 0.5;
    ctx.lineWidth = 0.04;
    ctx.strokeStyle = withAlpha(color, 0.7);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  #drawTowers(view) {
    const ctx = this.ctx;
    const g = this.game;
    // Glow pass
    ctx.globalCompositeOperation = 'lighter';
    for (const t of g.towers) {
      if (t.type === 'wall') continue;
      this.drawGlow(t.x, t.y, 0.75 + t.level * 0.08, t.def.color, 0.22);
      if (t.type === 'frost' && t.active) this.drawGlow(t.x, t.y, towerStats(t.def, t.level).range, '#60a5fa', 0.12);
    }
    ctx.globalCompositeOperation = 'source-over';

    for (const t of g.towers) {
      // Smoothly turn the turret towards its last target.
      let a = this.angles.get(t) ?? t.angle;
      let diff = t.angle - a;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      a += diff * Math.min(1, 0.25);
      this.angles.set(t, a);
      ctx.save();
      ctx.translate(t.x, t.y);
      if (t.type === 'frost' && t.active) {
        ctx.save();
        ctx.rotate(this.time * 0.3);
        ctx.setLineDash([0.2, 0.25]);
        ctx.lineWidth = 0.035;
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.45)';
        ctx.beginPath();
        ctx.arc(0, 0, towerStats(t.def, t.level).range, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      drawTower(ctx, t.type, t.def, { angle: a, level: t.level, recoil: t.recoil, time: this.time, active: t.active });
      if (view.selected === t) {
        const st = towerStats(t.def, t.level);
        if (st.range) this.#rangeCircle(st.range, t.def.color);
        ctx.lineWidth = 0.05;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeRect(-0.5, -0.5, 1, 1);
      }
      ctx.restore();
    }
  }

  #drawEnemies() {
    const ctx = this.ctx;
    const g = this.game;
    const list = [...g.enemies].sort((a, b) => Number(a.air) - Number(b.air));

    ctx.globalCompositeOperation = 'lighter';
    for (const e of list) this.drawGlow(e.x, e.y - (e.air ? 0.15 : 0), e.def.size * 2.6, e.def.color, 0.5);
    ctx.globalCompositeOperation = 'source-over';

    for (const e of list) {
      let angle = this.angles.get(e) ?? 0;
      if (Math.abs(e.vx) + Math.abs(e.vy) > 0.01) angle = Math.atan2(e.vy, e.vx);
      this.angles.set(e, angle);
      const bob = e.air ? Math.sin(this.time * 4 + e.id) * 0.05 - 0.15 : 0;
      ctx.save();
      if (e.air) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(e.x + 0.1, e.y + 0.2, e.def.size * 0.9, e.def.size * 0.45, 0, 0, TAU);
        ctx.fill();
      }
      ctx.translate(e.x, e.y + bob);
      drawEnemyBody(ctx, e.def, { angle, flash: e.hitFlash > 0, spin: this.time * (e.type === 'boss' ? 0.8 : 0.5) });
      if (e.slow > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, e.def.size + 0.08, 0, TAU);
        ctx.lineWidth = 0.04;
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.8)';
        ctx.stroke();
      }
      if (e.hp < e.maxHp) {
        const w = Math.max(0.5, e.def.size * 2);
        const y = -e.def.size - 0.16;
        const ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(-w / 2, y, w, 0.07);
        ctx.fillStyle = ratio > 0.5 ? '#4ade80' : ratio > 0.25 ? '#facc15' : '#f87171';
        ctx.fillRect(-w / 2, y, w * ratio, 0.07);
      }
      ctx.restore();
    }
  }

  #drawProjectiles() {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.game.projectiles) {
      if (p.kind === 'bolt') {
        const trail = this.trails.get(p) || [];
        trail.push({ x: p.x, y: p.y });
        if (trail.length > 6) trail.shift();
        this.trails.set(p, trail);
        ctx.beginPath();
        trail.forEach((q, k) => (k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.lineWidth = 0.07;
        ctx.strokeStyle = withAlpha(p.color, 0.6);
        ctx.stroke();
        this.drawGlow(p.x, p.y, 0.25, p.color, 0.9);
      } else if (p.kind === 'shell') {
        const lift = (p.z || 0) * 0.9;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 0.1, 0.05, 0, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        this.drawGlow(p.x, p.y - lift, 0.32 + lift * 0.15, p.color, 0.9);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  #drawEffects() {
    const ctx = this.ctx;
    const fx = this.effects;
    ctx.globalCompositeOperation = 'lighter';
    for (const r of fx.rings) {
      const t = 1 - r.life / r.max;
      const eased = 1 - (1 - t) ** 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(0.01, r.radius * eased), 0, TAU);
      ctx.lineWidth = r.width * (1 - t * 0.5);
      ctx.strokeStyle = withAlpha(r.color, 0.8 * (1 - t));
      ctx.stroke();
    }
    for (const l of fx.lines) {
      const a = l.life / l.max;
      for (const [w, col] of [
        [l.width * 2.2, withAlpha(l.color, 0.35 * a)],
        [l.width * 0.6, `rgba(255,255,255,${0.9 * a})`],
      ]) {
        ctx.beginPath();
        for (const [p, q] of l.segs) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
        }
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.strokeStyle = col;
        ctx.stroke();
      }
    }
    for (const p of fx.particles) {
      const a = Math.max(0, p.life / p.max);
      this.drawGlow(p.x, p.y, p.size * 3, p.color, a);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  #drawTexts() {
    const ctx = this.ctx;
    const s = this.scale * this.dpr;
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(Math.max(11, this.scale * 0.32) * this.dpr)}px Inter, system-ui, sans-serif`;
    for (const t of this.effects.texts) {
      ctx.globalAlpha = Math.min(1, (t.life / t.max) * 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.value, t.x * s, t.y * s);
    }
    ctx.globalAlpha = 1;
  }
}
