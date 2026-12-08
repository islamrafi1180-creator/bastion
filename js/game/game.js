// The game simulation. It has no knowledge of the DOM, canvas or audio:
// it just updates numbers and emits events ("kill", "build", "beam"…) that the
// renderer and sound system listen to. That makes it possible to run whole
// games headlessly in tests and in the balancing script.

import { TOWERS, ENEMIES, DIFFICULTY, MAX_WAVE, SELL_REFUND, mapById } from '../config.js';
import { parseMap, centre, index, CELL } from '../core/grid.js';
import { computeField, nextStep, nearestExit, tracePath, checkPlacement, routeLength } from '../core/pathfinding.js';
import { buildWave, spawnSchedule, clearBonus } from '../core/waves.js';
import { damageAfterArmour, chooseTarget, chainTargets, leadPosition, towerStats, inRange, canHit } from '../core/combat.js';
import { rng } from '../core/rng.js';

export const STEP = 1 / 60;
export const WAVE_BREAK = 12; // seconds between waves when auto-start is on
const CHAIN_JUMP = 1.8;
const BOLT_SPEED = 10;
const SHELL_TIME = 0.8;
const HEAL_RADIUS = 1.6;
const HEAL_EVERY = 1.5;

export class Game {
  constructor({ mapId = 'open-field', difficulty = 'normal', endless = false, seed = 1, autoStart = true, recordEvents = true } = {}) {
    this.map = mapById(mapId);
    this.difficulty = difficulty;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    this.endless = endless;
    this.grid = parseMap(this.map.layout);
    this.field = computeField(this.grid);
    this.paths = this.#tracePaths();
    this.gold = this.diff.startGold + (this.map.bonusGold || 0);
    this.lives = this.diff.lives;
    this.startLives = this.diff.lives;
    this.wave = 0;
    this.maxWave = endless ? Infinity : MAX_WAVE;
    this.state = 'prep'; // prep → running → won | lost
    this.time = 0;
    this.enemies = [];
    this.towers = [];
    this.projectiles = [];
    this.towerAt = new Map();
    this.schedule = [];
    this.waveRemaining = new Map();
    this.countdown = null;
    this.autoStart = autoStart;
    this.recordEvents = recordEvents;
    this.events = [];
    this.score = 0;
    this.rand = rng(seed);
    this.nextId = 1;
    this.stats = { kills: 0, leaks: 0, built: 0, goldEarned: 0, goldSpent: 0, damageByType: {}, longestRoute: this.routeLength };
  }

  // ---- events ------------------------------------------------------------------------

  emit(type, data = {}) {
    if (this.recordEvents && this.events.length < 4000) this.events.push({ ...data, type });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---- derived info ----------------------------------------------------------------------

  get routeLength() {
    return routeLength(this.grid, this.field);
  }

  get nextWave() {
    return this.wave < this.maxWave ? buildWave(this.wave + 1) : null;
  }

  get over() {
    return this.state === 'won' || this.state === 'lost';
  }

  /** Can the player call the next wave right now? */
  get canCallWave() {
    return !this.over && this.wave < this.maxWave && (this.state === 'prep' || this.countdown !== null || (!this.autoStart && this.schedule.length === 0));
  }

  get earlyBonus() {
    return this.countdown ? Math.ceil(this.countdown * this.diff.gold) : 0;
  }

  #tracePaths(grid = this.grid, field = this.field) {
    return grid.spawns.map((s) => tracePath(grid, field, s));
  }

  // ---- waves ---------------------------------------------------------------------------------

  startNextWave() {
    if (!this.canCallWave) return false;
    const bonus = this.earlyBonus;
    if (bonus > 0) {
      this.#earn(bonus);
      this.emit('early', { bonus });
    }
    this.wave++;
    const wave = buildWave(this.wave);
    const events = spawnSchedule(wave, this.grid.spawns.length);
    for (const ev of events) this.schedule.push({ ...ev, time: this.time + ev.time, hpMult: wave.hpMult, wave: this.wave });
    this.schedule.sort((a, b) => a.time - b.time);
    this.waveRemaining.set(this.wave, events.length);
    this.state = 'running';
    this.countdown = null;
    this.emit('wave', { n: this.wave, boss: wave.boss, air: wave.air });
    return true;
  }

  // ---- main update ----------------------------------------------------------------------------

  update(dt = STEP) {
    if (this.over) return;
    this.time += dt;

    while (this.schedule.length && this.schedule[0].time <= this.time) {
      const s = this.schedule.shift();
      this.#spawn(s.type, s.spawn, s.hpMult, s.wave);
    }

    if (this.state === 'running' && !this.schedule.length && this.countdown === null && this.wave < this.maxWave && this.autoStart) {
      this.countdown = WAVE_BREAK;
    }
    if (this.countdown !== null) {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0; // still "counting", so startNextWave allows it (with no early bonus)
        this.startNextWave();
      }
    }

