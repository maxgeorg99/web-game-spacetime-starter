import { parseArgs } from 'node:util';
import { biomeIds } from '../shared/config/biomes';
import { modes, simulateMatch, type MatchResult } from './lib/balance-match';

const version = 1;

function summarize(matches: MatchResult[], lastWave: number) {
  const groups = new Map<string, MatchResult['players']>();
  for (const match of matches) {
    for (const player of match.players) {
      if (player.host) {
        continue;
      }
      const key = `${match.biome}/${match.mode}/${player.captain}`;
      const group = groups.get(key) ?? [];
      group.push(player);
      groups.set(key, group);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([cohort, players]) => {
      const rate = (count: number) => (100 * count) / players.length;
      const mean = (get: (player: (typeof players)[number]) => number) =>
        players.reduce((sum, player) => sum + get(player), 0) / players.length;
      const started4 = players.filter((player) => player.waves.some(({ wave }) => wave === 4));
      const cleared4 = players.filter((player) => player.final.stats.waves >= 4);
      const lostBy4 = players.filter(
        ({ eliminatedOn }) => eliminatedOn !== null && eliminatedOn <= 4,
      );
      return {
        cohort,
        samples: players.length,
        started4: rate(started4.length),
        cleared4: rate(cleared4.length),
        lostBy4: rate(lostBy4.length),
        stoppedShortOf4: rate(players.length - cleared4.length - lostBy4.length),
        clearedLimit: rate(players.filter((p) => p.final.stats.waves >= lastWave).length),
        meanWaves: mean((p) => p.final.stats.waves),
        meanKeepDamage: mean((p) => p.final.stats.keepDamage),
        meanRaidDamage: mean((p) => p.final.stats.raidDamage),
      };
    });
}

function integer(value: string, name: string, min: number, max: number) {
  const number = Number(value);
  if (!value.trim() || !Number.isInteger(number) || number < min || number > max) {
    throw Error(`${name} must be an integer from ${min} to ${max}.`);
  }
  return number;
}

function main() {
  const { values } = parseArgs({
    options: {
      seeds: { type: 'string', default: '12' },
      'first-seed': { type: 'string', default: '1' },
      biome: { type: 'string', default: 'all' },
      waves: { type: 'string', default: '20' },
      json: { type: 'boolean' },
      baseline: { type: 'string' },
      'max-wave4-drop': { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(`bun run balance:bench [options]

  --seeds N             Number of consecutive seeds (default 12)
  --first-seed N        First unsigned seed (default 1)
  --biome ID            all, ${biomeIds.join(', ')} (default all)
  --waves N             Stop after N cleared world waves (default 20, minimum 4)
  --json                Write raw match checkpoints and summaries as JSON
  --baseline FILE       Compare against JSON from the same settings
  --max-wave4-drop N    Fail if any cohort's wave-4 clear rate drops by more
                        than N percentage points (requires --baseline)`);
    return;
  }
  const firstSeed = integer(values['first-seed'], '--first-seed', 0, 0xffffffff);
  const count = integer(values.seeds, '--seeds', 1, 0x100000000 - firstSeed);
  const waves = integer(values.waves, '--waves', 4, 20);
  const biomes = biomeIds.filter((id) => values.biome === 'all' || values.biome === id);
  if (!biomes.length) {
    throw Error(`Unknown biome ${values.biome}. Use all or ${biomeIds.join(', ')}.`);
  }
  const settings = { firstSeed, count, waves, biomes, modes };
  const threshold = values['max-wave4-drop'];
  if (threshold !== undefined && !values.baseline) {
    throw Error('--max-wave4-drop requires --baseline.');
  }
  const maxDrop = threshold === undefined ? undefined : Number(threshold);
  if (maxDrop !== undefined && (!threshold?.trim() || !(maxDrop >= 0 && maxDrop <= 100))) {
    throw Error('--max-wave4-drop must be between 0 and 100 percentage points.');
  }

  return run(settings, values.json ?? false, values.baseline, maxDrop);
}

type Settings = {
  firstSeed: number;
  count: number;
  waves: number;
  biomes: (typeof biomeIds)[number][];
  modes: typeof modes;
};

async function run(settings: Settings, json: boolean, baselinePath?: string, maxDrop?: number) {
  const { firstSeed, count, waves, biomes } = settings;
  const baseline: { version: number; settings: Settings; matches: MatchResult[] } | undefined =
    baselinePath ? await Bun.file(baselinePath).json() : undefined;
  if (
    baselinePath &&
    (baseline?.version !== version ||
      JSON.stringify(baseline.settings) !== JSON.stringify(settings) ||
      !Array.isArray(baseline.matches))
  ) {
    throw Error(
      'Baseline must use the same benchmark version, seeds, biomes, modes and wave limit.',
    );
  }
  const matches: MatchResult[] = [];
  for (const biome of biomes) {
    for (let seed = firstSeed; seed < firstSeed + count; seed++) {
      for (const mode of settings.modes) {
        try {
          matches.push(simulateMatch(seed, biome, mode, waves));
        } catch (error) {
          throw Error(`Simulation failed for ${biome}/${mode}, seed ${seed}.`, { cause: error });
        }
      }
    }
  }
  if (baseline) {
    const matchKey = ({ biome, mode, seed }: MatchResult) => `${biome}/${mode}/${seed}`;
    const keys = new Set(baseline.matches.map(matchKey));
    if (
      baseline.matches.length !== matches.length ||
      matches.some((match) => !keys.has(matchKey(match)))
    ) {
      throw Error('Baseline must contain one match for each selected biome, mode and seed.');
    }
  }
  const summary = summarize(matches, waves);
  const prior = baseline && summarize(baseline.matches, waves);
  const delta = prior
    ? summary.map((row) => {
        const before = prior.find(({ cohort }) => cohort === row.cohort);
        if (!before || before.samples !== row.samples) {
          throw Error(`Baseline is missing comparable samples for ${row.cohort}.`);
        }
        return {
          cohort: row.cohort,
          wave4ClearPp: row.cleared4 - before.cleared4,
          wave4LossPp: row.lostBy4 - before.lostBy4,
          limitClearPp: row.clearedLimit - before.clearedLimit,
          meanWaves: row.meanWaves - before.meanWaves,
          meanKeepDamage: row.meanKeepDamage - before.meanKeepDamage,
          meanRaidDamage: row.meanRaidDamage - before.meanRaidDamage,
        };
      })
    : [];
  const fixed = (number: number) => Number(number.toFixed(1));
  if (json) {
    console.log(JSON.stringify({ version, settings, summary, delta, matches }, null, 2));
  } else {
    console.log(`${matches.length} matches · ${count} seeds per biome · wave limit ${waves}`);
    console.table(
      summary.map((row) => ({
        cohort: row.cohort,
        'Start W4 %': fixed(row.started4),
        'Clear W4 %': fixed(row.cleared4),
        'Lost by W4 %': fixed(row.lostBy4),
        'Stopped alive %': fixed(row.stoppedShortOf4),
        ...(waves > 4 ? { [`Clear W${waves} %`]: fixed(row.clearedLimit) } : {}),
        'Mean clears': fixed(row.meanWaves),
        'Mean HP lost': fixed(row.meanKeepDamage),
        'Mean raid damage': fixed(row.meanRaidDamage),
      })),
    );
    if (prior) {
      console.table(
        delta.map((row) => ({
          ...row,
          wave4ClearPp: fixed(row.wave4ClearPp),
          wave4LossPp: fixed(row.wave4LossPp),
          limitClearPp: fixed(row.limitClearPp),
          meanWaves: fixed(row.meanWaves),
          meanKeepDamage: fixed(row.meanKeepDamage),
          meanRaidDamage: fixed(row.meanRaidDamage),
        })),
      );
    }
  }
  if ([...matches, ...(baseline?.matches ?? [])].some(({ end }) => end === 'tick-limit')) {
    throw Error(
      'A match reached the tick safety limit. Inspect the JSON before comparing results.',
    );
  }
  if (maxDrop !== undefined) {
    const degraded = delta.filter(({ wave4ClearPp }) => wave4ClearPp < -maxDrop - 1e-9);
    if (degraded.length) {
      console.error(`Wave-4 regression in ${degraded.map(({ cohort }) => cohort).join(', ')}.`);
      process.exitCode = 1;
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
