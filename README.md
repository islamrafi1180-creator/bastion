# Bastion

**Build the maze. Hold the line.** Bastion is a neon tower defence game that runs in the browser. Enemies don't follow a fixed track: they always take the shortest route to your core, so every wall and tower you place changes where they walk. The aim is to build a long, winding maze and line it with towers.

It's written in plain JavaScript with the Canvas API. There are no frameworks, no build step and no image or audio files: every shape is drawn in code and every sound is synthesised with the Web Audio API.

**[Play it now →](https://islamrafi1180-creator.github.io/bastion/)**

![Bastion gameplay: a serpentine maze of walls and towers](docs/gameplay.webp)

| Title screen (a bot plays live behind it) | Map select |
| --- | --- |
| ![Title screen](docs/title.webp) | ![Map select with four maps and three difficulties](docs/maps.webp) |

## Features

- **Dynamic path finding.** Enemies re-route the moment you build or sell. The game won't let you seal off the core or trap an enemy in a closed pocket.
- **6 towers**, each with 3 upgrade levels and 4 targeting modes (first, last, strongest, closest):

  | Tower | Cost | Role |
  | --- | --- | --- |
  | Wall | 5 | Cheap block for building mazes |
  | Pulse | 25 | Fast all-rounder; hits ground and air |
  | Frost | 45 | Slows everything in range and chips away at it |
  | Arc | 70 | Lightning that chains between enemies |
  | Mortar | 85 | Long range splash damage; ground only |
  | Lance | 120 | Piercing beam that ignores armour; bonus damage against flyers |

- **9 enemy types:** grunts, fast runners, armoured tanks, swarms, flyers that ignore your maze, healers, splitters that burst into shards, and an **Overlord** boss every 10th wave.
- **4 maps:** Open Field, Crossroads (two entrances), The Canyon and Citadel (core in the centre, attacked from both corners).
- **3 difficulties** plus an **Endless mode**. You earn 1 to 3 stars per map based on lives left, and your best results are saved.
- **30 waves** with a preview of what's coming next. Every 5th wave is an air raid. You can call a wave early for bonus gold.
- **Game feel:** glow, particles, screen shake, floating gold numbers, chain lightning and beam effects, and a generative soundtrack that builds as the waves go on.
- **Settings** for volume, music, screen shake, effects quality, auto-start and route display. Screen shake starts off if your system asks for reduced motion.
- **Plays on desktop, tablet and mobile** with mouse, touch and keyboard.

## Controls

| Key | Action |
| --- | --- |
| `1`–`6` | Choose a tower to build |
| Click / tap | Build, or select a tower |
| Right-click / `Esc` | Cancel building or deselect |
| `U` | Upgrade the selected tower |
| `S` / `Delete` | Sell the selected tower |
| `T` | Cycle the selected tower's target mode |
| `N` | Call the next wave |
| `Space` / `P` | Pause |
| `F` | Change speed (1x, 2x, 3x) |
| `M` | Mute |

## How it works

### Flow-field path finding

Running A* for every enemy every time the map changes would be wasteful, because they all share the same goal. Instead, Bastion runs **one breadth-first search backwards from the core**. That labels every tile with its distance to the core (a "flow field"). Each enemy just steps to whichever neighbouring tile has a smaller number.

```
 5  4  3  2  1  E        An enemy on any tile follows the numbers
 6  #  #  #  2  1        downhill. One BFS is O(tiles), however
 7  8  9  #  3  2        many enemies are on the field.
```

When you place something, the game runs the BFS on a copy of the grid first (`checkPlacement` in [`js/core/pathfinding.js`](js/core/pathfinding.js)). The placement is rejected if:

- no spawn can reach the core any more, or
- an enemy currently on the field would be left on a tile with no route out.

Ties are broken towards the tile closest to the exit in a straight line, so enemies take natural-looking diagonal paths across open ground instead of hugging walls.

### Simulation separate from rendering

The game rules live in a headless `Game` class ([`js/game/game.js`](js/game/game.js)) with no DOM or canvas code. It runs on a **fixed timestep** (1/60 s) and reports what happened as a list of events (`spawn`, `shoot`, `hit`, `kill`, `leak`, `build`, `wave`, `won`...). The renderer, the sound engine and the HUD all react to those events.

That split is what makes the rest possible:

- **Unit tests** run the real game in Node, with no browser.
- **The same game plays itself.** A simple bot ([`js/game/bot.js`](js/game/bot.js)) builds mazes and towers. It drives the live demo on the title screen, and it powers the balance tool.
- **Speed-up doesn't change the rules.** 2x and 3x just run more fixed steps per frame, so the simulation behaves the same at any speed. With a seeded random number generator, the same seed and the same moves always give the same game.

### Balancing with simulation

`npm run balance` makes the bot play every map on every difficulty, with and without mazing, and prints how far it gets. I used this to tune enemy health, gold and tower stats so that Easy is beatable without a maze, Normal rewards mazing, and Hard really needs a plan. Enemy health grows with a gentle quadratic curve per wave (see [`js/core/waves.js`](js/core/waves.js)).

### Rendering

- The canvas works in **tile units** (one `setTransform` per frame), so all drawing code is resolution-independent and sharp on high-DPI screens.
- The static background (grid, rocks, portals) is drawn once to an off-screen canvas and only redrawn when the map changes.
- **Glow** comes from cached radial-gradient sprites drawn with additive blending (`globalCompositeOperation = 'lighter'`) instead of `shadowBlur`, which is much faster.
- The particle system has a quality setting that lowers particle counts on slower devices.

### Sound

All audio is generated at runtime with the Web Audio API: oscillators, noise, filters and envelopes for each sound effect, plus a small step sequencer for the music. The music adds layers as the waves get harder and peaks during boss waves. Repeated sounds are thinned out so a big wave doesn't turn into noise. Audio starts on the first click, as browsers require.

## Project structure

```
bastion/
├── index.html
├── css/style.css            # Layout, HUD and menus (neon theme)
├── js/
│   ├── main.js              # App: modes, input, main loop
│   ├── config.js            # Towers, enemies, maps, difficulty: all the numbers
│   ├── core/                # Pure logic, no DOM (tested in Node)
│   │   ├── grid.js          # Map parsing and tile helpers
│   │   ├── pathfinding.js   # Flow field, placement validation
│   │   ├── combat.js        # Targeting, armour, chain lightning
│   │   ├── waves.js         # Wave composition and scaling
│   │   ├── storage.js       # Settings, records and stars (localStorage)
│   │   └── rng.js           # Seeded random numbers
│   ├── game/
│   │   ├── game.js          # The simulation
│   │   └── bot.js           # AI player (title demo + balance testing)
│   ├── render/              # Canvas renderer, shapes, particles
│   ├── audio/sound.js       # Synthesised SFX and music
│   └── ui/                  # HUD, menus and DOM helpers
├── tests/                   # node:test unit tests
└── tools/balance.js         # Simulation-based balance report
```

## Running locally

The game uses ES modules, so it has to be served over HTTP (opening `index.html` directly won't work).

```bash
git clone https://github.com/islamrafi1180-creator/bastion.git
cd bastion
npm start            # serves the folder on http://localhost:3000
```

Any static server works. Without Node you can run `python -m http.server 8000` and open http://localhost:8000, or use the VS Code Live Server extension.

## Tests

The tests use Node's built-in test runner, so there's nothing to install (Node 18 or newer).

```bash
npm test             # 33 tests: path finding, placement rules, combat, waves, full games
npm run balance      # bot plays every map and difficulty
```

The tests cover things like enemies re-routing around new walls, refusing placements that block the route or trap an enemy, armour and piercing, chain targeting, wave scaling and selling refunds. They also play complete games: the bot has to be able to win, and two games with the same seed must finish identically.

Tests run automatically on every push with GitHub Actions.

## What I'd add next

- A map editor with shareable map codes
- More tower specialisations at level 3
- Daily challenge with a fixed seed and an online leaderboard

## Licence

[MIT](LICENSE) © Rafikul Islam
