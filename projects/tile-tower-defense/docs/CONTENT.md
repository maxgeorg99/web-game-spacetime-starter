# Content authoring

Edit TypeScript data in `shared/config`, format the files, and ask before running `bun run check`. Browser HMR reloads the workshop; republish the local SpacetimeDB module to change server rules. Reset an ended run when testing new balance. Never change a live schema or meaning of an existing ID without considering saved states.

## Units and wave previews

`units.ts` defines combat health, damage, range, cooldown, speed, meat cost, recruitability, reward and keep damage. `art` names a battlefield spritesheet; `avatar` names the dedicated portrait under `public/art` without `.png`. Recruitment and wave previews read the same definition as the simulation.

`unit-sprites.ts` owns presentation-only movement scale and measured ground/top
anchors for all 49 current and six legacy units. Source proportions are preserved
with a uniform scale; transparent 320px padding no longer shrinks Lancer, Horseman
or Swordsman relative to the 192px soldiers. Staging idles share the same pixel
scale. Golems, dragons and selected heavy monsters have explicit larger silhouettes;
this does not change collision, range, speed or balance. Health/shield bars and
burn badges sit above the measured silhouette. Death animations retain the moving
unit's scale. Add measured presentation data alongside any new unit definition.

To add a unit, add its data, copy the required licensed art, and register measured frame dimensions in `src/art.ts`. Recruitable units appear in the dock automatically; enemies become spawnable when referenced in `waves.ts`. Do not use spritesheet frames as a substitute for an available avatar portrait.

### Frontier balance and artwork in v0.74

New frontier segments keep four tiles of clearance from distant stretches of
road when turning back. Older routes stay intact. There is no tower quota.
Incoming enemies and raiders on expanding islands take 80% less damage at
the entrance. Protection falls linearly to zero at four tiles of progress,
including damage over time. From wave 5, neutral bounties on these islands
pay half, rounded up. Raider bounties retain their full value. Catapults
deal full direct damage and 60% to 20% splash from center to edge.

Slime, Mimic and Stone Elemental are neutral enemies with 256 px square portraits.
Slime and Mimic retain eight-frame 128 px movement and death strips. Stone
Elemental uses eight 256 px walk frames and five 256 px death frames. Its dust
lands on frame 4 (zero-based), when the arms break apart on the ground.
The nine Holy Tower icons come from the shared skill library. Replace source PNGs
under `public/art` and update frame dimensions before rebuilding. Vite packs
art and sound effects separately, validates the strip grids and crops common
transparent borders. Phaser uses the original frame size and offset for each
trimmed frame. Restart the dev server after changing source art.

### Wave-scaled recruitment balance

`combat-balance.ts` owns the provisional global tuning; `shared/game/unit-balance.ts`
provides the authoritative helpers used by recruitment comparisons and wave previews.
For one-based lifetime departure wave `w`, let `n = w - 1`: recruit HP is
`ceil(baseHP × 1.25 × (1 + 0.25n + 0.025n²) × openingScale)`.
`openingScale` is 0.50, 0.55, 0.65 and 0.82 for departures on waves 1–4, then 1. Speed is
`baseSpeed × (1 + min(0.6, 0.02n))`, rounded to three decimals.
Campaign cycles continue the wave count. HP and speed are frozen in new shared-round
flight manifests at departure and copied to fighters at landing. Legacy flights
without these fields retain base stats. Prices, bounty and keep damage are unchanged.

Unit comparisons and guide cards show HP, movement speed and keep damage; obsolete
unit attack-damage/attack-interval rows are removed. Tower attack stats remain visible.
`recruit-effects.ts` configures the eight implemented landed-recruit effects: shield,
projectile interception, control resistance, healing, frenzy, charge, guard and splash
evasion. `shared/game/recruit-effects.ts` owns activation, support ownership and saved
cooldowns. Monk healing is 7% of scaled max HP for up to three allies every three
simulation seconds, excluding self and capped per recipient across Monks. Old landed
fighters without ability fields remain unchanged. Neutral waves do not gain effects.

`recruit-effect-art.ts` registers measured 2112×192 Monk Heal and Heal_Effect strips,
eleven square 192px frames each, copied unchanged from the shared asset library for
Blue, Red, Yellow and Purple. Authoritative cast timers and bounded heal events drive
the caster pose and recipient overlay; events do not apply gameplay on the client.
Archer interception uses existing arrow art. Effect icons are configured alongside
balance values; localized descriptions interpolate those values.

`recruitEffectPresentation` in `presentation.ts` controls the blue shield bar,
larger interception arrow/trail/flash and longer Monk feedback. Shield fill is the
remaining authoritative shield divided by its starting value. The heal cross follows
the recipient, and a link identifies the source. Visual durations use presentation
milliseconds so combat speed-up does not shorten them; no gameplay timers change.

### Opening balance

New islands start with 210 gold, enough to buy a Mage Tower and a Catapult.
Neutral spawn HP is the unit's base HP multiplied by the authored wave multiplier
and the shared opening multiplier, then rounded up. Across all four biomes, the
opening multipliers are 0.75, 0.82, 0.90, 1.00, 1.08 and 1.17 for waves 1–6. Wave 7
returns to the standard 1.25 multiplier. Wave 3 spawns an enemy every 0.85 seconds.
On a campaign rollover, neutral scaling follows the repeated wave's index while
recruits use lifetime departure waves. Existing island balances and spawned
fighters retain their saved values.

