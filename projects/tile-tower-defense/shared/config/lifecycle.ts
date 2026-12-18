/** Finished sessions disappear immediately; databases remain briefly for results/reconnects. */
export const resultRetentionSeconds = 120;

/** Hosted worlds expire one day after the last gameplay connection leaves. */
export const idleWorldMicros = 24n * 60n * 60n * 1_000_000n;
export const idleTickMicros = 30_000_000n;

/** Recent confirmed kills bridge client snapshots without an unbounded event log. */
export const recentDeathLimit = 128;
