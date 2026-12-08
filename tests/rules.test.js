import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWave, spawnSchedule, hpMultiplier, waveSummary, clearBonus } from '../js/core/waves.js';
import { damageAfterArmour, chooseTarget, chainTargets, canHit, leadPosition, towerStats, totalCost } from '../js/core/combat.js';
import { TOWERS, ENEMIES, TOWER_ORDER } from '../js/config.js';

test('every tenth wave has a boss, every fifth (non-boss) is an air raid', () => {
  for (let n = 1; n <= 60; n++) {
    const w = buildWave(n);
    assert.equal(w.boss, n % 10 === 0, `wave ${n}`);
    if (n % 5 === 0 && n % 10 !== 0) assert.ok(w.air, `wave ${n} should have flyers`);
  }
});

test('waves only use enemy types that exist, with positive counts', () => {
  for (let n = 1; n <= 60; n++) {
    for (const g of buildWave(n).groups) {
      assert.ok(ENEMIES[g.type], g.type);
      assert.ok(g.count >= 1 && g.gap > 0 && g.delay >= 0);
    }
  }
});

test('enemy health only goes up', () => {
  for (let n = 2; n <= 60; n++) assert.ok(hpMultiplier(n) > hpMultiplier(n - 1));
  assert.equal(hpMultiplier(1), 1);
});

test('new enemy types appear gradually', () => {
  const typesUpTo = (n) => new Set(Array.from({ length: n }, (_, k) => buildWave(k + 1).groups.map((g) => g.type)).flat());
  assert.deepEqual([...typesUpTo(2)], ['grunt']);
  assert.ok(!typesUpTo(5).has('tank'));
  assert.ok(typesUpTo(10).has('tank'));
  assert.ok(typesUpTo(20).has('healer') && typesUpTo(20).has('splitter'));
});

test('spawn schedule is sorted and alternates entrances', () => {
  const sched = spawnSchedule(buildWave(7), 2);
  for (let k = 1; k < sched.length; k++) assert.ok(sched[k].time >= sched[k - 1].time);
  assert.ok(sched.some((e) => e.spawn === 0) && sched.some((e) => e.spawn === 1));
  assert.equal(
    sched.length,
    waveSummary(buildWave(7)).reduce((s, x) => s + x.count, 0),
  );
  assert.ok(clearBonus(10) > clearBonus(1));
});

test('armour reduces damage, but never below a quarter', () => {
  assert.equal(damageAfterArmour(10, 4), 6);
  assert.equal(damageAfterArmour(4, 10), 1);
  assert.equal(damageAfterArmour(10, 4, true), 10);
  assert.equal(damageAfterArmour(10, 0), 10);
});

const tower = { x: 0, y: 0 };
const enemies = [
  { id: 'a', x: 1, y: 0, remaining: 5, hp: 10 },
  { id: 'b', x: 2, y: 0, remaining: 2, hp: 30 },
  { id: 'c', x: 0.5, y: 0, remaining: 9, hp: 20 },
  { id: 'far', x: 9, y: 0, remaining: 1, hp: 99 },
  { id: 'air', x: 1, y: 1, remaining: 0.5, hp: 5, air: true },
];

test('targeting modes', () => {
  const ground = { ground: true, air: false };
  assert.equal(chooseTarget(tower, enemies, 'first', 3, ground).id, 'b');
  assert.equal(chooseTarget(tower, enemies, 'last', 3, ground).id, 'c');
  assert.equal(chooseTarget(tower, enemies, 'strong', 3, ground).id, 'b');
  assert.equal(chooseTarget(tower, enemies, 'close', 3, ground).id, 'c');
  assert.equal(chooseTarget(tower, enemies, 'first', 3, { ground: true, air: true }).id, 'air');
  assert.equal(chooseTarget(tower, enemies, 'first', 0.1, ground), null);
});

test('only anti-air towers can hit flyers', () => {
  assert.equal(canHit(TOWERS.mortar, { air: true }), false);
  assert.equal(canHit(TOWERS.pulse, { air: true }), true);
  assert.equal(canHit(TOWERS.mortar, { air: false }), true);
});

test('lightning chains to nearby enemies without repeats', () => {
  const chain = chainTargets(enemies[2], enemies, 4, 1.8, { ground: true, air: true });
  assert.equal(new Set(chain).size, chain.length);
  assert.deepEqual(chain.map((e) => e.id).slice(0, 3), ['c', 'a', 'air']);
  assert.ok(!chain.some((e) => e.id === 'far'));
});

test('mortar leads its target', () => {
  assert.deepEqual(leadPosition({ x: 1, y: 1, vx: 2, vy: 0 }, 0.5), { x: 2, y: 1 });
});

test('every tower is defined consistently', () => {
  for (const id of TOWER_ORDER) {
    const def = TOWERS[id];
    assert.ok(def.levels.length >= 1);
    assert.equal(towerStats(def, 99), def.levels.at(-1));
    assert.equal(
      totalCost(def, def.levels.length),
      def.levels.reduce((s, l) => s + l.cost, 0),
    );
    if (id !== 'wall') assert.equal(def.levels.length, 3, `${id} should have 3 levels`);
  }
});