See the [balance benchmark](BALANCE.md) for a repeatable comparison across biomes.

## Towers and skill trees

`towers.ts` defines price and base combat stats. Every tower must have a corresponding entry in `skills.ts`. Each node has a stable ID, branch/visual tier, icon path, rank cap, gold cost, effect, and optional prerequisite node/rank.

Implemented effects:

| Stat          | Calculation                                     |
| ------------- | ----------------------------------------------- |
| `damage`      | Base damage × (1 + sum of modifiers)            |
| `range`       | Base range × (1 + sum of modifiers)             |
| `attackSpeed` | Base cooldown ÷ (1 + sum of modifiers)          |
| `splash`      | Base splash radius + sum of modifiers, in tiles |

For example, three ranks of `perRank: 0.15` damage produce +45% damage. Modifiers are recalculated from base definitions and purchased ranks, so they never compound accidentally. Unlocking a second tier requires the named prerequisite at the configured rank. Purchases affect one placed tower, never the entire type. All three branches can currently be developed; mutually exclusive specializations are not implemented.

Only add effect types with real, tested simulation behavior. An icon or description must not promise an unimplemented ability. Gold spent on upgrades contributes to the configured sell refund.

## Waves and terrain

`waves.ts` is ordered. Each wave lists unit groups, count, spawn spacing in seconds and an HP multiplier. Preview numbers and spawn queues derive from this same data. Enemy positions are distance along the fixed road from `island.ts`.

Terrain defines whether building is allowed and gold/meat income. Each completed wave pays 25 base gold plus terrain income. Newly drafted terrain starts paying on the following wave. Terrain and structures are separate. Road placement, route validation and rotation are M3 features.

## Preview and validation

The **? Match guide** opens a menu for towers, enemies, recruits, land and waves. Each section shows its own stats and artwork. Select a built tower to inspect its current stats. `validateCatalog` runs at browser startup and server initialization. Tests verify referenced art files exist. Definitions contain plain JSON-compatible data so future database seeding can import these exact files.

## Shared world and expeditions

`shared/config/world.ts` defines sixteen stable island positions/names/colors and supported lobby capacities (4/8/16), flight time, staggered landing interval, capacity limits and expedition prices. Expedition unit IDs reference the regular unit catalog. `meatCost`, `keepDamage` and `bounty` are expedition-specific; combat health, speed and damage come from the unit definition. Keep world rules in `shared/game/world.ts`; Phaser only presents replicated flights and island snapshots.

### Captain colors

`shared/config/factions.ts` defines Blue, Yellow, Red and Purple, the matching building keys and measured unit animation strips. `world.ts` assigns a faction to each permanent seat. Assets under `public/art/factions/` are copied from the shared library, without recoloring. Warrior/Archer/Lancer run strips have 6/4/6 frames respectively. Captain navigation uses the four Human Avatars copied from the Bevy project. Recruit/send cards use its dedicated Warrior, Archer and Lancer portraits without a portrait border; these unit portraits are only supplied in red. Battlefield sprites use the correct faction variant. Expedition fighters carry `captainSlot` to preserve sender colors after landing. Older already-landed expedition fighters without that field keep their legacy appearance until removed.

## Full Bevy sending roster

`bevy-units.ts` contains all 40 configured units from the Bevy `units.toml`. These are editable, serializable TS definitions, not a runtime import. `meatCost` is the purchase price; `health`, `speed`, `reward` and `leak` drive arrival/combat. Source pixel speed/range values are divided by 64 to express tiles. The roster started with source health, bounty and keep damage. For v0.69, neutral Mage base health increased from 80 to 90. Source combat values omitted by TOML remain zero, with a one-second cooldown placeholder; no healing, armor matrix or special abilities are promised. Archer shots use the existing projectile behavior.

Warrior, Archer, Lancer and Monk retain their source meat prices. Berserker, Horseman, King and Swordsman have explicit initial prices of 5, 5, 7 and 3 meat. Only these eight are purchaseable; server validation rejects all enemy IDs. Legacy flight definitions remain available for expeditions already in transit.

`unit-art.ts` records measured movement strips. Assets and 36 dedicated portraits are copied into this project's `public/art`; Dragon, Mage, Knight and Dwarf use first-frame previews because the source points their avatar field at a movement strip. Warrior, Archer, Lancer, Monk, Berserker, Horseman, King and Swordsman have four faction variants. Monsters and faction-exclusive units keep their source art with sender-colored health bars.

`units.ts` combines the new roster with six legacy definitions so existing saves, neutral waves and in-flight expeditions remain readable. The Recruit tray lists only the eight player soldiers; the other 32 are enemy definitions. `world.ts` derives expedition stats and prices from that roster; legacy flight definitions remain for compatibility. Shared-world recruitment commands are rejected; all new UI purchases send to an opponent. Local mode can preview the roster but cannot send without a shared world.

## Audio

`shared/config/audio.ts` owns cue filenames, relative gain, cooldowns, default music/effects volumes and voice limits. `src/audio.ts` listens to presentation snapshots and detects new projectiles, impacts, keep damage, buildings, upgrades, airships and wave outcomes. Joining does not replay prior events. Camera visibility/distance attenuates combat. UI/outcome cues use their configured mix level.

