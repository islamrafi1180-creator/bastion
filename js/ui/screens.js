// Full-screen menus drawn over the canvas: title, map select, how to play,
// settings, pause and results.

import { MAPS, DIFFICULTY, TOWERS, TOWER_ORDER, ENEMIES } from '../config.js';
import { parseMap, CELL } from '../core/grid.js';
import { bestFor } from '../core/storage.js';
import { h, icon, fill } from './dom.js';
import { towerIcon, enemyIcon } from './hud.js';

export class Screens {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.difficulty = 'normal';
    this.endless = false;
    this.mapId = MAPS[0].id;
  }

  close() {
    fill(this.root);
    this.root.hidden = true;
    this.current = null;
    this.onEscape = null;
  }

  /** Called by the app when Escape is pressed while a screen is open. */
  escape() {
    this.onEscape?.();
  }

  #show(name, onEscape, ...children) {
    this.current = name;
    this.onEscape = onEscape;
    this.root.hidden = false;
    this.root.className = `overlay overlay-${name}`;
    fill(this.root, ...children);
    this.root.querySelector('[autofocus], .btn-primary')?.focus({ preventScroll: true });
    this.root.querySelectorAll('.scroll').forEach((el) => (el.scrollTop = 0));
  }

  // ---- title -----------------------------------------------------------------------------

  title() {
    this.#show(
      'title',
      null,
      h(
        'div',
        { class: 'title-card' },
        h('h1', { class: 'logo' }, 'BASTION'),
        h('p', { class: 'tagline' }, 'Build the maze. Hold the line.'),
        h(
          'div',
          { class: 'menu-buttons' },
          h('button', { class: 'btn btn-primary btn-lg', onclick: () => this.mapSelect(), autofocus: true }, icon('play', 18), 'Play'),
          h('button', { class: 'btn btn-lg', onclick: () => this.help('title') }, icon('help', 18), 'How to play'),
          h('button', { class: 'btn btn-lg', onclick: () => this.settings('title') }, icon('gear', 18), 'Settings'),
        ),
        h('p', { class: 'credit muted small' }, 'A tower defence game where enemies re-route around every tower you place.'),
      ),
    );
  }

  // ---- map select --------------------------------------------------------------------------

  mapSelect() {
    const records = this.app.save.records;
    const back = () => (this.app.mode === 'game' ? this.app.quitToTitle() : this.title());
    const grid = h('div', { class: 'map-grid' });
    const startBtn = h(
      'button',
      { class: 'btn btn-primary btn-lg', onclick: () => this.app.startGame(this.mapId, this.difficulty, this.endless) },
      icon('play', 18),
      'Start',
    );

    const drawCards = () => {
      fill(
        grid,
        ...MAPS.map((m) => {
          const best = bestFor(records, m.id, this.difficulty, this.endless);
          const stars = best?.stars || 0;
          return h(
            'button',
            {
              class: ['map-card', this.mapId === m.id && 'selected'],
              onclick: () => ((this.mapId = m.id), drawCards()),
              ondblclick: () => this.app.startGame(m.id, this.difficulty, this.endless),
              'aria-pressed': String(this.mapId === m.id),
            },
            mapPreview(m),
            h(
              'div',
              { class: 'map-info' },
              h(
                'div',
                { class: 'map-title' },
                h('strong', {}, m.name),
                h('span', { class: 'rating', title: 'Map difficulty' }, '◆'.repeat(m.rating), h('span', { class: 'dim' }, '◆'.repeat(3 - m.rating))),
              ),
              h('span', { class: 'muted small' }, m.blurb),
            ),
            h(
              'div',
              { class: 'map-record small' },
              this.endless
                ? null
                : h(
                    'span',
                    { class: 'stars', 'aria-label': `${stars} of 3 stars` },
                    [0, 1, 2].map((k) => h('span', { class: k < stars ? 'on' : '' }, '★')),
                  ),
              h('span', { class: 'muted' }, best ? `Best: wave ${best.bestWave}${best.won ? ' · won' : ''}` : 'Not played yet'),
            ),
          );
        }),
      );
    };

    const diffSeg = h(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-label': 'Difficulty' },
      Object.entries(DIFFICULTY).map(([id, d]) =>
        h(
          'button',
          {
            class: ['seg', this.difficulty === id && 'active'],
            role: 'radio',
            'aria-checked': String(this.difficulty === id),
            onclick: (e) => {
              this.difficulty = id;
              diffSeg.querySelectorAll('.seg').forEach((b) => {
                b.classList.toggle('active', b === e.currentTarget);
                b.setAttribute('aria-checked', String(b === e.currentTarget));
              });
              diffNote.textContent = diffText(id);
              drawCards();
            },
          },
          d.name,
        ),
      ),
    );
    const diffText = (id) => {
      const d = DIFFICULTY[id];
      return `${d.lives} lives · ${d.startGold} starting gold · enemy health ×${d.hp}`;
    };
    const diffNote = h('span', { class: 'muted small' }, diffText(this.difficulty));
    const endless = h(
      'label',
      { class: 'check' },
      h('input', { type: 'checkbox', checked: this.endless, onchange: (e) => ((this.endless = e.target.checked), drawCards()) }),
      h('span', {}, 'Endless mode'),
      h('small', { class: 'muted' }, 'No final wave. How long can you last?'),
    );

    drawCards();
    this.#show(
      'maps',
      back,
      h(
        'div',
        { class: 'menu-panel wide' },
        h('div', { class: 'menu-head' }, h('h2', {}, 'Choose a map'), h('button', { class: 'icon-btn', onclick: back, 'aria-label': 'Back' }, icon('x'))),
        grid,
        h('div', { class: 'map-options' }, h('div', { class: 'diff' }, diffSeg, diffNote), endless),
        h('div', { class: 'menu-foot' }, h('button', { class: 'btn', onclick: back }, 'Back'), startBtn),
      ),
    );
  }

  // ---- how to play ---------------------------------------------------------------------------

  help(back = 'title') {
    const goBack = () => (back === 'pause' ? this.pause() : back === 'game' ? this.app.resumeFromMenu() : this.title());
    this.#show(
      'help',
      goBack,
      h(
        'div',
        { class: 'menu-panel wide scroll' },
        h('div', { class: 'menu-head' }, h('h2', {}, 'How to play'), h('button', { class: 'icon-btn', onclick: goBack, 'aria-label': 'Close' }, icon('x'))),
        h(
          'ol',
          { class: 'howto' },
          h(
            'li',
            {},
            h('strong', {}, 'Enemies walk from the purple portals to your core. '),
            "Each one that gets through costs a life. Lose them all and it's over.",
          ),
          h(
            'li',
            {},
            h('strong', {}, 'Build towers anywhere on open ground. '),
            "Enemies always take the shortest route, so every tower you place changes their path. The dotted line shows where they'll go.",
          ),
          h(
            'li',
            {},
            h('strong', {}, 'Build a maze. '),
            "A longer route means more time under fire. Cheap walls are perfect for this. You can't seal the core off completely; the game won't let you.",
          ),
          h(
            'li',
            {},
            h('strong', {}, 'Survive 30 waves. '),
            'Every 5th wave is an air raid (flyers ignore your maze) and every 10th brings a boss. Call the next wave early for bonus gold.',
          ),
        ),
        h('h3', {}, 'Towers'),
        h(
          'div',
          { class: 'codex' },
          TOWER_ORDER.map((t) =>
            h(
              'div',
              { class: 'codex-item' },
              towerIcon(t, 40),
              h(
                'div',
                {},
                h('strong', {}, `${TOWERS[t].name} `, h('span', { class: 'muted small mono' }, `${TOWERS[t].levels[0].cost}g · key ${TOWERS[t].key}`)),
                h('p', { class: 'small muted' }, TOWERS[t].blurb),
              ),
            ),
          ),
        ),
        h('h3', {}, 'Enemies'),
        h(
          'div',
          { class: 'codex' },
          Object.entries(ENEMIES)
            .filter(([k]) => k !== 'shard')
            .map(([k, d]) =>
              h(
                'div',
                { class: 'codex-item' },
                enemyIcon(k, 34),
                h(
                  'div',
                  {},
                  h('strong', {}, d.name),
                  h(
                    'p',
                    { class: 'small muted' },
                    [
                      d.speed >= 2.5 ? 'Very fast' : d.speed < 1 ? 'Slow' : 'Normal speed',
                      d.armour && `armour ${d.armour} (Lance ignores it)`,
                      d.air && 'flies straight over your maze',
                      d.heal && 'heals nearby enemies',
                      d.splits && 'splits into two shards',
                      d.lives > 1 && `costs ${d.lives} lives if it gets through`,
                    ]
                      .filter(Boolean)
                      .join(', '),
                  ),
                ),
              ),
            ),
        ),
        h('h3', {}, 'Controls'),
        h(
          'dl',
          { class: 'keys' },
          [
            [['1', '–', '6'], 'Choose a tower to build'],
            [['Click'], 'Build, or select a tower'],
            [['Right-click', 'Esc'], 'Cancel building / deselect'],
            [['U'], 'Upgrade the selected tower'],
            [['S', 'Del'], 'Sell the selected tower'],
            [['T'], "Change the selected tower's target"],
            [['N'], 'Call the next wave'],
            [['Space'], 'Pause'],
            [['F'], 'Change speed (1x / 2x / 3x)'],
            [['M'], 'Mute'],
          ].map(([keys, text]) => [
            h(
              'dt',
              {},
              keys.map((k) => (k === '–' ? ' – ' : h('kbd', {}, k))),
            ),
            h('dd', {}, text),
          ]),
        ),
        h('div', { class: 'menu-foot' }, h('button', { class: 'btn btn-primary', onclick: goBack }, 'Got it')),
      ),
    );
  }

  // ---- settings ------------------------------------------------------------------------------

  settings(back = 'title') {
    const s = this.app.save.settings;
    const set = (k, v) => this.app.setSetting(k, v);
    const slider = (key, label) => {
      const out = h('output', { class: 'mono small' }, `${Math.round(s[key] * 100)}%`);
      return h(
        'label',
        { class: 'setting' },
        h('span', {}, label),
        h('input', {
          type: 'range',
          min: 0,
          max: 1,
          step: 0.05,
          value: s[key],
          oninput: (e) => {
            out.textContent = `${Math.round(e.target.value * 100)}%`;
            set(key, Number(e.target.value));
          },
        }),
        out,
      );
    };
    const toggle = (key, label, hint) =>
      h(
        'label',
        { class: 'setting toggle' },
        h('span', {}, label, hint && h('small', { class: 'muted' }, hint)),
        h('input', { type: 'checkbox', role: 'switch', checked: s[key], onchange: (e) => set(key, e.target.checked) }),
        h('span', { class: 'switch', 'aria-hidden': 'true' }),
      );
    const goBack = () => (back === 'pause' ? this.pause() : this.title());

    this.#show(
      'settings',
      goBack,
      h(
        'div',
        { class: 'menu-panel' },
        h('div', { class: 'menu-head' }, h('h2', {}, 'Settings'), h('button', { class: 'icon-btn', onclick: goBack, 'aria-label': 'Close' }, icon('x'))),
        h('h3', {}, 'Sound'),
        slider('master', 'Master volume'),
        slider('sfx', 'Sound effects'),
        slider('music', 'Music volume'),
        toggle('musicOn', 'Background music', 'A generative soundtrack that builds with each wave'),
        h('h3', {}, 'Gameplay'),
        toggle('autoStart', 'Auto-start waves', 'A countdown starts the next wave for you'),
        toggle('showRoute', 'Show enemy route', 'The dotted line from the portals to your core'),
        toggle('goldText', 'Show gold pop-ups'),
        h('h3', {}, 'Visuals'),
        toggle('shake', 'Screen shake', 'Turn off if motion bothers you'),
        h(
          'label',
          { class: 'setting' },
          h('span', {}, 'Effects quality', h('small', { class: 'muted' }, 'Low uses fewer particles, for older devices')),
          (() => {
            const sel = h(
              'select',
              { onchange: (e) => set('quality', e.target.value) },
              h('option', { value: 'high' }, 'High'),
              h('option', { value: 'low' }, 'Low'),
            );
            sel.value = s.quality;
            return sel;
          })(),
        ),
        h('h3', {}, 'Data'),
        h(
          'div',
          { class: 'setting' },
          h('span', {}, 'Best scores', h('small', { class: 'muted' }, 'Stored in this browser only')),
          h(
            'button',
            {
              class: 'btn btn-danger',
              onclick: (e) => {
                if (e.currentTarget.dataset.armed) {
                  this.app.clearRecords();
                  e.currentTarget.textContent = 'Cleared';
                  e.currentTarget.disabled = true;
                } else {
                  e.currentTarget.dataset.armed = '1';
                  e.currentTarget.textContent = 'Click again to confirm';
                }
              },
            },
            'Reset records',
          ),
        ),
        h('div', { class: 'menu-foot' }, h('button', { class: 'btn btn-primary', onclick: goBack }, 'Done')),
      ),
    );
  }

  // ---- pause -----------------------------------------------------------------------------------

  pause() {
    this.#show(
      'pause',
      () => this.app.resumeFromMenu(),
      h(
        'div',
        { class: 'menu-panel narrow' },
        h('h2', { class: 'center' }, 'Paused'),
        h(
          'div',
          { class: 'menu-buttons' },
          h('button', { class: 'btn btn-primary btn-lg', onclick: () => this.app.resumeFromMenu(), autofocus: true }, icon('play', 18), 'Resume'),
          h('button', { class: 'btn btn-lg', onclick: () => this.app.restart() }, 'Restart'),
          h('button', { class: 'btn btn-lg', onclick: () => this.help('pause') }, 'How to play'),
          h('button', { class: 'btn btn-lg', onclick: () => this.settings('pause') }, 'Settings'),
          h('button', { class: 'btn btn-lg', onclick: () => this.app.quitToTitle() }, 'Quit to menu'),
        ),
      ),
    );
  }

  // ---- results -------------------------------------------------------------------------------------

  results(game, { stars, isBest, record }) {
    const won = game.state === 'won';
    const dmg = Object.entries(game.stats.damageByType).sort((a, b) => b[1] - a[1]);
    const maxDmg = Math.max(1, ...dmg.map(([, v]) => v));
    this.#show(
      'results',
      null,
      h(
        'div',
        { class: ['menu-panel', won ? 'won' : 'lost'] },
        h('p', { class: 'eyebrow' }, `${game.map.name} · ${game.diff.name}${game.endless ? ' · Endless' : ''}`),
        h('h2', { class: 'result-title' }, won ? 'Victory' : 'Core destroyed'),
        won &&
          h(
            'div',
            { class: 'stars big', 'aria-label': `${stars} of 3 stars` },
            [0, 1, 2].map((k) => h('span', { class: k < stars ? 'on' : '', style: { animationDelay: `${0.2 + k * 0.2}s` } }, '★')),
          ),
        h(
          'p',
          { class: 'center muted' },
          won ? `You held the line with ${game.lives} ${game.lives === 1 ? 'life' : 'lives'} to spare.` : `You survived until wave ${game.wave}.`,
        ),
        h(
          'div',
          { class: 'result-stats' },
          stat('Score', game.score.toLocaleString(), isBest && 'New best!'),
          stat('Wave', game.wave),
          stat('Enemies defeated', game.stats.kills),
          stat('Got through', game.stats.leaks),
          stat('Towers built', game.stats.built),
          stat('Longest route', `${game.stats.longestRoute} tiles`),
        ),
        dmg.length > 0 &&
          h(
            'div',
            { class: 'dmg-chart' },
            h('h3', {}, 'Damage by tower'),
            dmg.map(([type, value]) =>
              h(
                'div',
                { class: 'dmg-row', style: { '--c': TOWERS[type].color } },
                h('span', {}, TOWERS[type].name),
                h('div', { class: 'dmg-bar' }, h('span', { style: { width: `${(value / maxDmg) * 100}%` } })),
                h('span', { class: 'mono small' }, Math.round(value).toLocaleString()),
              ),
            ),
          ),
        h('p', { class: 'center muted small' }, `Best on this map: wave ${record.bestWave}, ${record.score.toLocaleString()} points`),
        h(
          'div',
          { class: 'menu-foot' },
          h('button', { class: 'btn', onclick: () => this.mapSelect() }, 'Choose map'),
          h('button', { class: 'btn btn-primary', onclick: () => this.app.restart(), autofocus: true }, 'Play again'),
        ),
      ),
    );
  }
}

function stat(label, value, badge) {
  return h(
    'div',
    { class: 'rstat' },
    h('span', { class: 'muted small' }, label),
    h('strong', { class: 'mono' }, value),
    badge && h('span', { class: 'badge' }, badge),
  );
}

/** A tiny drawing of a map layout for the map cards. */
function mapPreview(map) {
  const grid = parseMap(map.layout);
  const cell = 6;
  const canvas = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = grid.cols * cell * dpr;
  canvas.height = grid.rows * cell * dpr;
  canvas.className = 'map-preview';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#070b15';
  ctx.fillRect(0, 0, grid.cols * cell, grid.rows * cell);
  const colours = { [CELL.ROCK]: '#1e293b', [CELL.SPAWN]: '#e879f9', [CELL.EXIT]: '#22d3ee', [CELL.PATH]: 'rgba(232,121,249,0.15)' };
  for (let i = 0; i < grid.cells.length; i++) {
    const col = colours[grid.cells[i]];
    if (!col) continue;
    ctx.fillStyle = col;
    ctx.fillRect((i % grid.cols) * cell + 0.5, Math.floor(i / grid.cols) * cell + 0.5, cell - 1, cell - 1);
  }
  return canvas;
}