    for (const e of this.enemies) if (!e.dead) this.#updateEnemy(e, dt);
    for (const t of this.towers) if (t.type !== 'wall') this.#updateTower(t, dt);
    this.projectiles = this.projectiles.filter((p) => this.#updateProjectile(p, dt));
    this.enemies = this.enemies.filter((e) => !e.dead);

    if (this.lives <= 0) {
      this.lives = 0;
      this.state = 'lost';
      this.emit('lost');
    } else if (this.wave >= this.maxWave && !this.schedule.length && !this.enemies.length) {
      this.state = 'won';
      this.score += this.lives * 50;
      this.emit('won');
    }
  }

  // ---- enemies ----------------------------------------------------------------------------------

  #spawn(type, spawnIndex, hpMult, wave, at = null) {
    const def = ENEMIES[type];
    const cell = this.grid.spawns[spawnIndex % this.grid.spawns.length];
    const start = at ? { x: at.x, y: at.y } : centre(this.grid, cell);
    const hp = def.hp * hpMult * this.diff.hp;
    const e = {
      id: this.nextId++,
      type,
      def,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      hp,
      maxHp: hp,
      speed: def.speed * (at ? 1 : this.rand.range(0.95, 1.05)),
      armour: def.armour || 0,
      air: Boolean(def.air),
      reward: Math.max(1, Math.round(def.reward * this.diff.gold)),
      slow: 0,
      slowTime: 0,
      healTimer: HEAL_EVERY,
      wave,
      hitFlash: 0,
      from: at ? at.from : cell,
      to: -1,
      remaining: 0,
    };
    if (e.air) {
      const exit = centre(this.grid, nearestExit(this.grid, cell));
      e.tx = exit.x;
      e.ty = exit.y;
    } else {
      e.to = at ? at.to : nextStep(this.grid, this.field, e.from);
    }
    this.enemies.push(e);
    if (!at) this.emit('spawn', { x: e.x, y: e.y, enemy: type });
    return e;
  }

  #updateEnemy(e, dt) {
    if (e.slowTime > 0) {
      e.slowTime -= dt;
      if (e.slowTime <= 0) e.slow = 0;
    }
    if (e.hitFlash > 0) e.hitFlash -= dt;

    if (e.def.heal) {
      e.healTimer -= dt;
      if (e.healTimer <= 0) {
        e.healTimer = HEAL_EVERY;
        let healed = false;
        for (const o of this.enemies) {
          if (o === e || o.dead || o.hp >= o.maxHp) continue;
          if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= HEAL_RADIUS ** 2) {
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * e.def.heal);
            healed = true;
          }
        }
        if (healed) this.emit('heal', { x: e.x, y: e.y, r: HEAL_RADIUS });
      }
    }

    let step = e.speed * (1 - e.slow) * dt;
    const px = e.x;
    const py = e.y;

    if (e.air) {
      const dx = e.tx - e.x;
      const dy = e.ty - e.y;
      const d = Math.hypot(dx, dy);
      if (d <= step) return this.#leak(e);
      e.x += (dx / d) * step;
      e.y += (dy / d) * step;
      e.remaining = d;
    } else {
      // Walk from cell centre to cell centre, possibly crossing several in one step at high speed.
      while (step > 0) {
        if (this.grid.cells[e.from] === CELL.EXIT) return this.#leak(e);
        if (e.to < 0) e.to = nextStep(this.grid, this.field, e.from);
        if (e.to < 0) return this.#leak(e); // shouldn't happen: placement rules keep a route open
        const t = centre(this.grid, e.to);
        const dx = t.x - e.x;
        const dy = t.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d <= step) {
          e.x = t.x;
          e.y = t.y;
          step -= d;
          e.from = e.to;
          e.to = this.grid.cells[e.from] === CELL.EXIT ? e.from : nextStep(this.grid, this.field, e.from);
          if (this.grid.cells[e.from] === CELL.EXIT) return this.#leak(e);
        } else {
          e.x += (dx / d) * step;
          e.y += (dy / d) * step;
          step = 0;
        }
      }
      const t = centre(this.grid, e.to);
      e.remaining = this.field[e.to] + Math.hypot(t.x - e.x, t.y - e.y);
    }
    e.vx = (e.x - px) / dt;
    e.vy = (e.y - py) / dt;
  }

  #leak(e) {
    e.dead = true;
    e.leaked = true;
    const cost = e.def.lives || 1;
    this.lives -= cost;
    this.stats.leaks++;
    this.#waveDone(e.wave);
    this.emit('leak', { x: e.x, y: e.y, cost, enemy: e.type });
  }

  #damage(e, raw, tower, pierce = false) {
    if (e.dead) return;
    const dmg = damageAfterArmour(raw, e.armour, pierce);
    const dealt = Math.min(dmg, e.hp);
    e.hp -= dmg;
    e.hitFlash = 0.08;
    if (tower) {
      tower.damage += dealt;
      this.stats.damageByType[tower.type] = (this.stats.damageByType[tower.type] || 0) + dealt;
    }
    if (e.hp <= 0) this.#kill(e, tower);
  }

  #kill(e, tower) {
    e.dead = true;
    this.stats.kills++;
    this.#earn(e.reward);
    this.score += e.reward * 10;
    if (tower) tower.kills++;
    this.emit('kill', { x: e.x, y: e.y, enemy: e.type, color: e.def.color, size: e.def.size, reward: e.reward, boss: e.type === 'boss' });
    if (e.def.splits) {
      const remaining = this.waveRemaining.get(e.wave) || 0;
      this.waveRemaining.set(e.wave, remaining + e.def.splits);
      for (let k = 0; k < e.def.splits; k++) {
        const offset = (k - (e.def.splits - 1) / 2) * 0.25;
        const s = this.#spawn('shard', 0, e.maxHp / (e.def.hp * this.diff.hp), e.wave, {
          x: e.x + offset * (e.vy ? 1 : 0),
          y: e.y + offset * (e.vx ? 1 : 0),
          from: e.from,
          to: e.to,
        });
        s.remaining = e.remaining;
      }
    }
    this.#waveDone(e.wave);
  }

  #waveDone(wave) {
    const left = (this.waveRemaining.get(wave) || 0) - 1;
    this.waveRemaining.set(wave, left);
    if (left === 0) {
      const bonus = Math.round(clearBonus(wave) * this.diff.gold);
      this.#earn(bonus);
      this.score += wave * 25;
      this.emit('cleared', { wave, bonus });
    }
  }

  #earn(amount) {
    this.gold += amount;
    this.stats.goldEarned += amount;
  }

  // ---- towers ----------------------------------------------------------------------------------

  #updateTower(t, dt) {
    const s = towerStats(t.def, t.level);
    t.cooldown -= dt;
    if (t.recoil > 0) t.recoil -= dt;

    if (t.type === 'frost') {
      let any = false;
      for (const e of this.enemies) {
        if (e.dead || !canHit(t.def, e) || !inRange(t, e, s.range)) continue;
        any = true;
        if (s.slow >= e.slow) {
          e.slow = s.slow;
          e.slowTime = 0.3;
        }
        this.#damage(e, s.dps * dt, t, true);
      }
      t.active = any;
      return;
    }

    if (t.cooldown > 0) return;
    const target = chooseTarget(t, this.enemies, t.mode, s.range, t.def);
    if (!target) return;
    t.cooldown = 1 / s.rate;
    t.angle = Math.atan2(target.y - t.y, target.x - t.x);
    t.recoil = 0.12;

    if (t.type === 'pulse') {
      this.projectiles.push({ kind: 'bolt', x: t.x, y: t.y, target, tx: target.x, ty: target.y, damage: s.damage, tower: t, color: t.def.color });
      this.emit('shoot', { tower: 'pulse', x: t.x, y: t.y });
    } else if (t.type === 'arc') {
      const chain = chainTargets(target, this.enemies, s.chains, CHAIN_JUMP, t.def);
      const points = [{ x: t.x, y: t.y }, ...chain.map((e) => ({ x: e.x, y: e.y }))];
      chain.forEach((e, k) => this.#damage(e, s.damage * 0.8 ** k, t));
      this.emit('chain', { points, color: t.def.color });
    } else if (t.type === 'mortar') {
      const aim = leadPosition(target, SHELL_TIME);
      this.projectiles.push({
        kind: 'shell',
        x: t.x,
        y: t.y,
        sx: t.x,
        sy: t.y,
        ex: aim.x,
        ey: aim.y,
        t: 0,
        damage: s.damage,
        splash: s.splash,
        tower: t,
        color: t.def.color,
      });
      this.emit('shoot', { tower: 'mortar', x: t.x, y: t.y });
    } else if (t.type === 'lance') {
      this.#damage(target, s.damage * (target.air ? 1.5 : 1), t, true);
      this.emit('beam', { x1: t.x, y1: t.y, x2: target.x, y2: target.y, color: t.def.color });
    }
  }

  #updateProjectile(p, dt) {
    if (p.kind === 'bolt') {
      if (!p.target.dead) {
        p.tx = p.target.x;
        p.ty = p.target.y;
      }
      const dx = p.tx - p.x;
      const dy = p.ty - p.y;
      const d = Math.hypot(dx, dy);
      const step = BOLT_SPEED * dt;
      if (d <= step) {
        if (!p.target.dead) {
          this.#damage(p.target, p.damage, p.tower);
          this.emit('hit', { x: p.tx, y: p.ty, color: p.color });
        }
        return false;
      }
      p.x += (dx / d) * step;
      p.y += (dy / d) * step;
      return true;
    }
    if (p.kind === 'shell') {
      p.t += dt / SHELL_TIME;
      p.x = p.sx + (p.ex - p.sx) * Math.min(1, p.t);
      p.y = p.sy + (p.ey - p.sy) * Math.min(1, p.t);
      p.z = Math.sin(Math.min(1, p.t) * Math.PI); // height, for drawing the arc
      if (p.t < 1) return true;
      for (const e of this.enemies) {
        if (e.dead || e.air) continue;
        const d = Math.hypot(e.x - p.ex, e.y - p.ey);
        if (d <= p.splash) this.#damage(e, p.damage * (1 - 0.5 * (d / p.splash)), p.tower);
      }
      this.emit('explosion', { x: p.ex, y: p.ey, r: p.splash, color: p.color });
      return false;
    }
    return false;
  }

  /** Cells ground enemies are on or heading to; towers can't be placed there. */
  #occupied() {
    const set = new Set();
    for (const e of this.enemies) {
      if (e.dead || e.air) continue;
      set.add(e.from);
      if (e.to >= 0) set.add(e.to);
    }
    return set;
  }

  canBuild(type, c, r) {
    const def = TOWERS[type];
    if (!def) return { ok: false, reason: 'Unknown tower' };
    if (this.over) return { ok: false, reason: 'The game is over' };
    const i = index(this.grid, c, r);
    if (c < 0 || r < 0 || c >= this.grid.cols || r >= this.grid.rows) return { ok: false, reason: 'Outside the map' };
    const placement = checkPlacement(this.grid, i, this.#occupied());
    if (!placement.ok) return placement;
    if (this.gold < def.levels[0].cost)
      return { ok: false, reason: 'Not enough gold', paths: placement.grid.spawns.map((s) => tracePath(placement.grid, placement.field, s)), soft: true };
    return { ...placement, paths: placement.grid.spawns.map((s) => tracePath(placement.grid, placement.field, s)) };
  }

  build(type, c, r) {
    const check = this.canBuild(type, c, r);
    if (!check.ok) {
      this.emit('denied', { reason: check.reason });
      return null;
    }
    const def = TOWERS[type];
    const cost = def.levels[0].cost;
    this.grid = check.grid;
    this.field = check.field;
    this.paths = check.paths;
    this.stats.longestRoute = Math.max(this.stats.longestRoute, this.routeLength);
    const i = index(this.grid, c, r);
    const tower = {
      id: this.nextId++,
      type,
      def,
      level: 1,
      c,
      r,
      x: c + 0.5,
      y: r + 0.5,
      cell: i,
      cooldown: 0,
      recoil: 0,
      mode: 'first',
      angle: -Math.PI / 2,
      spent: cost,
      kills: 0,
      damage: 0,
      builtWave: this.wave,
    };
    this.towers.push(tower);
    this.towerAt.set(i, tower);
    this.gold -= cost;
    this.stats.built++;
    this.stats.goldSpent += cost;
    this.emit('build', { x: tower.x, y: tower.y, tower: type, color: def.color });
    return tower;
  }

  upgradeCost(tower) {
    const next = tower.def.levels[tower.level];
    return next ? next.cost : null;
  }

  upgrade(tower) {
    const cost = this.upgradeCost(tower);
    if (cost === null || this.gold < cost || this.over) return false;
    this.gold -= cost;
    tower.level++;
    tower.spent += cost;
    this.stats.goldSpent += cost;
    this.emit('upgrade', { x: tower.x, y: tower.y, level: tower.level, color: tower.def.color });
    return true;
  }

  /** Full refund for anything built before the first wave, so you can plan freely. */
  sellValue(tower) {
    return this.wave === 0 ? tower.spent : Math.floor(tower.spent * SELL_REFUND);
  }

  sell(tower) {
    if (this.over || !this.towers.includes(tower)) return false;
    const value = this.sellValue(tower);
    this.gold += value;
    this.towers = this.towers.filter((t) => t !== tower);
    this.towerAt.delete(tower.cell);
    const cells = this.grid.cells.slice();
    cells[tower.cell] = CELL.OPEN;
    this.grid = { ...this.grid, cells };
    this.field = computeField(this.grid);
    this.paths = this.#tracePaths();
    // Enemies re-route at their next cell, so nothing else to do.
    this.emit('sell', { x: tower.x, y: tower.y, value });
    return true;
  }

  setMode(tower, mode) {
    tower.mode = mode;
  }

  towerOn(c, r) {
    return this.towerAt.get(index(this.grid, c, r)) || null;
  }
}
