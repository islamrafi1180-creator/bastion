// Bastion entry point: owns the game loop and connects the simulation,
// renderer, sound, HUD and menus.

import { Game, STEP } from './game/game.js';
import { Bot } from './game/bot.js';
import { Renderer } from './render/renderer.js';
import { Sound } from './audio/sound.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { TOWERS, TOWER_ORDER, TARGET_MODES } from './config.js';
import { loadSave, writeSave, recordResult, hasSave } from './core/storage.js';

class App {
  constructor() {
    this.save = loadSave();
    // First visit: respect the system "reduce motion" setting.
    if (!hasSave() && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) this.save.settings.shake = false;
    this.sound = new Sound();
    this.sound.setVolume(this.save.settings);

    this.canvas = document.getElementById('game');
    this.stage = document.getElementById('stage');
    this.renderer = new Renderer(this.canvas);
    this.ui = { buildType: null, previewType: null, selected: null, hover: null, preview: null, speed: 1, paused: false, muted: false };

    const root = document.getElementById('app');
    this.hud = new Hud(root, {
      nextWave: () => this.callWave(),
      setSpeed: (s) => (this.ui.speed = s),
      togglePause: () => this.togglePause(),
      toggleSound: () => this.toggleMute(),
      openMenu: () => this.openMenu(),
      selectBuild: (type) => this.selectBuild(type),
      previewType: (type) => (this.ui.previewType = type),
      setMode: (t, m) => this.game.setMode(t, m),
      upgrade: (t) => this.game.upgrade(t),
      sell: (t) => this.sell(t),
    });
    this.stage.append(this.hud.banner, this.hud.toasts);
    this.pausedBadge = document.getElementById('paused-badge');
    this.screens = new Screens(document.getElementById('overlay'), this);

    this.#bindInput();
    window.addEventListener('resize', () => this.renderer.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'game' && !this.game.over) this.ui.paused = true;
    });

    this.demo();
    this.last = performance.now();
    this.acc = 0;
    requestAnimationFrame((t) => this.#loop(t));
  }

  // ---- modes --------------------------------------------------------------------------------

  /** Title screen: a bot plays a real game in the background. */
  demo() {
    this.mode = 'title';
    document.body.classList.add('in-menu');
    this.game = new Game({ mapId: 'open-field', difficulty: 'easy', seed: Math.floor(Math.random() * 1e6) });
    this.bot = new Bot(this.game, { maze: true, thinkEvery: 0.6 });
    this.#resetUi();
    this.renderer.setGame(this.game);
    this.screens.title();
  }

  startGame(mapId, difficulty, endless) {
    this.sound.unlock();
    this.lastSetup = { mapId, difficulty, endless };
    this.mode = 'game';
    document.body.classList.remove('in-menu');
    this.game = new Game({ mapId, difficulty, endless, seed: Math.floor(Math.random() * 1e6), autoStart: this.save.settings.autoStart });
    this.bot = null;
    this.finished = false;
    this.#resetUi();
    this.screens.close();
    this.hud.invalidate();
    // The canvas container changes size when the HUD appears, so measure after layout.
    requestAnimationFrame(() => this.renderer.setGame(this.game));
    this.renderer.setGame(this.game);
    this.hud.showBanner(this.game.map.name, 'Build your defences, then start wave 1');
    if (!this.save.seenHelp) {
      setTimeout(() => this.mode === 'game' && this.hud.toast('Tip: pick a tower below (keys 1–6), then click the map to build.', 'info', 6000), 2600);
      this.save.seenHelp = true;
      writeSave(this.save);
    }
  }

  restart() {
    const s = this.lastSetup || { mapId: 'open-field', difficulty: 'normal', endless: false };
    this.startGame(s.mapId, s.difficulty, s.endless);
  }

  quitToTitle() {
    this.demo();
  }

  openMenu() {
    if (this.mode !== 'game' || this.game.over) return;
    this.ui.buildType = null;
    this.screens.pause();
  }

  resumeFromMenu() {
    this.screens.close();
    this.ui.paused = false;
  }

  togglePause() {
    if (this.mode !== 'game' || this.game.over) return;
    this.ui.paused = !this.ui.paused;
  }

  toggleMute() {
    this.sound.unlock();
    this.ui.muted = !this.ui.muted;
    this.sound.setVolume({ master: this.ui.muted ? 0 : this.save.settings.master });
  }

  setSetting(key, value) {
    this.save.settings[key] = value;
    writeSave(this.save);
    if (['master', 'sfx', 'music', 'musicOn'].includes(key)) {
      this.sound.unlock();
      this.sound.setVolume({ [key]: key === 'master' && this.ui.muted ? 0 : value });
    }
    if (key === 'autoStart' && this.game) this.game.autoStart = value;
  }

  clearRecords() {
    this.save.records = {};
    writeSave(this.save);
  }

  #resetUi() {
    Object.assign(this.ui, { buildType: null, previewType: null, selected: null, hover: null, preview: null, paused: false, speed: 1 });
    this.acc = 0;
  }

  // ---- actions --------------------------------------------------------------------------------

  callWave() {
    if (this.game.startNextWave()) this.sound.unlock();
  }

  selectBuild(type) {
    this.sound.unlock();
    this.ui.buildType = this.ui.buildType === type ? null : type;
    this.ui.selected = null;
    this.sound.play('click');
  }

  sell(tower) {
    this.game.sell(tower);
    this.ui.selected = null;
  }

  #clickCell(cell) {
    if (!cell || this.mode !== 'game' || this.game.over) return;
    if (this.ui.buildType) {
      this.game.build(this.ui.buildType, cell.c, cell.r);
      return;
    }
    this.ui.selected = this.game.towerOn(cell.c, cell.r);
    if (this.ui.selected) this.sound.play('click');
  }

  // ---- input ----------------------------------------------------------------------------------------

  #bindInput() {
    const cv = this.canvas;
    const setHover = (e) => (this.ui.hover = this.mode === 'game' ? this.renderer.cellAt(e.clientX, e.clientY) : null);
    cv.addEventListener('pointermove', setHover);
    cv.addEventListener('pointerleave', () => (this.ui.hover = null));
    cv.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      if (e.button === 2) return;
      setHover(e);
      this.#clickCell(this.ui.hover);
      if (e.pointerType !== 'mouse') this.ui.hover = null;
    });
    cv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.ui.buildType = null;
      this.ui.selected = null;
    });

    document.addEventListener('keydown', (e) => {
      this.sound.unlock();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest('input, select, textarea')) return;
      if (this.screens.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.screens.escape();
        }
        return;
      }
      if (this.mode !== 'game') return;
      const key = e.key.toLowerCase();
      const type = TOWER_ORDER.find((t) => TOWERS[t].key === key);
      const sel = this.ui.selected;
      if (type) this.selectBuild(type);
      else if (key === 'escape') {
        if (this.ui.buildType || sel) {
          this.ui.buildType = null;
          this.ui.selected = null;
        } else this.openMenu();
      } else if (key === ' ' || key === 'p') {
        e.preventDefault();
        this.togglePause();
      } else if (key === 'f') this.ui.speed = (this.ui.speed % 3) + 1;
      else if (key === 'n') this.callWave();
      else if (key === 'm') this.toggleMute();
      else if (key === 'u' && sel) this.game.upgrade(sel);
      else if ((key === 's' || key === 'delete' || key === 'backspace') && sel) this.sell(sel);
      else if (key === 't' && sel && sel.type !== 'wall' && sel.type !== 'frost')
        this.game.setMode(sel, TARGET_MODES[(TARGET_MODES.indexOf(sel.mode) + 1) % TARGET_MODES.length]);
      else return;
      e.preventDefault();
    });
  }

  // ---- loop -------------------------------------------------------------------------------------------

  #loop(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const g = this.game;

    if (this.mode === 'title') {
      this.bot.update(dt);
      if (g.state === 'prep' && g.towers.length >= 3) g.startNextWave();
      g.update(dt);
      this.renderer.handle(g.drainEvents(), { goldText: false });
      if (g.over) this.demo();
    } else if (!this.ui.paused && !this.screens.current) {
      this.acc += dt * this.ui.speed;
      let steps = 0;
      while (this.acc >= STEP && steps++ < 12) {
        g.update(STEP);
        this.acc -= STEP;
      }
      if (steps >= 12) this.acc = 0; // too slow to keep up: drop time rather than spiral
      const events = g.drainEvents();
      this.renderer.handle(events, { goldText: this.save.settings.goldText });
      this.sound.handle(events);
      this.#onEvents(events);
    } else {
      const events = g.drainEvents(); // e.g. "denied" while paused
      this.sound.handle(events);
      this.#onEvents(events);
    }

    if (this.mode === 'game') {
      if (this.ui.selected && !g.towers.includes(this.ui.selected)) this.ui.selected = null;
      const h = this.ui.hover;
      this.ui.preview = h && this.ui.buildType ? g.canBuild(this.ui.buildType, h.c, h.r) : null;
      this.hud.update(g, this.ui);
      this.pausedBadge.hidden = !this.ui.paused || Boolean(this.screens.current);
    }

    const s = this.save.settings;
    this.renderer.render(this.ui.paused && this.mode === 'game' ? 0 : dt, {
      hover: this.ui.hover,
      buildType: this.ui.buildType,
      preview: this.ui.preview,
      selected: this.ui.selected,
      showRoute: s.showRoute || Boolean(this.ui.buildType),
      shake: s.shake,
      quality: s.quality,
    });
    requestAnimationFrame((t) => this.#loop(t));
  }

  #onEvents(events) {
    for (const ev of events) {
      if (ev.type === 'wave') {
        const sub = ev.boss ? 'Boss incoming. It costs 5 lives if it gets through.' : ev.air ? 'Air raid! Flyers ignore your maze.' : '';
        this.hud.showBanner(`Wave ${ev.n}`, sub, ev.boss ? 'boss' : ev.air ? 'air' : '');
      } else if (ev.type === 'denied') {
        this.hud.toast(ev.reason, 'bad');
      } else if (ev.type === 'early') {
        this.hud.toast(`Called early: +${ev.bonus} gold`, 'good');
      } else if (ev.type === 'cleared' && ev.wave % 5 === 0) {
        this.hud.toast(`Wave ${ev.wave} cleared: +${ev.bonus} gold`, 'good');
      } else if (ev.type === 'won' || ev.type === 'lost') {
        this.#finish();
      }
    }
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    this.ui.buildType = null;
    this.ui.selected = null;
    const g = this.game;
    const result = recordResult(this.save.records, {
      mapId: g.map.id,
      difficulty: g.difficulty,
      endless: g.endless,
      wave: g.wave,
      state: g.state,
      score: g.score,
      lives: g.lives,
      startLives: g.startLives,
    });
    writeSave(this.save);
    this.hud.showBanner(g.state === 'won' ? 'Victory!' : 'Core destroyed', '', g.state === 'won' ? 'won' : 'boss');
    setTimeout(() => this.screens.results(g, result), 1800);
  }
}

window.bastion = new App();