The audio manager uses browser audio with an explicit first-interaction unlock, six-voice cap, per-cue cooldown and a global combat gap. Hidden/unfocused tabs pause music and stop effects. Mute and independent volume settings persist locally. Audio failure never blocks gameplay. Files are copied from the Bevy project's Sound Effects folder; no external filesystem paths or dependencies are used at runtime. No subjective mix/listening verification has run yet.

## Warfare catapult and generated airship

Catapult art was supplied from `Downloads/Warfare/Catapult`. Runtime copies live under `public/art/factions/{blue,yellow,red,purple}/catapult*.png`; retain the source pack's license. Idle and portraits are 256×256. Fire strips are 2304×256 (9 frames), load strips 1024×256 (4 frames), with no spacing. Tower `avatar` is separate from battlefield `art`. The stone uses the existing `rock` key so saved projectiles remain compatible.

Airships are transparent 128×128 PNGs generated by PixelLab Pro, job `973e4dd0-b272-4d35-ab43-9f3a0ab1ad59`, candidate 1. Blue source ramps `#203d70`, `#2b619c`, `#438ed1` were mapped with PixelLab's exact pixel tools to yellow (`#70501f`, `#a67f24`, `#e2b832`), red (`#702f3d`, `#a83d4c`, `#d65353`) and purple (`#483367`, `#704a99`, `#9a65c9`). Hull, cream canvas, outlines and transparency stay identical. Assets are bundled locally; no PixelLab service is needed at runtime.

Recruit portrait variants live in `public/art/factions/{blue,yellow,purple}/avatars/`; red reuses the source portraits. `factionPortraits` derives its supported keys from the eight faction unit sheets. PixelLab exact palette mapping replaces only cloth/plume/backing colors (`#693d5b`, `#924159`, `#e76161`, `#be6e61`, `#a86262`, `#d2aa88`); hair, faces, armor, outlines and transparency are preserved. Enemy/catalog portraits without a captain remain unchanged.

## Display text

Names and descriptions live only in `src/i18n/locales/en/content.json`. Add matching keys when adding config entries; keep stable IDs unchanged. Shared configs must not carry English display text. Skill trees use `branchIds` and numeric node branch indices; branch names, node names and descriptions are resolved by the client localization adapter. Use its localized types when rendering content. See [Localization](LOCALIZATION.md) for plural counts, translated UI and additional languages.

## Discovery drafts and terrain synergies

`shared/config/drafting.ts` defines rarity colors, offer weights, unlock depths and terrain bonus values. `shared/game/drafting.ts` generates three distinct offers, with a guaranteed uncommon-or-better slot. Depth is the larger of completed waves in the current cycle and placed expansions plus one. Offers are saved, so reconnecting cannot reroll them. The new-to-island badge means a type has not yet been placed here; it is not an account collection.

Groves gain 4 gold per orthogonally adjacent grove (both benefit); pastures gain 2 meat per neighboring grove; quarries gain 6 gold per neighboring tower; orchards gain 2 meat per neighboring pasture. Bonuses pay at wave completion. Perches add 25% base range to a tower on that tile. Shrines add 20% base damage within Euclidean distance two; multiple shrines do not stack. These bonuses add alongside skill modifiers. Springs heal up to three missing keep health on placement and pay both resources each wave.

`placementEffect` calculates the entire island income difference, including changed neighbors. Preview a location and tap it again to commit. New tiles reuse registered art and rarity accents. Road rerouting, rotation, tile replacement, account unlocks and paid rerolls remain unimplemented. Save format and transport commands remain compatible; existing terrain receives adjacency bonuses after the server module is updated.

## Twenty-wave campaign

The campaign has 20 authored waves. The original five opening compositions remain stable. Later Sky waves introduce all 32 non-recruitable Bevy enemies and the six enemies with temporary art. Three legacy enemies appear in the opening waves. Groups spawn in their listed order using the wave's interval and health multiplier.

The field guide lists every wave and all eight terrain discoveries with illustration, rarity, effect and unlock depth. Longer-run difficulty requires manual balancing.

### Additional enemy art

Bee and Torch Goblin debut in Sky wave 6, Boom Fish in wave 7, Slingshot
Gnome in wave 9, Bat in wave 16, and Imp in wave 18. Selected Ocean, Highlands
and Volcano waves also use the new enemies. Each replaces four enemies with
matching combat stats, which keeps the wave's count and combat budget stable.

All six use 192 × 192 movement and death frames. Slingshot Gnome has six
movement frames and ten death frames. Keep the stable unit IDs when
replacing art and update `unit-art.ts`, `unit-sprites.ts` and `death-art.ts`.

## Windmill and dedicated discovery sprites

Windmill is the ninth tile: rare, unlocked at discovery depth two, weight two. Towers within two tiles gain +15% base attack speed, additive with attack-speed skill modifiers. Multiple windmills do not stack. It gives no income and cannot host a tower. Placement preview counts only towers that gain speed; combat and tower inspection use the same `effectiveStats` rules.

Six dedicated sprites replace placeholders for quarry, orchard, perch, shrine, spring and windmill. Runtime PNGs under `public/art/tiles` are 96×96 with transparency. `landmarkArt` in presentation config records display width and measured footprint anchors. The perch platform remains under a built tower. Draft cards and the field guide reuse the same art keys. See `TILE-ART.md` for source jobs, prompts and preparation. Original meadow, grove and pasture art remains unchanged.

## Mage Tower: authoritative elemental skills

