import { campaigns } from '../../shared/config/campaigns';
import { combatBalance } from '../../shared/config/combat-balance';
import { damageMatrix } from '../../shared/config/damage';
import { balance } from '../../shared/config/island';
import { recruitEffects } from '../../shared/config/recruit-effects';
import { skillTrees } from '../../shared/config/skills';
import { rescueSquads, teamBalance } from '../../shared/config/teams';
import { towers } from '../../shared/config/towers';
import { units } from '../../shared/config/units';
import { worldBalance } from '../../shared/config/world';
import content from '../../src/i18n/locales/en/content.json';

type Stat = string | number;
type TowerGroup = { id: string; label: string; avatar?: string };
type Entry = {
  label: string;
  stats: Record<string, Stat>;
  avatar?: string;
  icon?: string;
  tower?: TowerGroup;
};
export type BalanceSnapshot = Record<string, Record<string, Entry>>;
export type BalanceChange = {
  section: string;
  label: string;
  avatar?: string;
  icon?: string;
  tower?: TowerGroup;
  kind: 'Added' | 'Removed' | 'Changed';
  stats: { label: string; before?: Stat; after?: Stat }[];
};

const names: Record<string, string> = content;
const title = (id: string) =>
  id.replace(/[-_]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
const name = (type: string, id: string) => names[`content.${type}.${id}.name`] ?? title(id);
const optional = (label: string, value: Stat | undefined) =>
  value === undefined ? {} : { [label]: value };
const entry = (label: string, stats: Record<string, Stat>): Entry => ({ label, stats });

export function captureBalance(): BalanceSnapshot {
  const tuning = combatBalance;
  const recruits = tuning.recruits;
  return {
    Towers: Object.fromEntries(
      towers.map(
        ({ id, avatar, cost, damage, range, cooldown, splash, attackType, projectile }) => [
          id,
          {
            label: name('towers', id),
            avatar,
            stats: {
              'Cost (gold)': cost,
              Damage: damage,
              'Range (tiles)': range,
              'Attack interval (s)': cooldown,
              'Splash radius (tiles)': splash,
              'Attack type': title(attackType),
              'Projectile speed': projectile.speed,
            },
          },
        ],
      ),
    ),
    Units: Object.fromEntries(
      units.map(
        ({
          id,
          avatar,
          health,
          damage,
          range,
          cooldown,
          speed,
          meatCost,
          recruitable,
          reward,
          leak,
          ...unit
        }) => {
          const { attackType, defenseType, projectile } = unit as {
            attackType?: string;
            defenseType?: string;
            projectile?: { speed: number };
          };
          return [
            id,
            {
              label: name('units', id),
              avatar,
              stats: {
                Health: health,
                Damage: damage,
                'Range (tiles)': range,
                'Attack interval (s)': cooldown,
                'Move speed': speed,
                Recruitable: recruitable ? 'Yes' : 'No',
                'Cost (meat)': meatCost,
                'Bounty (gold)': reward,
                'Keep damage': leak,
                ...optional('Attack type', attackType && title(attackType)),
                ...optional('Defense type', defenseType && title(defenseType)),
                ...optional('Projectile speed', projectile?.speed),
              },
            },
          ];
        },
      ),
    ),
    'Tower upgrades': Object.fromEntries(
      skillTrees.flatMap((tree) => {
        const tower = {
          id: tree.tower,
          label: name('towers', tree.tower),
          avatar: towers.find(({ id }) => id === tree.tower)?.avatar,
        };
        const upgrades: [string, Entry][] = tree.nodes.map((node) => {
          const percent = Number((node.perRank * 100).toFixed(4));
          const bonus: Record<string, Stat> =
            node.stat === 'splash'
              ? { 'Splash radius per rank (tiles)': node.perRank }
              : node.stat === 'damage'
                ? { 'Damage bonus per rank': `+${percent}%` }
                : { 'Bonus per rank (%)': percent };
          return [
            `${tree.tower}/${node.id}`,
            {
              label: name('skills', `${tree.tower}.${node.id}`),
              icon: node.icon,
              tower,
              stats: {
                Branch: title(tree.branchIds[node.branch]),
                Tier: node.tier,
                'Max rank': node.maxRank,
                'Cost (gold)': node.goldCost,
                Stat: title(node.stat === 'attackSpeed' ? 'attack speed' : node.stat),
                ...bonus,
                ...optional('Branch points required', node.branchPoints),
                ...optional(
                  'Prerequisite',
                  node.requires &&
                    `${name('skills', `${tree.tower}.${node.requires.id}`)} rank ${node.requires.rank}`,
                ),
                ...optional('Capstone', node.capstone ? 'Yes' : undefined),
              },
            },
          ];
        });
        return [
          [
            tree.tower,
            { label: 'Skill tree', tower, stats: optional('Skill point limit', tree.pointLimit) },
          ] as const,
          ...upgrades,
        ];
      }),
    ),
    'Campaign waves': Object.fromEntries(
      Object.entries(campaigns).flatMap(([id, waves]) =>
        waves.map((wave, index) => [
          `${id}/${wave.id}`,
          entry(`${title(id.replace(/-v\d+$/, ''))} · Wave ${index + 1}`, {
            Wave: index + 1,
            'Spawn interval (s)': wave.interval,
            'Wave health multiplier': wave.healthMultiplier,
            Enemies: wave.groups
              .map((group) => `${group.count} × ${name('units', group.unit)}`)
              .join(', '),
          }),
        ]),
      ),
    ),
    'Combat balance': {
      neutral: entry('Neutral enemies', {
        'Base health multiplier': tuning.neutralHealthMultiplier,
        ...Object.fromEntries(
          tuning.neutralOpeningHealthMultipliers.map((multiplier, index) => [
            `Wave ${index + 1} health multiplier`,
            multiplier,
          ]),
        ),
      }),
      opening: entry('Match opening', {
        'Starting gold': balance.startGold,
        'First shared draft (s)': worldBalance.draftSeconds,
      }),
      rescues: entry('Team mode rescues', {
        'Maximum duration (s)': teamBalance.rescue.seconds,
        ...Object.fromEntries(
          rescueSquads.map(({ unit, count, cost }) => [
            `${count} × ${name('units', unit)} (meat)`,
            cost,
          ]),
        ),
      }),
      raids: entry('Airship raids', {
        ...Object.fromEntries(
          recruits.openingHealthMultipliers.map((multiplier, index) => [
            `Wave ${index + 1} health multiplier`,
            multiplier,
          ]),
        ),
        'Base health multiplier': recruits.baseHealthMultiplier,
        'Health growth per wave': recruits.healthPerWave,
        'Quadratic health growth': recruits.healthPerWaveSquared,
        'Base speed multiplier': recruits.baseSpeedMultiplier,
        'Speed growth per wave': recruits.speedPerWave,
        'Maximum speed bonus': recruits.maxSpeedBonus,
      }),
    },
    'Damage modifiers': Object.fromEntries(
      Object.entries(damageMatrix).map(([attack, defenses]) => [
        attack,
        entry(
          title(attack),
          Object.fromEntries(
            Object.entries(defenses).map(([armor, value]) => [`Against ${armor}`, value]),
          ),
        ),
      ]),
    ),
    'Recruit abilities': Object.fromEntries(
      Object.entries(recruitEffects).map(([id, effect]) => [
        id,
        entry(
          name('units', id),
          Object.fromEntries(
            Object.entries(effect).map(([key, value]) => [
              title(key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)),
              value,
            ]),
          ),
        ),
      ]),
    ),
  };
}

