import { unitDef } from '../config';
import { combatBalance } from '../config/combat-balance';
import { campaignWaves } from '../config/campaigns';
import type { WorldSeat, WorldState } from './world';

export interface RecruitStats {
  health: number;
  speed: number;
}
/** One-based lifetime wave. Combat purchases leave on the following wave. */
export function recruitDepartureWave(world: WorldState, seat: WorldSeat): number {
  return (
    seat.cycles * campaignWaves(seat.state.campaign).length +
    seat.state.wave +
    (world.round?.phase === 'combat' ? 2 : 1)
  );
}
export function scaledRecruitStats(kind: string, wave: number): RecruitStats {
  const unit = unitDef(kind);
  const n = Math.max(0, Math.floor(wave) - 1);
  const tuning = combatBalance.recruits;
  const openingHealth = tuning.openingHealthMultipliers[n] ?? 1;
  return {
    health: Math.ceil(
      unit.health *
        tuning.baseHealthMultiplier *
        (1 + tuning.healthPerWave * n + tuning.healthPerWaveSquared * n * n) *
        openingHealth,
    ),
    speed: Number(
      (
        unit.speed *
        tuning.baseSpeedMultiplier *
        (1 + Math.min(tuning.maxSpeedBonus, tuning.speedPerWave * n))
      ).toFixed(3),
    ),
  };
}
export function neutralHealthScale(waveIndex?: number): number {
  const opening =
    waveIndex === undefined ? undefined : combatBalance.neutralOpeningHealthMultipliers[waveIndex];
  return opening ?? combatBalance.neutralHealthMultiplier;
}

export function neutralWaveHealth(
  kind: string,
  waveMultiplier: number,
  waveIndex?: number,
): number {
  return Math.ceil(unitDef(kind).health * waveMultiplier * neutralHealthScale(waveIndex));
}

/** The original fixed road has no frontier. Use progress at impact, including burns. */
export function entranceProtection(progress: number) {
  const { tiles, reduction } = combatBalance.entranceWard;
  return reduction * Math.max(0, 1 - Math.max(0, progress) / tiles);
}

export function waveBounty(base: number, waveIndex: number) {
  const { fullWaves, laterFraction } = combatBalance.bounty;
  return waveIndex < fullWaves ? base : Math.ceil(base * laterFraction);
}
