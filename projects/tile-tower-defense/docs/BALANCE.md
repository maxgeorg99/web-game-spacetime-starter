# Balance benchmark

Run these commands from `projects/tile-tower-defense`. The benchmark runs locally
with Bun and uses the shared rules and scheduler from the game server.

## Capture and compare a tuning change

```sh
# Save the current results before editing a balance value.
bun run balance:bench --seeds 12 --json > /tmp/tower-balance-before.json

# Compare the same seeds and biomes after the edit.
bun run balance:bench --seeds 12 --baseline /tmp/tower-balance-before.json
```

The default runs twelve seeds in each of four biomes, up to wave 20.
For a quick early-game comparison, use `--biome sky --waves 4 --seeds 4` in
both commands. Increase `--seeds` or change `--first-seed` to sample more openings.
Capture a fresh baseline with the same settings when you change the sample.

Use `--max-wave4-drop N` with `--baseline` to return a failing exit code when
any biome, scenario and captain cohort's wave-4 clear rate drops by more than
`N` percentage points. Choose the tolerance before comparing a candidate.
Keep an eye on later-wave clears and early losses too. This gate is opt-in.

## Read the report

Each seed pairs two four-seat matches. **Defense** disables recruitment for all
seats. **Free-for-all** uses normal COM staging, targeting and recruitment.
All seats use the in-game COM policy. A simulated host still counts as a human
for match end, and its results are excluded from the cohort summary. The seed
varies COM choices and rotates captain assignments to the seats. Drafting and
road growth follow the game's existing rules.

- **Start W4** counts COMs that were alive when wave 4 began.
- **Clear W4** counts COMs credited with clearing wave 4 by the shared round.
- **Lost by W4** counts COMs whose keep fell during waves 1 through 4.
- **Stopped alive** counts COMs that survived until their run stopped before
  they could earn a wave-4 clear. The last human falling or the match reaching
  one survivor can end a wave before surviving seats receive clear credit.
- **Mean HP lost** measures cumulative keep damage, including damage recovered
  through healing. **Mean raid damage** measures keep damage dealt to opponents.

JSON includes every match's end reason and elapsed ticks, elimination wave,
tower builds, ranks and positions, route length, resources, leaks, and economy
and raid counters at each reached wave. Use a single seed to trace a surprising
result. A larger gap between defense and free-for-all points to a PvP effect
worth investigating. Compare within each mode after changing a balance value:
raids also change bounty, spending and later decisions, so the paired gap
includes those effects.

The benchmark covers COM play in four-seat matches at normal speed. Use human
playtests to evaluate strategy, difficulty and larger lobbies before release.