const keys = (left: object, right: object) =>
  new Set([...Object.keys(left), ...Object.keys(right)]);

export function diffBalance(before: BalanceSnapshot, after: BalanceSnapshot): BalanceChange[] {
  const changes: BalanceChange[] = [];
  for (const section of keys(before, after)) {
    const oldEntries = before[section] ?? {};
    const newEntries = after[section] ?? {};
    for (const id of keys(oldEntries, newEntries)) {
      const oldEntry = oldEntries[id];
      const newEntry = newEntries[id];
      const oldStats = oldEntry?.stats ?? {};
      const newStats = newEntry?.stats ?? {};
      const stats: BalanceChange['stats'] = [];
      if (oldEntry && newEntry && oldEntry.label !== newEntry.label) {
        stats.push({ label: 'Name', before: oldEntry.label, after: newEntry.label });
      }
      for (const label of keys(oldStats, newStats)) {
        if (oldStats[label] !== newStats[label]) {
          stats.push({ label, before: oldStats[label], after: newStats[label] });
        }
      }
      if (!oldEntry || !newEntry || stats.length) {
        const { label, avatar, icon, tower } = newEntry ?? oldEntry;
        changes.push({
          section,
          label,
          ...(avatar ? { avatar } : {}),
          ...(icon ? { icon } : {}),
          ...(tower ? { tower } : {}),
          kind: !oldEntry ? 'Added' : !newEntry ? 'Removed' : 'Changed',
          stats: newEntry ? stats : [],
        });
      }
    }
  }
  return changes;
}