The stable `sentinel` ID now displays Mage Tower. Base price 120 gold, damage 16, range 2.8 tiles, 0.9-second cooldown. It begins with an arcane bolt. `shared/config/magic.ts` defines the three schools, skill nodes, 15-point budget, capstones and balance constants. Each school has three three-rank skills followed by a one-rank capstone; buying the capstone requires nine prior points in that school. Only one capstone fits the total budget. Gold costs are 20/25/35 per rank, then 90 for the capstone.

Primary hits combine all learned elements. School appearance follows the greatest investment; a tied purchase prefers the branch just purchased. Frost slows 30/40/50%, extends duration and improves bolt damage. Deep Freeze makes every fifth cast freeze its primary target for 0.8 seconds, followed by three seconds of freeze immunity. Fire applies burn with a bounded per-target stack count (one to four); repeat applications preserve the stronger damage/duration and refresh it, rather than creating unbounded per-tower effects. Ignition makes every fifth cast deal additional area damage on impact. Lightning adds 2/3/4 jumps, with upgrades to reach and damage retention. Overcharge makes every fourth cast jump twice more with no damage loss. Bounces apply damage only; they cannot spread frost/burn or trigger further capstone explosions.

Shared scheduled combat increments cast counters, snapshots spell parameters on launch, applies effects on impact, ticks burn, controls movement/freeze, and selects the next nearest living unvisited chain target (ID breaks ties). Chain projectiles are queued for the next tick. Burn deaths pass through the existing single bounty/kill accounting. Parameters, visited IDs, timers, cast count and in-flight spells are saved in the authoritative JSON. There are no client combat timers, random procs, optimistic purchases or client target choices for Mage gameplay.

Existing Sentinel towers remain placed. The authority marks them once with `magicVersion: 1`; old Sentinel ranks are cleared and their upgrade spend is refunded, preserving the base purchase and sell accounting. Old in-flight arrows finish normally. World ticks persist migration even between waves; solo restore/commands migrate before execution. Browser restore explicitly disables gameplay migration/refunds and waits for replicated state.

Presentation reuses the reference Bevy Ice/Fire/Tesla mage sprites (128×256) across captain colors. Arcane/frost wizard cloth has controlled palette variants; fire/lightning retain their source wizard styles. Faction changes derive from matching base-tower palettes. All ground anchors use the measured 230/256 base. Four 32×32 bolt PNGs derive from the Shaman's first 128px frame and the static fireball; three existing spell icons supply skill buttons. Capstones add a second ground sigil, enlarged impact/overcharge feedback, and status visuals render frost rings, frozen sprites and burn stack flames. New files live under `public/art/magic`, `public/art/mage-*.png`, and `public/art/factions/*/mage-*.png`. Retain the source asset pack license; no external asset service is required.

### Independent islands

Use **Start wave** to begin the next neutral wave. You can build, upgrade, and
sell towers while waiting, while drafting, and during combat.

### Shared rounds in new sessions

`worldBalance.draftSeconds` gives captains 20 seconds before every wave in
free-for-all and Team mode, including the opening and rounds after the last
road extension. The host starts with 2–16 players within the selected 4/8/16-seat
capacity. Each wave starts when the draft timer expires. Missing draft
input selects the first saved offer and first valid expansion cell. Captains
can switch between Land, Build and Recruit during the draft. Tower construction,
upgrades and selling are available during drafting and combat.

Wave completion, income and the next draft wait for every surviving island to
clear its enemies and inbound expeditions. Islands that clear early keep their
current wave number until then. Reconnecting restores the captain's seat.
Empty seats close to new players after the match starts. The host can fill them
with COM captains before starting. The match ends when at most one captain
survives or all human captains are defeated.

### Combat speed-up votes

`worldBalance.speedUpDelaySeconds` (30) is the unaccelerated combat delay before
speed voting unlocks. `maxCombatSpeed` (4) is the unanimous multiplier. Each
surviving human contributes an equal fraction of the increase from 1× to 4×; COMs
follow the humans without voting. The existing wave button shows the unlock
countdown, then current speed and votes. Tap to vote, tap again to withdraw.
Votes reset every wave. Drafting runs at 1×.

Only living human seat owners can vote, using normal sequence validation.
Disconnected humans remain eligible and retain their saved choice; spectators and
eliminated players cannot vote. Elimination recalculates the denominator. Old
shared snapshots without timing fields start a fresh delay; independent worlds
retain their old 1× behavior.

`shared/game/speed.ts` supplies the same calculation to authority and UI.
`shared/game/world-clock.ts` advances the authoritative scheduler using fixed
simulation steps, including COM decisions and airships, with saved fractional
credit for intermediate speeds. It stops at the combat boundary so speed cannot
consume planning time or trigger another wave. Survival statistics and the unlock
delay measure scheduler time; combat/status/control durations use simulation time.
This uses scheduler ticks, not browser clocks or catch-up after server downtime.

## Player-directed frontier growth

New shared-match islands store `path` and `expansions` in their JSON snapshot. Missing `path` retains the original road for old saves. The starting island and road are unchanged. During a draft, choose a discovery card, preview an outlined direction at the entrance and tap again to confirm. Each choice prepends three cells to the enemy route, reveals a three-cell-wide strip of land, and places the selected discovery beside the new road. Remaining new cells are buildable meadow. The draft timeout chooses the first valid option deterministically.

