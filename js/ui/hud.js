// The in-game interface around the canvas: top bar, build bar, wave preview
// and the tower inspector. DOM text is only touched when a value changes.

import { TOWERS, ENEMIES, TOWER_ORDER, TARGET_MODES, TARGET_LABELS } from '../config.js';
import { towerStats } from '../core/combat.js';
import { waveSummary } from '../core/waves.js';
import { drawTower, drawEnemyBody, iconCanvas } from '../render/shapes.js';
import { h, icon, fill } from './dom.js';

const STAT_LABELS = {
  damage: 'Damage',
  dps: 'Damage / sec',
  range: 'Range (tiles)',
  rate: 'Shots / sec',
  slow: 'Slow',
  chains: 'Targets',
  splash: 'Splash (tiles)',
};

export function towerIcon(type, size = 40) {
  return iconCanvas((ctx) => drawTower(ctx, type, TOWERS[type], { angle: -Math.PI / 4, level: 1, time: 0.6 }), size);
}

export function enemyIcon(type, size = 30) {
  const def = ENEMIES[type];
  return iconCanvas((ctx) => {
    ctx.scale(0.36 / Math.max(def.size, 0.2), 0.36 / Math.max(def.size, 0.2));
    drawEnemyBody(ctx, def, { angle: 0 });
  }, size);
}

function formatStat(key, value) {
  if (key === 'slow') return `${Math.round(value * 100)}%`;
  return String(value);
}

