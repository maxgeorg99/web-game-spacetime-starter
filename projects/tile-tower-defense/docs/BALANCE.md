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

Use `--min-wave3-clear N` to return a failing exit code when any cohort's
wave-3 clear rate falls below N percent. Use `--max-wave4-drop N` with `--baseline`
to return a failing exit code when any biome, scenario and captain cohort's
wave-4 clear rate drops by more than N percentage points. Pick the cutoffs
before comparing a candidate. Use `--first-seed` with a separate seed range to
check that the result holds there. Compare later-wave clears as well to see how
far the tuning affects the match.

For an opening-focused comparison, use `--waves 4 --seeds 24` for the baseline
and candidate. Start with a provisional `--min-wave3-clear 80` target on the
candidate, then use wave-three keep damage to compare cohorts that all clear.
Run the full 20 waves before tuning the next part of the curve.

## Read the report

Each seed runs three four-seat matches.

- **Defense** disables recruitment for every seat and reports the three opponents.
- **Free-for-all** uses normal COM staging, targeting and recruitment and reports
  the three opponents.
- **Delayed opening** uses the free-for-all rules and reports the host. The host
  waits 22 seconds before making decisions, then follows its assigned COM policy.
  This measures the effect of spending time on the controls before making a move.

The simulated host counts as a human for match end in all scenarios. The seed
varies COM choices and rotates captain assignments to the seats. Drafting and
road growth follow the game's existing rules. Version 2 JSON baselines include
the delayed-opening scenario and wave-3 rates. Recapture version 1 baselines before
comparing.

- **Start W3** counts players alive when wave 3 began. **Clear W3** counts
  players credited with clearing it. **Lost before W3** counts keep losses
  in waves 1 and 2.
- **HP lost through W3** averages damage through wave 3 or the end of the run,
  whichever comes first. Healing can make total damage exceed the starting HP.
- **Start W4** counts players alive when wave 4 began.
- **Clear W4** counts players credited with clearing wave 4 by the shared round.
- **Lost by W4** counts players whose keep fell during waves 1 through 4.
- **Stopped alive** counts players that survived until their run stopped before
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