`shared/config/expansion.ts` owns segment length, coordinate radius (12) and land cap (625). Valid routes do not cross existing roads, towers or non-meadow terrain, and new road cells cannot touch an older road edge except at the intended entrance connection (preventing closed loops); at least two road cells must enter undiscovered land. Growth stops if no valid direction remains, while waves continue. This first pass extends one entrance; it does not add branching or multiple spawns. Preview, placement, auto-choice and combat share authoritative rules in `shared/game/paths.ts`. Path changes preserve existing fighters' positions and projectile targets. Discovery tier unlocks count expansion choices, not the number of meadow cells revealed. The camera fits revealed land and draft options, and island origins are spaced to accommodate growth.

## COM opponents

In a shared-match lobby, the host opens **Match setup** and chooses **Add COM** to fill the next empty seat. The same button reads **Remove COM** when the lobby is full and has computer captains. Team mode also lets the host fill every remaining seat at once. One human plus 1–3 COMs and two humans plus 1–2 COMs use the default four-seat free-for-all rules. Larger lobbies allow repeated COM personalities with slot-numbered names, up to fifteen COMs alongside one human. In free-for-all, COMs can attack each other. COM seats count toward session occupancy. The roster locks on start, and defeated COMs do not restart. Legacy independent campaigns cannot add COMs.

`shared/game/com.ts` runs only from the scheduler-authorized server tick. It chooses at most one command per living COM per decision interval, then applies the same `worldCommand` validation and resource costs as a human. Clients only send lobby management commands and render replicated snapshots. Synthetic `com:<slot>` owners cannot match authenticated hexadecimal SpacetimeDB identities. Optional per-seat COM state preserves decision and raid timers across saved snapshots, with no schema or reducer signature change.

`shared/config/com.ts` controls one-second decision intervals, twelve-second raid spacing, three-passenger batches, desired tower counts and draft scoring weights. The policy values income/healing from offered discoveries, places affordable towers by road coverage, buys legal upgrades and sends affordable soldiers to surviving opponents. It respects shared phases, flight limits and incoming capacity. It has no resource bonuses, network calls, LLM service or client timers. Difficulty/balance still needs playtesting.

After updating the world module, create a session and open **Match setup**.
Choose **Add COM**, select a captain, close the picker and choose **Done**.
Start the match and watch the COM draft land, build during drafting and combat,
and launch airships when waves begin.

Named COM profiles now live in `shared/config/com.ts`: Rook favors fast raids and Watchtowers, Mara favors Mage Towers and defense, Ivo favors income and Catapults. Saved seeds vary decisions and cadence, with no resource cheats. The picker prevents duplicate captains in four-seat lobbies and supports individual removal before start. Portrait references point to replaceable PNGs under `public/art/captains`. Rook was generated by PixelLab; Mara and Ivo by the built-in OpenAI image generator with user approval.

## Attack and defense matchups

`shared/config/damage.ts` preserves the reference project's four-by-three multiplier matrix. All 40 imported units carry their original `attack_type` and `defense_type`; Watchtower is Pierce, Catapult Blunt, and Mage Tower Magic. Towers are not damageable entities, so they have no unused defense category. Legacy six-unit definitions remain untyped and take/deal neutral damage for compatibility.

Every new projectile stores its attack type. Impact applies the multiplier separately to each target; splash, ignition and chain jumps never reuse a multiplier from a previous target. Burn stores its type and applies resistance during ticking. Melee uses the same matrix. Keep damage, rewards, prices and health are unchanged. Existing untyped projectiles/burns finish with their original flat damage. UI labels in English, German and Spanish show attack/defense types and exact matchup multipliers on hover. This introduces counters but does not add evasion, armor points, tower health or divine towers.

## Match results and world retirement

The shared `matchOutcome` helper identifies victory/defeat from authoritative world snapshots. A defeated human can spectate while other humans remain; the match stops once one captain remains or every human has lost, so unattended COMs cannot keep it alive. The result dialog uses captain art, a short entrance animation (disabled for reduced motion), wave/kill totals and distinct victory/defeat sounds. Victory audio reuses the reference project's `assets/Sound Effects/win.mp3`.