export class Hud {
  constructor(root, actions) {
    this.actions = actions;
    this.cache = new Map();

    // ---- top bar ----
    this.lives = h('strong', { class: 'mono' });
    this.gold = h('strong', { class: 'mono' });
    this.waveText = h('strong', { class: 'mono' });
    this.score = h('strong', { class: 'mono' });
    this.nextBtn = h('button', { class: 'btn btn-wave', onclick: () => actions.nextWave() });
    this.speedBtns = [1, 2, 3].map((s) =>
      h('button', { class: 'seg', onclick: () => actions.setSpeed(s), 'aria-label': `Speed ${s}x`, title: `Speed ${s}x (F)` }, `${s}x`),
    );
    this.pauseBtn = h('button', { class: 'icon-btn', onclick: () => actions.togglePause(), 'aria-label': 'Pause', title: 'Pause (Space)' }, icon('pause'));
    this.soundBtn = h('button', { class: 'icon-btn', onclick: () => actions.toggleSound(), 'aria-label': 'Toggle sound', title: 'Sound (M)' });
    this.mapName = h('span', { class: 'map-name' });

    this.topbar = h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'brand-mini' }, h('span', { class: 'logo-mark' }), h('span', {}, 'BASTION'), this.mapName),
      h(
        'div',
        { class: 'stats' },
        h('div', { class: 'stat lives', title: 'Lives: enemies that reach your core take these' }, icon('heart', 18), this.lives),
        h('div', { class: 'stat gold', title: 'Gold: earned by defeating enemies and clearing waves' }, icon('coin', 18), this.gold),
        h('div', { class: 'stat wave', title: 'Wave' }, icon('wave', 18), this.waveText),
        h('div', { class: 'stat score', title: 'Score' }, icon('star', 18), this.score),
      ),
      h(
        'div',
        { class: 'controls' },
        this.nextBtn,
        h('div', { class: 'segmented', role: 'group', 'aria-label': 'Game speed' }, this.speedBtns),
        this.pauseBtn,
        this.soundBtn,
        h('button', { class: 'icon-btn', onclick: () => actions.openMenu(), 'aria-label': 'Menu', title: 'Menu (Esc)' }, icon('menu')),
      ),
    );

    // ---- build bar ----
    this.cards = TOWER_ORDER.map((type) => {
      const def = TOWERS[type];
      const cost = h('span', { class: 'card-cost mono' }, icon('coin', 13), def.levels[0].cost);
      const card = h(
        'button',
        {
          class: 'build-card',
          style: { '--c': def.color },
          title: `${def.name}: ${def.blurb} (${def.key})`,
          onclick: () => actions.selectBuild(type),
          onmouseenter: () => actions.previewType(type),
          onmouseleave: () => actions.previewType(null),
        },
        h('span', { class: 'hotkey' }, def.key),
        towerIcon(type, 44),
        h('span', { class: 'card-name' }, def.name),
        cost,
      );
      return { type, card };
    });
    this.buildbar = h(
      'nav',
      { class: 'buildbar', 'aria-label': 'Build' },
      this.cards.map((c) => c.card),
    );

    // ---- side panel ----
    this.wavePanel = h('section', { class: 'panel wave-panel' });
    this.inspector = h('section', { class: 'panel inspector' });
    this.side = h('aside', { class: 'side' }, this.wavePanel, this.inspector);

    // ---- stage overlays ----
    this.banner = h('div', { class: 'banner', 'aria-live': 'polite' });
    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });

    root.append(this.topbar, this.side, this.buildbar);
  }

  /** Text helper that only writes to the DOM when the value changes. */
  #set(el, key, value) {
    if (this.cache.get(key) === value) return;
    this.cache.set(key, value);
    el.textContent = value;
  }

  update(game, ui) {
    this.#set(this.lives, 'lives', game.lives);
    this.#set(this.gold, 'gold', game.gold);
    this.#set(this.waveText, 'wave', `${game.wave}${Number.isFinite(game.maxWave) ? ` / ${game.maxWave}` : ''}`);
    this.#set(this.score, 'score', game.score.toLocaleString());
    this.#set(this.mapName, 'map', `${game.map.name} · ${game.diff.name}`);
    this.lives.parentElement.classList.toggle('danger', game.lives <= Math.max(3, game.startLives * 0.25));

    // Next wave button
    let label;
    let enabled = game.canCallWave;
    if (game.over) {
      label = game.state === 'won' ? 'Victory!' : 'Defeated';
      enabled = false;
    } else if (game.state === 'prep') label = 'Start wave 1';
    else if (game.countdown !== null) label = `Wave ${game.wave + 1} in ${Math.ceil(game.countdown)}s · call now +${game.earlyBonus}`;
    else if (game.canCallWave) label = `Start wave ${game.wave + 1}`;
    else if (game.wave >= game.maxWave) label = 'Final wave!';
    else label = `Wave ${game.wave} in progress`;
    this.#set(this.nextBtn, 'next', label);
    this.nextBtn.disabled = !enabled;
    this.nextBtn.classList.toggle('ready', enabled && (game.state === 'prep' || !game.autoStart));

    this.speedBtns.forEach((b, k) => b.classList.toggle('active', ui.speed === k + 1));
    const pauseKey = ui.paused ? 'paused' : 'running';
    if (this.cache.get('pause') !== pauseKey) {
      this.cache.set('pause', pauseKey);
      fill(this.pauseBtn, icon(ui.paused ? 'play' : 'pause'));
      this.pauseBtn.setAttribute('aria-label', ui.paused ? 'Resume' : 'Pause');
    }
    const soundKey = ui.muted ? 'muted' : 'on';
    if (this.cache.get('sound') !== soundKey) {
      this.cache.set('sound', soundKey);
      fill(this.soundBtn, icon(ui.muted ? 'mute' : 'sound'));
    }

    for (const { type, card } of this.cards) {
      const cost = TOWERS[type].levels[0].cost;
      card.classList.toggle('selected', ui.buildType === type);
      card.classList.toggle('poor', game.gold < cost);
    }

    this.#renderWavePanel(game);
    this.#renderInspector(game, ui);
  }

  #renderWavePanel(game) {
    const next = game.nextWave;
    const key = `${game.wave}|${game.over}`;
    if (this.cache.get('wavePanel') === key) return;
    this.cache.set('wavePanel', key);
    if (!next) {
      fill(this.wavePanel, h('h3', {}, 'Final wave'), h('p', { class: 'muted small' }, 'Defeat every enemy on the field to win.'));
      return;
    }
    const tags = [next.boss && h('span', { class: 'tag tag-boss' }, 'Boss'), next.air && h('span', { class: 'tag tag-air' }, 'Air raid')];
    fill(
      this.wavePanel,
      h('div', { class: 'panel-head' }, h('h3', {}, `Next: wave ${next.number}`), tags),
      h(
        'ul',
        { class: 'wave-list' },
        waveSummary(next).map(({ type, count }) => {
          const def = ENEMIES[type];
          const traits = [
            def.air && 'flies over walls',
            def.armour && `armour ${def.armour}`,
            def.heal && 'heals others',
            def.splits && 'splits in two',
            def.lives > 1 && `costs ${def.lives} lives`,
          ]
            .filter(Boolean)
            .join(', ');
          return h(
            'li',
            { title: traits || def.name },
            enemyIcon(type, 26),
            h('span', { class: 'grow' }, def.name, traits && h('small', { class: 'muted' }, traits)),
            h('strong', { class: 'mono' }, `×${count}`),
          );
        }),
      ),
      next.air ? h('p', { class: 'hint warn' }, "Flyers ignore your maze and go straight for the core. Mortars can't hit them.") : null,
    );
  }

  #renderInspector(game, ui) {
    const t = ui.selected;
    const type = ui.previewType || ui.buildType;
    let key;
    if (t)
      key = `t${t.id}|${t.level}|${t.mode}|${game.gold >= (game.upgradeCost(t) ?? Infinity)}|${Math.floor(t.kills)}|${Math.floor(t.damage / 50)}|${game.wave}`;
    else if (type) key = `b${type}|${game.gold >= TOWERS[type].levels[0].cost}`;
    else key = `none|${game.routeLength}|${game.towers.length}`;
    if (this.cache.get('inspector') === key) return;
    this.cache.set('inspector', key);

    if (t) return fill(this.inspector, ...this.#towerDetails(game, t));
    if (type) return fill(this.inspector, ...this.#typeDetails(type));
    fill(
      this.inspector,
      h('h3', {}, 'Your defence'),
      h('div', { class: 'route-stat' }, icon('route', 18), h('span', {}, 'Route length'), h('strong', { class: 'mono' }, `${game.routeLength} tiles`)),
      h(
        'p',
        { class: 'muted small' },
        'The longer the route, the longer your towers have to fire. Pick a tower below (or press 1–6), then click the map to build.',
      ),
      h(
        'ul',
        { class: 'tips small' },
        h('li', {}, 'Walls are cheap: use them to bend the path into a maze.'),
        h('li', {}, 'You can never fully block the route; the game will stop you.'),
        h('li', {}, 'Click a tower to upgrade it, sell it or change its target.'),
      ),
    );
  }

  #statRows(stats, next) {
    return h(
      'dl',
      { class: 'statgrid' },
      Object.entries(STAT_LABELS)
        .filter(([k]) => stats[k] !== undefined)
        .map(([k, label]) => [
          h('dt', {}, label),
          h(
            'dd',
            { class: 'mono' },
            formatStat(k, stats[k]),
            next && next[k] !== undefined && next[k] !== stats[k] && h('span', { class: 'up' }, ` → ${formatStat(k, next[k])}`),
          ),
        ]),
    );
  }

  #typeDetails(type) {
    const def = TOWERS[type];
    const st = def.levels[0];
    return [
      h(
        'div',
        { class: 'panel-head' },
        towerIcon(type, 36),
        h('div', {}, h('h3', {}, def.name), h('span', { class: 'muted small mono' }, `${st.cost} gold · key ${def.key}`)),
      ),
      h('p', { class: 'small' }, def.blurb),
      type === 'wall' ? null : this.#statRows(st),
      type === 'wall' ? null : h('p', { class: 'small muted' }, def.air ? 'Hits ground and air.' : "Ground only: can't hit flyers."),
    ];
  }

  #towerDetails(game, t) {
    const def = t.def;
    const st = towerStats(def, t.level);
    const upCost = game.upgradeCost(t);
    const next = upCost !== null ? towerStats(def, t.level + 1) : null;
    const sellValue = game.sellValue(t);
    const isWall = t.type === 'wall';
    return [
      h(
        'div',
        { class: 'panel-head' },
        towerIcon(t.type, 36),
        h('div', {}, h('h3', {}, def.name), h('span', { class: 'muted small' }, isWall ? 'Maze block' : `Level ${t.level} of ${def.levels.length}`)),
      ),
      isWall ? h('p', { class: 'small muted' }, 'Walls do no damage, but they make enemies walk further.') : this.#statRows(st, next),
      isWall
        ? null
        : h(
            'div',
            { class: 'tower-record small' },
            h('span', {}, h('strong', {}, t.kills), t.kills === 1 ? ' kill' : ' kills'),
            h('span', {}, h('strong', {}, Math.round(t.damage).toLocaleString()), ' damage'),
          ),
      isWall || t.type === 'frost'
        ? null
        : h(
            'div',
            { class: 'targeting' },
            h('span', { class: 'muted small' }, 'Target'),
            h(
              'div',
              { class: 'segmented small', role: 'group', 'aria-label': 'Targeting' },
              TARGET_MODES.map((m) =>
                h(
                  'button',
                  { class: ['seg', t.mode === m && 'active'], onclick: () => this.actions.setMode(t, m), title: 'Press T to cycle' },
                  TARGET_LABELS[m],
                ),
              ),
            ),
          ),
      h(
        'div',
        { class: 'inspector-actions' },
        upCost !== null &&
          h(
            'button',
            { class: 'btn btn-up', disabled: game.gold < upCost, onclick: () => this.actions.upgrade(t), title: 'Upgrade (U)' },
            icon('up', 16),
            `Upgrade`,
            h('span', { class: 'mono' }, upCost),
          ),
        upCost === null && !isWall && h('span', { class: 'maxed' }, 'Fully upgraded'),
        h(
          'button',
          { class: 'btn btn-sell', onclick: () => this.actions.sell(t), title: 'Sell (S)' },
          icon('sell', 16),
          'Sell',
          h('span', { class: 'mono' }, `+${sellValue}`),
        ),
      ),
    ];
  }

  showBanner(title, subtitle = '', tone = '') {
    this.banner.className = `banner show ${tone}`;
    fill(this.banner, h('strong', {}, title), subtitle && h('span', {}, subtitle));
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.banner.classList.remove('show'), 2400);
  }

  toast(text, tone = '', duration = 1800) {
    const el = h('div', { class: `toast ${tone}` }, text);
    this.toasts.append(el);
    while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, duration);
  }

  invalidate() {
    this.cache.clear();
  }
}
