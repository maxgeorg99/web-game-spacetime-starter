import { unitDef } from '../config';
import { combatBalance } from '../config/combat-balance';
import { campaignWaves, type CampaignId } from '../config/campaigns';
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
  const openingHealth = n < tuning.openingWaves ? tuning.openingHealthMultiplier : 1;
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
export function neutralHealthScale(waveIndex?: number, campaign: CampaignId = 'sky-v1'): number {
  const opening =
    campaign === 'sky-v1' && waveIndex !== undefined
      ? combatBalance.skyOpeningHealthMultipliers[waveIndex]
      : undefined;
  return opening ?? combatBalance.neutralHealthMultiplier;
}

export function neutralWaveHealth(
  kind: string,
  waveMultiplier: number,
  waveIndex?: number,
  campaign?: CampaignId,
): number {
  return Math.ceil(unitDef(kind).health * waveMultiplier * neutralHealthScale(waveIndex, campaign));
}