Finished worlds send authenticated terminal slot reports (`claimed=0, capacity=0`) to the coordinator. The session becomes `finished`, disappears from the lobby and no longer counts toward creation quotas. Late or repeated reports cannot revive it or extend its grace period. `shared/config/lifecycle.ts` gives results 120 seconds before physical deletion. The local provisioner deletes generated world databases and directory records, retrying interrupted cleanup. Hosted clients can trigger cleanup after the grace period. A daily Vercel job also removes retired worlds. New hosted worlds retire after 24 hours without a gameplay connection, without generating a match result. See [hosted world lifetime](SESSIONS.md#hosted-world-lifetime). Captain profiles are retained. Existing worlds need the updated world module to report completion.

## Run statistics

`shared/game/statistics.ts` records authoritative counters inside each island snapshot. New runs start at zero; old snapshots start a **partial** report on their next tracked action/tick. Restart resets counters; shared campaign cycles retain them. Live statistics open with the ▥ HUD button, individual tower inspections show damage/kills/shots, and the result dialog expands into a match report. The session menu lists the captain's latest 50 completed shared matches.

Damage is health actually removed after defense multipliers, capped to remaining HP. Kills credit the lethal hit once; direct shots, splash, ignition, chained bolts, burns and legacy defenders use the same accounting. Projectile source survives selling a tower and reconnecting. Tower-type aggregates include sold towers. Combined burn stacks credit the latest applying tower; slow credits the strongest effect's source, freeze its applying tower. Control is frozen enemy-seconds plus non-overlapping slow enemy-seconds times strength, a status-duration measure rather than inferred extra damage. Damage per gold uses gross tracked tower build/upgrade spend, not net sale cost.

Economy separates wave income, bounties, build/upgrade spending, meat purchases and sales; starting balances and migration refunds are not earned income. Raid conversion divides keep-reaching troops by landed troops; still-living troops make it provisional during play. Keep damage is capped to remaining keep HP. The survival clock stops at elimination; surviving expedition troops may continue contributing until the match ends. No account-wide achievements or wave-by-wave event log is implemented.

Finished worlds submit bounded JSON reports through a publisher-authenticated IDC outbox to the coordinator. A private `run_report` table and identity-scoped `my_run_reports` view retain history after world/session deletion. Immutable world/owner keys deduplicate retries; each owner retains 50 reports. Terminal slot reporting waits for successful archival acknowledgment, with a 30-second retry delay on error. Consequently an unavailable/mismatched coordinator retains the finished world for retry instead of deleting its report. Reports are stored for human seats, including disconnected players; COMs are not account history. Legacy per-world identities remain distinct from coordinator identities; start a new session with the coordinator identity for account history.

Rollout order: regenerate coordinator module bindings, generate both clients, publish the coordinator, then publish worlds/new-session module. Existing worlds require a world module update to record statistics. Old already-deleted worlds cannot be reconstructed. Never reset databases to apply this additive schema.

## Unit death presentation

The original 40 unit families and six additional enemies have configured death sequences in `shared/config/death-art.ts`, including all four colors of the eight soldiers. Lizard reuses its attack strip as explicitly approved. Authoritative combat records bounded recent kills in optional saved `State.deaths`; the client plays death art only for removed visible actors with a matching record. Keep arrivals and defender retirement are excluded. No schema/binding change; existing world modules require republishing to emit records. See [Death animations](DEATH-ANIMATIONS.md) for measured sheets, timing and rollout. Verification remains pending approval.

## Biomes and campaigns

The original environment is **Sky Islands**. In a shared-world lobby, the host uses the biome button beside **Match setup** on desktop or in the menu on mobile to select Sky Islands, Volcano, Deep Ocean or Highlands. Everyone sees the replicated choice; guests may inspect the picker but cannot change it. Start match locks the biome. Existing saves without biome/campaign fields retain Sky Islands. A shared match ends once the surviving islands clear wave 20 and its raids. Every surviving captain who ties for the highest remaining keep health wins. A match also ends early when one captain remains or the last human falls. Active shared saves that already looped finish with their saved keep health on the next step.

`shared/config/biomes.ts` owns the stable biome IDs, campaign mapping, terrain palette and atmosphere colors. `shared/config/campaigns.ts` resolves `sky-v1`, `volcano-v1`, `ocean-v1` and `highlands-v1`; the original waves stay in `waves.ts`, while Volcano has twenty explicit compositions in `campaigns/volcano.ts`. Every island receives the selected campaign, including COMs and late lobby joins. Queue creation, spawn timing/health, completion, COM progression, previews and the guide resolve that campaign. Unknown saved campaign IDs are rejected; do not remove released campaign versions while saves still use them.

Volcano uses basalt-colored ground, warm readable roads, layered ridges, a shaded crater with branching lava and staggered jumping fireballs. Volcano has no clouds. Background layers respond to camera pan and zoom with different parallax strengths; this provides 2D depth, not a rotating 3D viewpoint. Existing landmarks, towers, tile effects, unit resistances and airships are retained. The four lobby thumbnails are local SVG illustrations. Reduced motion stops atmospheric movement. New report JSON includes optional campaign metadata; old reports display Sky Islands. New biome/wave labels are localized in English, German and Spanish without flavor paragraphs.

Rollout: publish the coordinator's additive report metadata validation, then the game module/new-world template and frontend when authorized. No schema signatures changed, so no generated bindings were edited. Existing worlds require the updated game module for the set-biome action; no reset is necessary. Full-campaign difficulty and visual contrast need manual playtesting. Deep Ocean adds twenty explicit waves in `campaigns/ocean.ts`, progressing from fish shoals to armored turtles and sunken stone guardians. Its reef palette, pale paths, layered coral/kelp silhouettes, light shafts and sparse rising bubbles keep the battlefield readable. Reef layers shift with camera pan and zoom; reduced motion freezes scenery and hides bubbles. Existing movement and unit abilities are unchanged. Ocean balance remains provisional pending full-campaign playtesting.

Highlands adds twenty explicit waves in `campaigns/highlands.ts`: gnomes and gnolls introduce the foothills, followed by dwarves, bears, centaurs, minotaurs, ogres, gryphons and stone golems. Ochre/moss terrain, slate cliffs and pale roads accompany three parallax mountain planes, snow caps, pine silhouettes and restrained drifting mist. Reduced motion freezes drift and parallax. The picker uses two columns on desktop and compact thumbnail rows on narrow screens. Highlands difficulty remains provisional until full-campaign playtesting.

## Lobby capacity

In **Match setup**, the host chooses **Free-for-all** with 4, 8 or 16 seats, or **Team mode** with two to eight captains per side. Guests can inspect these settings. **Start match** becomes available to the host once free-for-all has at least two captains or both teams are full. Saved seat-array length is the authoritative capacity; old four-seat snapshots remain four-seat worlds. Only the host can resize a lobby. Downsizing rejects if any removed slot is occupied, without moving or removing players. New seats inherit the selected campaign. Starting locks capacity; overflow joins spectate and reconnects retain their slot.

The original four island positions and factions remain stable. Twelve outer positions reuse the four faction art sets; numbered navigation/attack targets distinguish players. The roster scrolls and larger worlds can zoom further out. In 8- and 16-seat lobbies, the captain picker shows open seats and lets the host choose a quantity on each card. A group fills open slots in seat order through one lobby order. The server rejects the whole order if there is too little room. Expand a captain's lobby count to remove a specific seat. Four-seat lobbies use one copy of each captain.

Directory capacity reporting and coordinator result validation accept up to sixteen players. Capacity-only directory changes may take the existing thirty-second reporting interval to appear. No schema/reducer signature changes or binding regeneration were needed. Replication remains one complete JSON world snapshot and rendering remains unoptimized; this enables playtesting, not a sixteen-client performance guarantee. Publish coordinator validation before dependent world modules. Create a new world to use updated code; existing saved worlds are not automatically republished.

## Departure lounge

The initial screen uses existing 128×128 blue airship art and 256×256 blue captain art. The transparent illustrated game wordmark is generated artwork at `public/art/branding/tiled-tower-defense-logo.png`, created with the built-in imagegen tool on 2026-11-18. Its text remains the game brand “Tiled Tower Defense”; the image has an accessible text alternative. Scenery is decorative SVG/CSS, with reduced-motion support for airship drift.

Captain name is entered on a boarding pass and saved through existing Create/Join actions. Create world reveals a short naming form; successful creation returns focus to the opener and lists the provisioning world. Run history is a native dialog, preserving private report subscriptions. Session occupancy is presented as occupied captains / capacity, with existing stale-data indication. UI strings live in all three locale catalogs. Future authenticated profiles and progression are a separate milestone; current anonymous identity/save behavior is unchanged.

## First load and menu feedback

The initial HTML supplies a loading indicator before scripts, fonts or art arrive.
`main.ts` loads the menu separately; `menu-app.ts` imports `game-runtime.ts` only on
Join. The runtime loads the existing measured asset set with Phaser and creates the
scene/UI before opening the world connection. Switching worlds reuses those textures.
Failed files prevent entry and offer Reload. Connection attempts have a 30-second
timeout and Reconnect/Rejoin actions; runtime preparation has a 120-second timeout.
Asset progress is completed-file progress, not downloaded bytes. No selective
campaign loader, service worker or external asset CDN was added.

The menu uses a lossless WebP copy of the original logo, retaining its dimensions
and transparency. Fira fonts use `font-display: swap`. Account/session connection,
world provisioning and world entry have status text and reduced-motion-aware spinners.
Loading text is localized in English, German and Spanish.

## Compact mobile controls

On phones, short landscape windows and touch tablets up to 1100px, the top bar
shows resources, **Match setup** during the lobby and the menu. The menu groups
map navigation, wave preview, biome selection, guide, statistics and settings.
**Start match**, the phase countdown and the combat speed vote share a button
at the bottom beside **Actions**. Open the dock to build, draft land or send
troops. Its top-right **×** stays in place while the cards scroll. Choosing a
tower or discovery closes the dock for placement. Inspecting an opponent opens
recruitment. The camera fits the island around the dock until the player pans
or zooms. Desktop keeps the start and speed controls in the top bar.

Drag with one finger to pan; pinch with two fingers to zoom around their midpoint
and move the map. Lifting one finger continues panning without selecting a tile.
My island and World view are available in the menu. Side panels scroll within the
safe viewport in landscape. Mobile layout and gestures await manual device playtesting.

Map gestures now track native browser pointer IDs with pointer capture, so a
finger that started on the battlefield continues moving the map across HUD edges.
Touches beginning on controls remain UI interactions. Manual pan/zoom persists
through replicated island expansion and phase changes; choosing an island/world
view or rotating the device reframes the map. This follow-up awaits manual testing
in a freshly rebuilt Android app.

### Mobile recruitment

Recruit cards buy one unit per enabled tap; there is no quantity field. Each card
shows its portrait, name and meat cost. The opponent selector stays above the
roster, and Compare stats contains health, speed, keep damage and traits. Mobile
uses a vertically scrollable two-column roster. Buttons and scroll position remain
stable across replicated updates.

In shared matches, purchases wait in a saved staging area beside the castle while
the current wave is defended. The owned staging pad opens recruitment when tapped.
The original 5×5 island has an extra front row and column (x=3 or y=3), giving
11 fixed recruitment tiles and a 6×6 starting footprint. These paved, outlined
tiles cannot host towers, discovery placements or road extensions. They are
reserved separately from economy tiles, so they add no income or draft progress.
One idle sprite per unit type shows its total purchased count (for example ×3),
combining targets only for presentation. Purchase targets and flight packing remain
saved individually. Eight current soldier types fit in the eleven display slots;
the 30-passenger transport cap is unchanged. Unit types keep stable display slots.
Three airships wait in separate berths off the castle-side front corner; the
separate island is removed. Each parked ship is reused for an outgoing flight,
leaving its berth empty. Takeoff eases upward from its actual parked position,
including its current idle bob, before joining the replicated flight trajectory.
Unused ships stay parked. After a flight resolves, its ship returns visually to
its berth; this presentation-only return does not delay recruitment or departures.
Reconnects show existing flights at their current progress without replaying takeoff.
`airshipPresentation` controls berth spacing, sprite size and animation durations.
Recruitment buttons and opponent selection are unchanged. At the next wave start,
up to three airships carry up to ten mixed units each to their chosen opponents. Different targets need separate ships; the target is fixed per purchase.
Recruitment is available during drafting and combat. Staged troops wait at the
recruitment pad until departure.

Meat is paid when recruited. A target eliminated before departure refunds the
purchase; eliminated captains lose their staged army. Staging does not delay wave
completion. Incoming staged troops and current flights share a bounded per-target
reservation limit. The sent statistic advances on departure; spending is net of
pre-departure refunds. UI shows staging capacity and next-wave departure timing.

Commands remain disabled pending acknowledgement; taps are not queued in the
browser. COMs use the same staging rules. Legacy independent worlds retain immediate
launches, and legacy single-unit flight snapshots remain supported alongside mixed
manifests. Existing deployed shared worlds need the updated module and frontend.
Visual checks and full gameplay verification remain pending user approval.

### Fixed recruitment edges and idle animations — 2026-11-24

`shared/config/recruitment.ts` defines the eleven fixed cells.
`shared/game/recruitment.ts` shares reserved-cell and stack calculations between
simulation, COMs and presentation. New road segments cannot enter those cells;
revealed verges skip them, and build commands reject them even on old meadow.
Existing saved roads, towers and special terrain are preserved instead of overwritten,
so older expanded islands may have fewer recruitment cells. On those legacy layouts,
excess type badges share the remaining display cells; create a fresh session for
the full eleven-cell footprint. No save reset or schema change is needed.

The original buildable island and castle remain in place. Clicking an owned
recruitment tile opens the existing controls. The camera bounds include the added
edges and waiting fleet. No floating recruitment island, barracks, crates or dock
geometry remain. Server updates are needed for the new authoritative reservations.

All eight recruits now use real idle strips from the shared asset library in all
four captain colors. `shared/config/idle-art.ts` records measured square frames,
frame counts and ground anchors: Warrior/Berserker/King 1536×192 (8 frames),
Archer/Monk 1152×192 (6), Lancer 3840×320 (12), Horseman 2560×320 (8), Swordsman
4160×320 (13). Copied unchanged to `public/art/factions/<color>/idle/`. All 32
source dimensions were measured; the eight blue strips were visually inspected.
No new generated art. Keep the shared library's original asset license.

Idles run at six frames per second with staggered starting frames. Larger padded
sheets preserve the same pixel scale and use measured ground anchors. Reduced
motion disables idle playback and mooring bob. Full frontend refresh loads the
new sheets. Manual visual verification of the edge layout is pending.

### Team mode and crew art

- `shared/config/teams.ts` defines equal teams of two through eight, road geometry, six land drafts, opening raid capacity and rescue squads. Each road starts seven rows deep and five columns wide. Each extension adds two rows. The captain chooses the way in and the discovery. Adjacent strips share one island grid.
- `shared/game/teams.ts` determines friendly roads, legal targets, rescue eligibility and results. Construction on a teammate's road spends the builder's gold. Only that builder upgrades or sells the tower. Kills count for the builder. Bounties and land income stay with the road's captain. Displaced captains earn base income and can still build, raid, reinforce and vote.
- The server steps each island together. `Battlefield` caches positions for the current step. A tower uses one cooldown across the island and prioritizes the least distance left to a keep. IDs are local to a road. Carry the target road and the source road through projectile impacts, chain lightning and damage over time. Do not persist the cache.
- When a keep falls, remove every tower on its road, every tower built by its captain elsewhere and their outstanding shots. Keep earned statistics and grant no sale proceeds. Apply this once at defeat so a displaced captain's new towers on surviving roads stay in play.
- A crew can stage 12, 18, 24, 32 and 40 raiders per enemy road for the first five departures, then 48. There is no tower count limit. Both sides' COMs evaluate raid targets using the health and tower counts at the start of the same tick, before relic healing and purchases.
- `rescueSquads` offers two archers for 4 meat, one shield-bearing warrior for 6 or one swordsman for 3. Use player unit IDs with faction portraits and sprites. Attack overrides apply only to rescue fighters. The warrior can hold unarmed enemies. Squads march from the friendly keep immediately and stay for up to eight simulation seconds. A captain may send and receive one squad per wave. Opening the picker locks the suggested target until the player changes it or closes the picker.
- `shared/config/crews.ts` maps stable save IDs to colors and original 16×16 transparent PNGs under `public/art/crews`. Localize `crew.*` in the UI catalogs. Sky Islands uses Moon Fleet and Sun Fleet, Deep Ocean uses Pirates and Navy, Volcano uses Stone Legion and Ember Guard, and Highlands uses Wolf Clan and Eagle Clan. The art pack loads all eight before play. Team results use the saved campaign. A last-keep win shows the winning crest, name and remaining HP. A wave-limit result compares both totals, with the local crew on the left.
- Run `bun run balance:teams 3` for three seeds across the four biomes and seven sizes. Each pairing runs twice with sides reversed and fails on score or activity differences. Add `opening` after the seed count to measure focused and distributed first-wave raids for each recruit. These commands produce one JSON record per run. Simulation timings exclude database and network costs.
