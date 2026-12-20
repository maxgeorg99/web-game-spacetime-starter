import { expect, test } from 'bun:test';
import { campaigns } from '../shared/config/campaigns';
import { combatBalance } from '../shared/config/combat-balance';
import { towerDef, treeDef, unitDef } from '../shared/config';
import { fresh, position } from '../shared/game/rules';
import { step } from '../shared/game/combat';
import { dealDamage } from '../shared/game/statistics';
import { advanceProjectiles, launch } from '../shared/game/projectiles';
import { entranceProtection, waveBounty } from '../shared/game/unit-balance';
import type { Fighter } from '../shared/game/model';

function enemy(id: number, progress: number): Fighter {
  return { id, kind: 'mimic', progress, health: 100, maxHealth: 100, cooldown: 0 };
}

test('protection follows distance on the expanding road and only shields incoming enemies', () => {
  const s = fresh(true);
  const { reduction, tiles } = combatBalance.entranceWard;
  expect(entranceProtection(0)).toBe(reduction);
  expect(entranceProtection(tiles / 2)).toBeCloseTo(reduction / 2);
  expect(entranceProtection(tiles)).toBe(0);
  expect(entranceProtection(tiles + 1)).toBe(0);
  const target = enemy(1, 0);
  dealDamage(s, target, 50, true);
  expect(target.health).toBeCloseTo(100 - 50 * (1 - reduction));
  expect(s.statistics!.damage).toBeCloseTo(50 * (1 - reduction));
  const defender = enemy(2, 0);
  dealDamage(s, defender, 50, false);
  expect(defender.health).toBe(50);
  const legacy = enemy(3, 0);
  dealDamage(fresh(), legacy, 50, true);
  expect(legacy.health).toBe(50);
});

test('boulders deal full direct damage and reduced splash at the edge without a target limit', () => {
  const s = fresh(true);
  s.enemies = [enemy(1, 6), enemy(2, 6), enemy(3, 6.5), enemy(4, 7), enemy(5, 7.01)];
  const target = s.enemies[0];
  launch(
    s,
    position(6, s),
    target,
    towerDef('catapult').projectile,
    40,
    1,
    true,
    0,
    undefined,
    'blunt',
    { towerId: 55, kind: 'catapult' },
  );
  advanceProjectiles(s, 1);
  const { centre, edge } = combatBalance.catapultSplash;
  // The armored chest takes 125% blunt damage.
  const expected = [1, centre, (centre + edge) / 2, edge, 0];
  s.enemies.forEach((unit, i) => expect(unit.health).toBeCloseTo(100 - 50 * expected[i]));
});

test('only neutral frontier bounties fall after the opening, and the ledger pays each kill once', () => {
  const base = unitDef('mimic').reward;
  const { fullWaves, laterFraction } = combatBalance.bounty;
  const reduced = Math.ceil(base * laterFraction);
  expect(waveBounty(base, fullWaves - 1)).toBe(base);
  expect(waveBounty(base, fullWaves)).toBe(reduced);
  for (const expanding of [true, false]) {
    const s = fresh(expanding);
    s.phase = 'combat';
    s.wave = fullWaves;
    s.enemies = [
      { ...enemy(1, 6), health: 0 },
      { ...enemy(2, 6), health: 0, captainSlot: 0, reward: 13 },
    ];
    const initial = s.gold;
    step(s, false, undefined, false);
    step(s, false, undefined, false);
    const gold = (expanding ? reduced : base) + 13;
    expect(s.gold).toBe(initial + gold);
    expect(s.statistics!.bounty).toBe(gold);
    expect(s.kills).toBe(2);
  }
});

test('each campaign sends the three new enemies without offering them for recruitment', () => {
  for (const waves of Object.values(campaigns)) {
    for (const kind of ['slime', 'mimic', 'stone_elemental']) {
      expect(waves.some((w) => w.groups.some((g) => g.unit === kind && g.count > 0))).toBe(true);
      expect(unitDef(kind).recruitable).toBe(false);
    }
  }
});

test('Holy Tower has nine visually distinct local skill assets', async () => {
  const nodes = treeDef('holy').nodes;
  expect(nodes).toHaveLength(9);
  const bytes = await Promise.all(
    nodes.map((node) => Bun.file(`public/art/${node.icon}.png`).arrayBuffer()),
  );
  expect(new Set(bytes.map((data) => Bun.hash(data))).size).toBe(nodes.length);
});
