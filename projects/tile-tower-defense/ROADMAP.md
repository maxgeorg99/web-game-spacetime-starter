# Tile Tower Defense — living roadmap

## Vision

A small keep on a floating island. Draft land, expand your island, build and specialize towers, inspect the next wave, and recruit soldiers who march out to meet it. Later, airships carry armies between players' islands. Preserve the useful Bevy mechanics, with the quieter parchment/green visual language of the Rive experiment.

## Working rules

- Finish and verify one playable milestone at a time. Update this document before ending each session.
- TypeScript config files are the source of truth for units, towers, waves, terrain, balance, and tower skill trees. Stable string IDs; no executable callbacks or renderer objects in content.
- One rendering-free simulation shared by the local workshop and authoritative SpacetimeDB module. Phaser renders snapshots and emits commands; it does not own combat rules.
- Use the smallest useful implementation. No generic ECS, ability scripting engine, editor framework, matchmaking, or airship simulation before a milestone needs it.
- Tests protect gameplay invariants and authority. Browser checks cover the actual play loop. Never mark unverified work complete.

## Playtest priorities — 2026-11-24

Ordered follow-up from the multiplayer playtest. Implementation is not verification.

1. **Wave-synchronized recruitment and airships — implemented, awaiting playtest.**
   Recruit while defending into a visible staging area beside the castle. At the
   next shared wave start, airships pick up and launch the queued troops toward
   their selected opponents. Provisional limit: three ships, ten mixed units each.
   Purchases retain their target; different targets require separate ships. Meat
   is paid on recruitment, eliminated targets refund at departure. COMs follow
   the same rules. Legacy independent worlds keep immediate sends.
   The earlier synchronized completion/income change remains, but was not what
   the playtest's “sync waves” request meant.
   Visual follow-up: three persistent parked ships now become the departing
   flights, with a short takeoff and visual return. The isolated Playwright
   preview verifies sprite continuity; full-match behavior remains provisional.
2. **Prevent circular build routes — implemented, awaiting playtest.** Reject a
   frontier segment that touches an older road edge except at its intended entrance
   connection. Keep ordinary turns; do not rewrite already saved routes.
3. **Per-player speed-up votes — implemented, awaiting playtest.** After 30 real
   scheduler seconds of combat, the wave button offers a reversible speed-up vote.
   Each living human contributes equally from 1× to 4× (four humans: 1×, 1.75×,
   2.5×, 3.25×, 4×). COMs follow the humans' choice. Disconnected humans retain their
   vote and remain eligible; elimination removes their contribution and denominator.
   Votes and the delay reset each wave. Drafting stays at normal speed.
4. **Wave-scaled soldiers and stronger raids — implemented, awaiting playtest.**
   Scale recruit HP and movement speed with departure wave, with matching previews
   and frozen flight stats. Early raid HP is reduced, and neutral HP ramps up
   through Sky's opening. See [wave-scaled recruitment balance](docs/CONTENT.md#wave-scaled-recruitment-balance).
5. **Distinct sent-unit effects — implemented, awaiting visual playtest.** All eight
   recruits have explicit effects. Archer intercepts projectiles; Monk heals 7% of
   scaled max HP. Saved state and shared simulation own all abilities. See below.
6. **Continuous tower construction — implemented, awaiting playtest.** Build,
   upgrade and sell during both drafting and combat. Waves start when the draft
   expires and end once every surviving island clears its enemies and incoming
   raids.
7. **Wave-20 endgame — implemented, awaiting playtest.** Shared matches end after
   wave 20. The surviving captains tied for the most remaining keep health all
   win. The usual early end still applies when one captain remains or all human
   captains have been eliminated.
8. **Opening balance — tuning implemented, awaiting playtest.** More starting
   gold and first-draft time give players room to build. All four campaigns ease
   neutral enemy health through wave 6 and space out the wave-3 swarm. Seeded
   matches compare defense, free-for-all and a delayed opening, with wave-3
   survival and keep damage feeding the next tuning pass. See [Balance benchmark](docs/BALANCE.md).
9. **First load and menu loading — implemented, awaiting manual verification.**
   Show immediate startup feedback, load Phaser/battlefield assets on Join, show
   actual artwork progress and distinct connection/provisioning states, and offer
   recovery on failure. Reuse the engine/textures across worlds. Serve a smaller
   lossless WebP menu logo and show fallback text while fonts load. CDN changes
   and selective per-campaign asset loading remain future measurement-driven work.

User moved implementation to priority 9 while manually playtesting recruits.
Initial findings: Archer interception and Monk healing were not noticeable; the
shield circle looked poor. Presentation revisions are implemented pending another
playtest. See [Unit playtest](docs/UNIT-PLAYTEST.md) for observations and follow-up.

### Recruited-unit effects — implemented, tuning provisional

Starting values below are playtest hypotheses. Effects apply only to landed
recruits. Each unit keeps moving; these do not reintroduce melee attack damage.

| Unit      | Effect                                                                                                                                                   | Counterplay                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Warrior   | **Shield:** arrive with a shield worth 25% of scaled max HP; no regeneration.                                                                            | Sustained fire exhausts the shield.                                                               |
| Archer    | **Covering fire:** intercept one tower projectile every 5 simulation seconds for itself or a same-sender recruit within 1.5 tiles. Ready on landing.     | Multiple shots exhaust interception; chain jumps and existing burns are unaffected.               |
| Lancer    | **Steadfast:** halve slow strength and freeze duration on this unit.                                                                                     | Direct damage remains fully effective.                                                            |
| Monk      | **Mend:** every 3 seconds heal up to three nearby wounded recruits from the same sender for 7% of each target's max HP, within 1.5 tiles; excludes self. | Burst damage and isolating the support. Each target receives at most one Monk heal per 3 seconds. |
| Berserker | **Frenzy:** move 35% faster while below half HP.                                                                                                         | Burst through the threshold; healing above half HP removes frenzy.                                |
| Horseman  | **Charge:** move 40% faster for the first 3 seconds after landing.                                                                                       | Defense deeper along the route; normal slows still apply.                                         |
| King      | **Royal guard:** other recruits from the same sender within 1.5 tiles take 15% less damage. Kings cannot receive this aura; strongest aura only.         | Spread the group, eliminate escorts, or use burst damage.                                         |
| Swordsman | **Evasion:** take 40% less damage from splash hits when not the primary target.                                                                          | Single-target towers and direct splash targeting. Burns and chain hits retain normal damage.      |

Explicit serializable definitions live in `shared/config/recruit-effects.ts` and
runtime state in optional Fighter ability fields. Old landed fighters retain their
behavior; newly landed recruits gain abilities, including passengers in older
flights. Shield HP, cooldowns, per-target healing lock, charge and cast timers persist.
Neutral enemies never gain abilities. Support only applies to newly landed recruits
from the same sender. Healers select lowest HP fraction then ID; casters and archers
resolve in stable ID order. Frozen healers/archers cannot activate their abilities.

Damage reduction precedes shield absorption and HP removal. Statistics credit HP
actually removed, excluding shield absorption; kill/bounty accounting stays single.
Swordsman uses explicit collateral-hit context. Auras use live positions; duplicate
Kings cannot stack. Archer interception removes the whole projectile, including its
splash, burn/freeze and future chain. Already launched chain jumps cannot be intercepted.
All clocks use fixed simulation steps, preserving speed-up and save behavior.

Monk presentation reuses the library's faction-colored Heal and Heal_Effect sheets
(2112×192; eleven 192px frames). Cast pose plays on the Monk and the heal overlay
follows each recipient. Reduced motion shows a static pose/effect. Archer uses the
existing arrow art and an interception spark; shields, royal guard and speed bonuses
have lightweight indicators. English/German/Spanish effect text appears in recruitment
comparisons and the field guide. Visual readability and final balance need playtesting.

### First implementation handoff

Shared simulation now defers island completion to the world round barrier, keeping
income and draft availability synchronized. Legacy snapshots whose islands already
finished are not rewarded twice. Frontier previews, manual placement and automatic
drafting all use the same new road-contact rejection. Added regression cases for
staggered clears, pending flights, save restoration, single income awards and a
loop-closing route with an ordinary turn still available.

Authored files formatted. Tests, lint, typechecks, builds and browser checks were
not run; manual verification remains pending. No publish/deployment or bindings
changes. Existing deployed worlds need an authorized module publish to receive
these shared-rule changes. Offer `bun run test:server` alongside focused domain
checks when the user wants automated verification.

## Milestones

### M1 — config-driven playable foundation (implemented)

- [x] Standalone Phaser + TypeScript project and build commands.
- [x] Typed, validated configs for three towers, three recruits, enemies, five waves, land tiles, and balance.
- [x] Per-tower skill allocations with three branches, ranks, prerequisites, costs, and visible effective stats.
- [x] Floating island, fixed initial road, tower placement/selection, attack feedback and health bars.
- [x] Next-wave preview using the same definitions as spawning; victory/defeat/restart.
- [x] Meat-funded recruits march in reverse, stop to fight, take damage, and retire at the entrance (Bevy behavior).
- [x] Draft a terrain tile between waves and place it on an adjacent empty cell. Forest/farm income; finite island bounds.
- [x] Config catalog with character/tower previews and skill-tree inspection.
- [x] Local workshop and server-authoritative single-island mode using the same rules; generated bindings, reconnect, command errors.
- [x] Domain, build, browser, and isolated server verification; README and session handoff.

M1 deliberately uses a fixed road. Land expands building/economy choices; it does not pretend to reroute enemies. The original server mode had one island per identity; the active world milestone replaces the default with four shared seats. Configs are imported by the server; database catalog seeding is deferred.

### M2 — playable balance and content fidelity

- Playtest gold/meat income, recruitment timing, branch value, and five-wave difficulty.
- Add Bevy fire, frost, Tesla, and holy towers only alongside implemented/tested effects.
- Expand enemy/recruit roster, attack/defense effectiveness, wave variants and richer animation.
- Add more skill tiers and meaningful specialization; consider respec only after playtests show a need.
- Validate every catalog reference, asset, and upgrade effect. Add catalog export/seed tooling when database definition tables become necessary.

### M3 — island drafting as the central mechanic

- Draftable road pieces, rotation, connectivity and legal entrance/keep paths.
- Preview path changes before placement; reject stranded routes.
- Economy buildings, recruitment buildings and resource workers where they add decisions.
- Save format migrations and larger-island camera controls.

### M4 — shared sessions and independent islands

- Lobby, session ownership, two identities, reconnect and cleanup.
- Separate island economies and neutral waves; explicit planning/combat phases.
- Concurrent-command and two-browser tests. Normalize snapshot storage only when replication size or queries justify it.

### M5 — airship expeditions

- Recruit expedition armies, load capacity, departure, visible travel and arrival.
- Enemy-island combat, rewards, victory rules; server-authoritative orders and timing.
- The four-island slice below brings basic transport forward; richer transport gameplay remains deferred.

### M6 — release preparation

- Mobile interaction, accessibility, audio, art polish, performance/load checks.
- Abuse limits, private data where required, deployment, public playtests.
- Android delivery in progress: Capacitor guest-preview shell and APK/AAB artifact
  workflow added; native login implemented pending callback deployment/device
  validation, signing and Play release remain.
  See [Android delivery](docs/ANDROID.md).

## Session log

### Multiplayer command fix — placeholder tower IDs

Restricted tower lookup to upgrade/sell orders. World transport includes `tower: 0` on all orders, which previously blocked building, recruitment and wave starts with “Tower not found.” Added an unrun regression case using transport-shaped payloads; automated verification awaits user approval.

### 2026-10-29 — first implementation session

Inspected Bevy recruitment, TOML towers/skill trees, and Rive island art/simulation. Chose Phaser rendering plus shared TypeScript domain and TypeScript SpacetimeDB module. Preserve the reverse-path recruit mechanic; avoid copying the old dual-simulation architecture. Foundation implemented and previously checked with domain tests, local server integration, build and browser playthrough. Later multiplayer changes require their own verification.

## Active milestone — four-island persistent world

User priority supersedes the original milestone order: implement M4/M5's small playable core now.

- [ ] Four permanent island seats in a shared SpacetimeDB world; preserve existing solo saves.
- [ ] Live rendering of all four islands; drag, keyboard pan, wheel zoom, island/home/overview shortcuts.
- [ ] Choose opponent and unit; server validates ownership, resources, sequence and capacity.
- [ ] Visible airship travel, staggered entrance spawning, defenses active outside neutral waves.
- [ ] Independent neutral waves and economies; completed five-wave runs loop in world mode.
- [ ] Reconnect preserves ownership; full worlds permit spectators. Hosted worlds expire after 24 hours empty.
- [x] Update manual play instructions and handoff.
- [ ] Verify the multiplayer slice: manual playtest first; automated checks only after user approval.

Updated decision: one Units roster sends purchases to opponents. Existing saved defenders remain; new shared-world recruitment is disabled. Lost islands may restart in their existing seat, but cannot dodge an incoming flight. Airships targeting a destroyed keep are cancelled. Four seats persist until an explicit administrative reset; matchmaking, extra worlds, alliances, timed rounds and public hosting are deferred. World persistence requires a disk-backed SpacetimeDB server (not `--in-memory`).

### 2026-10-29 — multiplayer implementation handoff

Implemented the active slice in config, shared domain, server reducers, four-island rendering and expedition UI. Checkboxes above remain open until the gameplay is verified. Generated SDK bindings and formatted authored files; no automated lint, type checks, tests or browser checks were run for this slice. Added focused domain tests for seats, sending, arrivals and defense between waves, awaiting approval to run. The new local world uses disk-backed port 3106, leaving the previous solo database untouched. See `docs/MULTIPLAYER.md`.

### Captain faction identities

Mapped the four permanent seats to Blue, Yellow, Red and Purple. Buildings and defenders load the matching asset-pack sprites; recruitment/build/send previews follow the owning captain. Expedition fighters store their origin slot so their sprites and health bars retain their sender's identity after landing. Airship accents and world markers use the same palette. Existing neutral enemies keep their original art. Authored files formatted; automated and visual checks await approval.

Captain portrait follow-up: copied the four Human Avatars directly from the Bevy project for world navigation. Restored its dedicated unit portraits on recruitment/send cards with faction-colored borders; only red unit portraits exist for this roster. No automated or visual checks run.

## Active slice — one sending roster and full Bevy catalog

User decision: unit purchases always attack a chosen opponent. Remove the separate Recruit action, preserve old saved defenders, and prevent new defensive recruitment in shared worlds.

- Import all 40 entries from Bevy `units.toml` into editable TypeScript configs.
- Copy movement sprites and available portraits into this project; preserve faction variants where provided.
- Provide one searchable Units tray with opponent, quantity, meat cost, health, speed and keep damage.
- Keep legacy IDs readable for existing waves/saves; no save reset.
- Preserve source health/speed/leak/reward values, convert pixel distances to tiles, and explicitly price previously unsendable monsters.
- Automated verification remains pending user approval.

Implementation handoff: all 40 source entries are available in the searchable Units tray. Removed Recruit UI and blocked the shared-world recruit order. Imported 40 movement strips, 36 dedicated portraits and 32 faction movement variants, all local to the project. Kept legacy snapshot IDs and neutral waves unchanged. Added an unrun per-unit purchase/arrival regression case and updated the previous command regression for the new recruit rejection. Balance and visual verification remain pending; no automated checks run.

## Current correction and sound pass

Only eight player soldiers belong in Recruit: Warrior, Archer, Lancer, Monk, Berserker, Horseman, King and Swordsman. The remaining 32 source units stay enemies. Recruit still sends to the chosen opponent, following the earlier confirmed flow. Enforce the roster in both UI and server; existing flights remain readable.

Sound pass: local Bevy audio, editable cue volumes/cooldowns, music and effects sliders plus mute, sound after user interaction, quiet background tabs, camera-distance combat audio, and bounded overlap. Verification remains opt-in.

Implementation handoff: Recruit now exposes exactly eight soldier IDs and server orders reject the other 32 source types (existing flights are preserved). Field guide separates recruits from enemies. Removed recruit portrait borders. Added local audio assets, config-driven cue mix, camera-aware combat sound, music, mute/volume settings, first-interaction unlock and quiet background tabs. Updated unrun domain cases for the eight allowed/32 rejected IDs. Formatting only; tests, browser checks and listening playtest await approval.

Recruit simplification: removed the search field, filtering state and unused search styles. All eight recruits are shown directly. Formatted; automated checks not run.

## Active implementation — coordinator and independent persistent worlds

Use two module codebases: coordinator directory/profiles/activity and the existing game module deployed once per session. Add a trusted local provisioner that reads pending requests and publishes named world databases; browser clients never receive publishing credentials. Preserve and register the original world. Multiplayer menu supports captain name, create, join/resume, retry and return to sessions. Record membership activity for a later 30-day cleanup job; do not delete sessions now. Verification remains opt-in.

Coordinator implementation handoff: added the separate coordinator module, captain naming, persistent session directory with pending/ready/failed creation, trusted single-worker provisioning, menu join/resume/retry and per-world connections. Registered Original islands without resetting its save. Recorded directory/membership activity with minute heartbeats for future 30-day cleanup; no deletion job. Generated both SDK bindings and published locally. Added an unrun captain rename/save-preservation regression. Formatting only; automated and browser verification pending user approval. See `docs/SESSIONS.md` for deployment and recovery limits.

## Active release preparation — slots, Maincloud, itch.io and mobile

Report authoritative occupied seats from each world to the coordinator through the trusted worker; distinguish available slots from online presence. Build itch.io artifacts with relative asset URLs, production endpoint configuration and a Butler GitHub workflow. Prepare Maincloud coordinator deployment and persistent worker hosting without touching existing unrelated databases. Improve touch pan/pinch, safe-area layout and small-screen controls. Tests/build verification remain subject to the user's opt-in preference.

Credential setup: created ignored `.env.provisioner` placeholders for Maincloud admin and Butler keys, plus a committed example. Added explicit `provisioner:maincloud` and `secrets:github` commands; the latter sends values to repository secrets over stdin and is not run automatically. GitHub Pages cannot run the worker; permanent worker hosting remains open. See `docs/CREDENTIALS.md`.

## Active slice — on-demand Vercel provisioning and push releases

Implemented the serverless provisioning endpoint using the SpacetimeDB 2.10.2 JS HTTP publish protocol; private coordinator leases prevent overlapping invocations, and caller authorization is delegated to the coordinator. The menu starts creator-owned pending sessions and reads world slot counts while open. Added Vercel build/function configuration, secret setup and a path-filtered main-branch release workflow (coordinator → Vercel → itch.io). Existing worlds remain on their current module version; fleet migrations and 30-day cleanup are future work.

Handoff: Vercel login/project link complete; sensitive production publisher token configured; all five GitHub secret names confirmed present. User explicitly declined checks for this slice. No local lint, typecheck, build or integration check was run. Production cutover and the stable provisioner URL remain pending. Stop only the Maincloud legacy worker before enabling the endpoint. See `docs/VERCEL.md`.

Production cutover: authorized by user and performed on 2026-10-29. Coordinator migrated without resetting saves; Vercel production READY at https://tiled-tower-defense.vercel.app. Maincloud legacy worker stopped, local worker preserved. GitHub endpoint variable configured. Required deployment builds/typechecks passed after fixing script module declarations. Standalone checks and gameplay verification remain skipped at user request. Push-release workflow is configured locally and must be committed/pushed to activate.

itch.io upload completed and processing succeeded: `maxgeorg99/tiled-tower-defense:html5`, build `2247444`, version `vercel-cutover-20261029`.

## SpacetimeDB 2.14.0 upgrade — 2026-10-30

Pinned the client, both modules, Vercel compiler, release CLI and optional worker image to 2.14.0; refreshed lockfiles and regenerated both binding sets. Generation also restored bindings for the existing provisioning authorization/lease reducers. No production publish or existing-world migration was performed.

With user approval, all three TypeScript checks, ESLint, 26 domain/world tests, frontend production build and the legacy server integration test passed. Both modules published successfully to an isolated local 2.14.0 server. The frontend build retains its large-chunk warning. Server integration covers the legacy solo flow, not coordinator provisioning or IDC; browser playtesting and production compatibility remain unverified.

IDC assessment: direct world-to-coordinator slot reports can replace polling, but IDC does not publish new databases. Retain the Vercel function for on-demand worlds. A CI-prepublished world pool could remove runtime provisioning in a separate change. See `docs/SESSIONS.md` for trust, rollout and capacity requirements.

Follow-up review: confirmed production has an on-demand function rather than a continuous worker. Recommend IDC for slot reporting while retaining database publishing. Migration must enable coordinator slot subscriptions in production, resolve the menu's 60-second stale-report policy, register trusted world identities and confirm same-server delivery support. No runtime changes or automated checks performed in this review; detailed handoff added to `docs/SESSIONS.md`.

### IDC slot reporting implemented — 2026-10-30

Added publisher-registered world identities, typed world-to-coordinator outboxes, occupancy updates and 30-second heartbeats. One pending call per world bounds the outbox; failed results retry with backoff. Vercel and the local provisioner configure new worlds, and the menu consumes coordinator updates with legacy/stale HTTP fallback. Existing saved worlds retain polling because their original init did not record a reporting administrator; enrolling them requires a separate trusted migration. Vercel remains responsible for database creation.

Validation approved by the user: bindings generated; all three typechecks, lint, 31 unit tests, frontend build, solo server regression and actual two-world IDC delivery/authentication/recovery/heartbeat integration passed. Tests used isolated local databases, leaving existing local and production saves untouched. Existing build chunk warning remains. No browser or hosted rollout verification. See `docs/SESSIONS.md` for deployment order, generation commands and handoff.

### IDC-only reset and release — 2026-10-30

User explicitly authorized discarding old worlds locally and on Maincloud and deploying the hosted version. Removed HTTP slot polling, the public world slot table, administrator slot reporting and legacy provisioning branches. Every world now requires IDC configuration; stale reports remain labeled as last reported without a network fallback.

Deleted the three directory-listed local worlds and one hosted world, reset both coordinators, and created Fresh islands in each environment. Unrelated databases were untouched. The updated local provisioner is running. Actual Maincloud IDC delivery passed on disposable databases before reset; those probes were deleted.

All three typechecks, lint, 31 unit tests, solo server regression, IDC integration and production builds passed. The live Vercel smoke check caught an extensionless Node ESM import; fixed it to `.js` and redeployed successfully as `dpl_CkjTwx485kHGsmqrbKvtXkHL4MET`. Live creation, repeat provisioning, unauthenticated rejection and IDC reports passed; both fresh worlds have four free seats. itch.io build `2255349`, version `idc-only-20261030`, processed successfully. Formatted two existing store HTML files required by the release format check. No browser gameplay verification in this cutover. The disposable local integration server was stopped; the normal local server and worker remain running.

Handoff: reload and choose a captain name again after the directory reset. Commit/push to `main` triggers the existing release workflow; this reset is not part of that workflow. Future releases update the frontend, coordinator and bundle used for new worlds; they do not automatically republish existing worlds.

## Catapult and airship art — 2026-10-30

Replaced the Catapult tower's cannon placeholder with the supplied Warfare sprites in blue, yellow, red and purple. Measured 256px frames: nine firing and four loading frames, driven by authoritative cooldown snapshots with reduced-motion support. Added matching tower portraits and the supplied stone projectile. Reduced the catapult display canvas from 112px to 80px following user playtest feedback.

Generated a transparent 128px airship with PixelLab Pro and used exact palette replacement for the four captain variants. The renderer now uses these sprites, mirrored toward the destination, with existing troop labels and travel timing. Alpha and non-team pixels match across all variants. No gameplay balance or save schema changes.

Typechecks, lint, 26 unit tests and build passed during integration; browser rendering confirmed the catapult and all four airship textures loaded using disposable preview data. Final scale adjustment was formatted; user is playtesting at localhost:5175. The persistent local database on port 3106 is running; production was not deployed.

### Follow-up — building scale, flight movement and recruit colors

Reduced the keep from 130px to 92px, standard towers from 65px to 48px and other structures from 75px to 58px. Preserved the user's latest 70px catapult size. Airships now render at 112px with a gentler arc and frame-based smoothing instead of restarting a tween on every snapshot. Visual prediction is capped at 250ms and does not spawn troops or change server state. Small bob/roll respects reduced motion.

Added 24 PixelLab exact-palette portrait variants for all eight recruits (blue, yellow, purple); red uses the original. Recruit cards resolve the owning captain's faction. Checked all 32 rendered portraits in the browser and verified recolors preserve alpha and every non-team pixel. Typechecks and lint passed; browser checks confirmed four ship textures and continuous forward movement between snapshots. Uses disposable preview data, not a live multiplayer playthrough.

## Localization and responsive UI — 2026-10-30

Added i18next with typed keys, bundled English UI/content catalogs, locale fallback and CLDR plural counts (including zero/one/other troop labels). Migrated menus, HUD, canvas labels and content display text; HTML interpolation is escaped. Structured upgrade failures let clients translate reasons while preserving server messages. Backend/transport errors remain English. See `docs/LOCALIZATION.md` for adding languages.

Consolidated compact layouts in `src/responsive.css`: 44px touch targets, safe-area spacing, horizontal recruit scrolling, collapsible actions, a tower upgrade sheet, short-phone panel scrolling and a landscape side dock. Fixed nested localization spans accidentally hidden by world-control CSS. Camera fitting considers compact HUD/dock bounds; rotation preserves the viewed island or overview. Collapsing actions reframes the battlefield. Existing drag/pinch controls remain available.

Validation: 31 domain/world/localization tests, all TypeScript checks, lint, formatting and production build passed. Chromium exercised build/recruit layouts at 320×568, 390×844, 667×375, 844×390, 1024×768 and 1440×900, plus dock collapse/restore, upgrade opening/closing and field guide. Short landscape dock contents intentionally scroll within the panel. Browser checks use disposable data with the real renderer/UI; physical-device touch and a live multiplayer match remain manual checks. Build retains the existing large-chunk warning. No production deploy.

## Discovery drafting — 2026-10-30 (awaiting manual playtest)

Implemented three distinct weighted offers with a guaranteed uncommon-or-better slot. Eight terrain types span four rarities; orchard/shrine unlock at depth two, spring at depth three. Island size preserves depth across campaign cycles. Offers derive from saved game data and remain stored until placement; existing pending offers remain valid.

Groves reward neighboring groves; pastures reward groves; quarries reward towers; orchards reward pastures. Perches add 25% base range, shrines add 20% base damage within two tiles (non-stacking), and springs produce both resources and heal up to three keep health on placement. Combat, inspection, income and placement previews share these rules.

Added rarity cards, new-to-island markers, colored tile ghosts, exact benefit previews, neighborhood indicators, two-tap confirmation, landmark color accents and reduced-motion-aware placement pulses. Uses existing art. Road rerouting and dedicated landmark illustrations remain future work; this slice does not complete M3.

Added unrun regression cases for stable/gated offers, adjacency income, consumed drafts, terrain combat stats, non-stacking shrines and capped healing. User chose manual playtesting: no lint, typechecks, tests, builds or browser verification run. Authored files formatted. No local/production publish performed. Multiplayer is the only browser mode: update the intended local world's module before playtesting; HMR alone cannot change authoritative rules. Existing terrain gains adjacency bonuses without a save reset. Current drafts retain saved offers; the next completed wave uses the new pool.

### Click-outside dismissal — 2026-10-30

Field guide closes on a backdrop click/tap; presses inside its content or padding remain open. Tower inspection closes when pressing outside the panel, before the next battlefield selection so another tower can still open normally. Existing close buttons and Escape remain available. Formatted; automated and browser checks not run, following the user's manual-playtest preference.

### Draft readability, illustrated tile guide and 20 waves — 2026-10-30

Reserved a non-shrinking, clipped artwork area for tile previews so sprites and tile shadows cannot spill over card names/descriptions; centered artwork also fits narrow cards. Field guide now presents all eight tiles as illustrated cards near the top, with rarity, effects and unlock depth.

Expanded the five-wave campaign to 20 authored waves. Preserved the first five wave IDs/compositions for saved queues; wave five now describes an early milestone. Waves 6–20 introduce all 32 enemy roster types through themed swarms, durable columns, fast hunts and heavy mixed assaults. All three legacy enemy IDs remain represented in the opening. Eight recruitable soldiers stay player units. New groups use existing health/speed/keep-damage behavior; no unimplemented monster abilities are promised. Campaign length and world looping already derive from the catalog length.

Added an unrun roster-coverage/20-wave invariant. Formatted authored changes; lint, typechecks, tests and browser checks remain skipped per manual-playtest preference. Balance across the longer campaign is provisional. Local publishing is part of making this change available for the ongoing playtest; production untouched.

Local handoff: module compilation and publish to `tile-tower-defense-world` succeeded without a destructive migration. Fresh islands now uses the 20-wave campaign; existing progress is preserved. Frontend changes use Vite HMR. No gameplay/browser verification performed.

### Catapult aiming — 2026-10-30

Catapults now record their actual target position when firing and rotate the existing sprite toward that point in projected screen space. Facing persists through firing/reloading and land redraws. Moved the rotation pivot to the chassis center so it turns in place. Existing saves tolerate the optional aim field and acquire it on their next shot. No client-side target selection or simulation duplication. Authored files formatted; automated/browser checks remain skipped for manual playtesting.

Catapult aiming reverted at user request: restored the original fixed orientation and sprite anchor, removed target recording and rotation configuration. Existing saved aim fields are harmless unused JSON. All earlier drafting, guide and campaign changes remain. Formatting only; no automated or browser checks.

### Windmill and dedicated discovery art — 2026-10-30

Added a ninth rare tile, Windmill: +15% base attack speed within two tiles, non-stacking, available at depth two. Shared combat/inspection/placement calculations include the aura. Added an unrun regression for radius, exact speed, non-stacking and incremental preview counts.

Generated quarry and orchard with PixelLab Pro Flash. PixelLab then exhausted its account allowance; user authorized switching to OpenAI. Generated the remaining perch, shrine, spring and windmill with built-in OpenAI image generation using the quarry as reference. Prepared 96×96 transparent runtime PNGs with nearest-neighbor resizing where needed, inspected the final art and measured alpha footprints. Six files total approximately 62 KB. Large OpenAI sources stay outside the runtime bundle. Island, draft and field guide share dedicated art keys; perch remains visible under a built tower. Art provenance/prompt record: docs/TILE-ART.md.

No automated tests, lint, typechecks or browser checks run, following the user's manual playtest preference. Asset dimension/file-size inspection and formatting only. Local publication follows for Fresh islands; production untouched.

Local handoff: module compilation and publish to Fresh islands succeeded; existing save retained. Reload the browser to load the six new image textures. Previously saved draft offers remain valid; Windmill can appear in subsequent eligible drafts. No production deployment.

### Timber grove overflow — 2026-10-30

Found incorrect slicing: forest.png matches Tree1's eight 192×256 frames, previously registered as six 256×256 frames. Replaced the oversized single-tree display with a compact three-tree composition from existing Tree1/Tree3 assets, without generating art. New grove.png is 96×96, 2.1 KB, with visible bounds safely inset. Island, draft and field guide share the new asset. Removed unused incorrect sheet registration and oversized render special case. Forest ID and bonuses unchanged. Inspected the composed PNG and measured source frames; no automated tests or browser checks, per manual-playtest preference.

Grove scale follow-up: increased battlefield display width from 76px to 84px (about 11%) at user request, preserving the footprint anchor and inset tree cluster. Formatting only; no automated or browser checks.

### Watchtower ground alignment — 2026-10-30

Measured all four faction watchtower sprites: 128×256 canvases with visible bounds (4,46)–(124,230). Bottom padding previously lifted the displayed tower about 10px off its intended ground contact. Anchored watchtowers at y=230/256 instead of the canvas bottom, preserving their width and horizontal center. Client presentation only. Formatted; no automated or browser verification, following manual-playtest preference.

## Mage Tower replacement — 2026-10-30

Replaced Sentinel's display/config role with a Mage Tower while retaining its stable saved ID. Implemented Frost/Fire/Lightning branches, 15 total points, prerequisites, 10-point capstones, hybrid primary hits and dominant-school appearance. Deep Freeze: periodic primary freeze plus immunity. Ignition: periodic impact explosion. Overcharge: periodic extra jumps with full damage retention. All purchases, cast counters, projectile payloads, statuses, damage ticks, target selection, death rewards and limits run in shared server-authoritative logic. Client only renders replicated state; client restore explicitly disables gameplay migration/refunds.

Migrates old Sentinel investments once on authority, refunding upgrade gold and clearing old ranks while keeping the tower/base spend. World ticks handle idle migrations; old arrows and saves remain readable. No table/reducer schema changes, so generated bindings need no edit.

Reused Bevy wizard/tower art and spell icons, created arcane/frost palette variants, four faction appearances for each aspect and compact 32px spell projectiles. School/capstone sigils, frost/freeze presentation, burn stack markers and chain arcs show replicated effects. Skill panel displays school points, total budget, prerequisites and capstones; field guide/localization updated.

User explicitly chose manual playtesting again. Added but did not run focused skill/status/chain/capstone/migration/determinism regressions and a real-server mage purchase/effect scenario; added the mage suite to the normal test command. No lint, typechecks, tests or browser verification run. Authored files formatted and art inspected. Balance and actual gameplay remain unverified; local module publication is the next playtest handoff step. Production untouched.

Mage handoff: module compilation and non-destructive local publish to `tile-tower-defense-world` succeeded. Fresh islands now runs authoritative mage rules and migrations. Reload localhost:5175 for new textures and skill UI. Existing Sentinel upgrade refunds occur once on the server. No standalone checks, tests or browser playthrough were run; user will verify manually.

### Clear burn status badge — 2026-10-30

Replaced tiny triangle stack markers with the existing pixel-art flame icon and a numeric stack count on a dark, orange-bordered badge above the health bar. Badge is created only for affected units, follows authoritative burn state, hides on expiry and is destroyed with its actor. No combat changes; no server publish needed. Formatted; manual playtesting only.

### Locale catalogs as the single display-text source — 2026-10-30

Removed duplicated English names/descriptions from shared tower, unit, terrain, wave and skill definitions, plus faction/island labels. Shared configs retain IDs, gameplay values and art references; the client i18n adapter adds typed localized display text. Skill branches now use stable IDs instead of English labels or positional translation keys. Tower panels, prerequisites and the field guide consume localized content; server prerequisite diagnostics reference the stable skill ID. Saves, node IDs and authoritative gameplay rules are unchanged.

Extended localization coverage for all skill descriptions/branches, translated node labels and English fallback, unchanged gameplay data, and rejection of duplicate display fields in shared catalogs. These additions have not been run locally; manual playtesting remains the user preference.

Release handoff: formatting and brace issues were fixed in commits b6a6f72 and 5250df7. GitHub release 41133563974 completed successfully. Fresh islands on Maincloud (tile-td-c20096a1909c-1) was subsequently updated with the released Mage Tower module using --delete-data=never; publication succeeded. The user identified the reported unknown skill as a legacy case. No world reset was performed.

### German browser-language support — 2026-10-30

Added complete German UI and content catalogs, including all towers, branches, skills/capstones, terrain, waves, units, factions, islands and accessibility labels. Registered German in the bundled i18next resources; browser locales de/de-DE/de-AT/de-CH resolve to German, with explicit ?lang=de/en overrides and English fallback. The same bundled code runs inside itch.io’s iframe without translation-network requests. Added wrapping/hyphenation for long German card and skill text.

Added unrun regression coverage for German regional locales, plural counts, catalog key parity and interpolation placeholders. German catalog keys are also checked against the English type shape by the normal release build. Formatted authored files; no local tests, typechecks, builds or browser checks run, per manual-playtest preference. Manual preview: localhost:5175/?lang=de (or reload with German browser language); ?lang=en restores English. German is not yet confirmed deployed to itch.io.

### Spanish browser-language support — 2026-10-30

Added complete Spanish UI and content catalogs, including skills/capstones, towers, units, terrain, waves, factions, islands and accessibility labels. Bundled Spanish alongside English and German; Spanish browser locales resolve to es, with ?lang=es for manual selection and English fallback. Translation files use the same stable keys and interpolation placeholders, with their key shape checked by the existing release build. No changes to server rules or saved IDs.

Extended the unrun localization regressions for es/es-ES/es-MX/es-AR/es-419, plural counts, skill prerequisite interpolation and Spanish catalog coverage. Formatted authored files; no tests, typechecks, builds or browser checks run, following the manual-playtest preference. Preview locally at localhost:5175/?lang=es. This change has not been published to itch.io.

### Periodic neutral waves — 2026-10-31

Neutral waves start after 20 seconds in preparation, using shared simulation and scheduled server ticks. The button shows the countdown and can start early. Drafting pauses the timer. Existing saves default to a fresh countdown. Unit sending and turtle health are unchanged. Formatted; automated checks and publishing have not run. Manual playtest and optional `bun run test:server` remain pending.

### 2026-10-31 — lobby and shared rounds

New sessions use a host-started lobby with 2–4 claimed islands. The first captain is host; nobody can build or send before start. Starting locks the roster, while existing identities may reconnect and later arrivals spectate. Unclaimed islands are hidden. All participants draft for ten seconds, with deterministic valid auto-placement for missed choices, then prepare for twenty seconds. Early wave starts are disabled. Rounds wait for surviving islands and incoming flights to clear. Eliminated players cannot restart within a match; one or zero survivors ends it. Expedition purchase, cost and travel mechanics remain unchanged during active play. Slot reporting closes vacant seats after start.

Existing worlds without the new round field retain independent campaigns and original manual starts, preserving saves. Create a new session to use shared rounds. Added regression cases for lobby authority, late joins/reconnect, four-player timing, auto-placement, snapshot continuation and the combat barrier. Authored files formatted. Approved verification: all 53 domain/localization/magic/world tests pass; client, world module and coordinator TypeScript checks pass. Browser/server integration checks and publishing have not run. Coordinator capacity validation now accepts 2–4 seats, so publish both server modules before using closed-roster slot reporting. No bots.

### 2026-10-31 — release cleanup

User authorized clearing test worlds before deployment. Deleted the three worlds registered in hosted coordinator `tiled-tower-defense` and the four registered in local `tile-tower-defense-coordinator`; verified both directories empty. Captain profiles and unrelated databases were preserved. Added a publisher-only `remove_session` reducer that removes a session's membership, occupancy, lease and reporter records without resetting the coordinator; it refuses pending provisioning. Database deletion remains an explicit operator CLI action. Regenerated coordinator client/IDC bindings and published the coordinator locally and on Maincloud. The frontend and new-world module release still comes from pushing this project's changes to main.

### 2026-10-31 — player-directed road expansion

New matches retain the original 25-cell starting island and original 13-cell road. Each timed draft now chooses a discovery and a direction at the enemy entrance. Confirming reveals three connected road cells and adjacent meadow, with the chosen discovery on a new roadside cell. Missed choices use the same deterministic server fallback. The entrance moves outward; the keep stays fixed. Growth cannot overwrite towers, discoveries or existing roads, and is bounded by expansion config. Existing matches without saved paths retain their original behavior.

Movement, leak checks, tower acquisition, melee/ranged combat, splash, chain lightning, projectile tracking, audio and actor rendering all use each island's saved route. Extending shifts existing fighter progress to preserve their world positions during incoming expeditions. Presentation previews directional road/land options, frames the growing island and docks airships at the current entrance. Islands are spaced farther apart for growth. Discovery unlock depth counts expansions rather than newly revealed meadow cells.

Added regression coverage for original starting size, valid growth, blocked/repeated orders, saved-route continuity and bounds, expedition continuity, tower/projectile behavior on new roads, leaks and shared automatic drafts. Verification: formatting, lint, all three TypeScript checks, 60 domain/world/path/magic/localization tests and production build pass. Browser playtest and live-server integration are not yet run. No production publish performed. Create a new session to use growing paths; existing saves retain their roads.

Island-label polish: reduced battlefield island/captain labels to 12px, compact padding and bounded text wrapping; labels now anchor directly below each keep rather than above the island. Presentation-only; no server publish needed.

### 2026-11-02 — server-controlled COM opponents

Implemented optional COM seats in shared-match lobbies. The host adds/removes COMs before starting; all captains keep the existing free-for-all rules (confirmed by user). Supports one human with up to three COMs or two humans with up to two COMs. COMs count as occupied seats, cannot displace humans, and cannot be changed after start.

The existing authenticated scheduled tick advances persisted COM decision/raid timers. A bounded deterministic policy drafts offered land, scores affordable tower placements by road coverage, upgrades through normal prerequisites and sends paid expeditions to surviving humans or COMs. Every action uses the existing world command path. No client simulation, external AI service, schema change or generated binding change is required. English/German/Spanish lobby controls added.

Handoff: implementation and regression cases added; gameplay balance, automated tests/typechecks and browser verification remain pending approval. Added server integration coverage for lobby permissions, replicated autonomous actions and reconnect; run `bun run test:server` only against a fresh disposable world database. Existing worlds need the updated world module; no local or production publish performed. See `docs/CONTENT.md` for the manual flow and policy configuration.

COM verification follow-up: user authorized automated checks and local playtesting. Fixed one missing-braces lint error. Formatting, ESLint, all three TypeScript checks, all 64 unit tests and the production frontend build pass (existing large-bundle warning). All three live-server integration tests pass against disposable database `tile-com-verification` on isolated port 3197, including COM host authorization, autonomous drafting/building/sending, replication and reconnect. The persistent local server on 3106, local provisioner and Vite on 5175 are running for manual playtesting. Create a new session to receive the updated module; the three existing local worlds were preserved without republishing or resets. No production deployment or browser gameplay verification performed.

### 2026-11-02 — quieter gameplay UI

Presentation pass: recruit cards use labeled emoji stats (health, movement speed, keep damage) with a touch-accessible symbol key; the action is now “Send troops” in English, German and Spanish. Tower stats share compact damage/range/cooldown symbols, with a field-guide legend. Wave briefing starts collapsed and expands on click/tap; camera help lives in settings. Mage mechanics expand on demand, empty army counts disappear, income uses existing resource art, and repeated instructions/discovery badges are shorter. Removed internal catalog IDs from player-facing cards. Preserved gameplay values and existing COM work.

Handoff: authored files formatted. No lint, typechecks, tests, build or browser verification run for this UI pass, following the manual-playtest preference. Manually review sending, wave expansion, tower explanations and narrow layouts in ?lang=en/de/es. No server changes or publishing required.

Troop-card refinement: replaced always-visible stat numbers with short, softly colored trait badges (Fast, Slow, Tough, High keep damage). Color always accompanies a word and symbol. Neutral values receive no badge; exact health/speed/keep damage remain in the expandable Compare stats list, including on touch devices. Display-only thresholds live in shared/config/unit-presentation.ts and read actual unit config values. All three locales updated. Formatted only; automated and browser verification remain unrun.

Visual restraint follow-up: removed emoji and filled badge backgrounds from troop traits. Cards show at most two quiet text distinctions, separated by a dot, with muted text colors; existing unit portraits and resource art remain the visual focus. Speed is paired with high keep damage when exceptional, otherwise toughness; exact values remain in Compare stats. Formatted; no automated or browser checks run.

Wave copy follow-up: removed the briefing description paragraph and its rendering/styles. Expanded wave previews now show enemy portraits, counts and stats without flavor prose or generic tactical advice. Victory/defeat headings remain. Locale content is preserved for compatibility. Formatted only; no automated or browser verification run.

### Named captains and lobby picker — 2026-11-02

Add COM moved beside Start match. The portrait picker offers unique Rook Emberwake (raider), Mara Stoneguard (guardian), and Ivo Goldleaf (merchant); removal is inside the picker. Persisted world/captain seeds vary legal placements, upgrades, troops, targets and timing while preserving replay/reconnect behavior. Profiles differ in draft scoring, tower preferences and raid budgets; incoming flights influence defensive priorities. Old COM saves migrate without resetting economies. Rook art is PixelLab job 2f38ef64-d678-496f-9fa7-025ae0f99b35, candidate 1; PixelLab allowance was exhausted afterward. User authorized OpenAI image generation for Mara and Ivo. Assets are public/art/captains/{rook,mara,ivo}.png. Prompts: transparent centered 16-bit head-and-shoulders portraits; Rook a crimson sky pirate, Mara a silver-braided armored fortress captain in green, Ivo a white-bearded merchant admiral with brass spectacles and gold coat.

Lint, all TypeScript checks, 67 unit tests, three isolated server tests and production build passed (existing bundle warning). Full browser picker verification remains pending. User authorized cleanup: deleted the four directory-listed local worlds and session records, preserving captain profiles and production. New local sessions use the current module through the running provisioner. Added localized All-rounder label to Swordsman; removed idle flight-summary copy.

### Reference offense/defense types — 2026-11-02

Imported all 40 unit type pairs from the reference units.toml and the exact Blunt/Pierce/Divine/Magic versus Armor/Agility/Mystical matrix from components.rs. Shared authoritative melee, projectile/splash, burn, ignition and chain damage use the matrix. New projectiles persist attack type; legacy untyped shots/statuses and six legacy unit definitions retain flat damage. Towers have offense only because this simulation does not damage towers. Cards, wave preview and field guide expose localized types and matchup tooltips. Keep damage is unchanged. Lint, all three TypeScript checks and 69 unit tests passed; added mixed-defense splash and legacy projectile coverage. New local sessions pick up the module through the provisioner; existing sessions require republishing. Balance playtesting remains necessary.

Type-label correction: Recruit cards and recruitable entries in the field guide now show defense only; wave enemies retain attack and defense labels. Copied the reference project's Blunt, Sword, Divine, WandT2, Defense, Agility and Mystical PNGs into local icons and replaced emoji type badges. Compact stat displays also use source PNGs instead of emoji. Combat behavior is unchanged.

Wave preview correction: show health, keep damage and defense only. Keep damage now uses the keep art rather than the source Unit_Damage sword icon. Fast/Slow/Tough/Siege badges each reuse a local asset. Assigned the legacy opening Cave Spider Agility and the two legacy heavy enemies Armor so initial waves expose meaningful defense counters too; this intentionally applies the matrix to those enemies rather than leaving their damage neutral.

### 2026-11-02 — match result presentation and cleanup

- Added authoritative outcome helper and termination when no living humans remain. Result dialog offers session return or spectating, captain art, reduced-motion-aware animation and victory/defeat cues.
- Finished sessions retire through the existing authenticated IDC transport, leave the lobby/quotas immediately, and have a two-minute result grace period. Trusted worker and hosted endpoint delete only registered generated finished worlds; repeat reports do not extend retention.
- Regenerated coordinator client/module bindings. Local coordinator and cleanup worker updated; production deployment remains pending. Hosted physical deletion is client-triggered, not scheduled.
- Deleted old local sessions 9–12 and their world databases at the user's request. Preserved the newly created session 13.
- Validation: lint, all three TypeScript targets, 71 domain/localization tests and production build passed (existing bundle-size warning). Three isolated server integration tests and the IDC integration test passed, including authenticated retirement, grace-period rejection and late-report protection.

- Removed bottom incoming/outgoing shipment summaries and stacked Send Units traits one per line.

- Restored always-visible HP and keep-damage values on recruit/send cards (`45 HP`, `1 DMG`) above the separately stacked traits, using existing stat assets.

- Recruit cards omit the redundant high-keep-damage badge, group defense with Fast/Slow, and vertically center stat/trait icons with text.

- Fast and Slow use the existing winged-boot art tinted green/red with matching labels, inspired by the requested status-icon direction.

- Recruit roster uses four columns/two rows, widening the desktop recruit dock and retaining horizontal scrolling on narrow screens.

- Build card type/cost icons now use compact 14px sizing and vertically centered type labels, consistent with recruit cards.

### 2026-11-03 — authoritative strategy statistics and saved reports

Implemented live statistics, individual tower damage/kills/shots, tower-type contribution with damage share, control and damage per invested gold, income/spend breakdowns, and raid arrival/conversion/keep damage. Shared simulation records effective post-resistance damage without overkill and persists projectile/status attribution across reconnects and tower sales. Old snapshots receive explicitly partial reports; new runs begin at zero.

Added expanded match results and private coordinator history for the latest 50 completed matches. Reports survive world/session cleanup; authenticated IDC delivery must be acknowledged before terminal retirement. Retries are idempotent and delayed after failures. Generated bindings refreshed. English, German and Spanish UI included; existing art and full-screen battlefield layout preserved.

Local handoff: persistent SpacetimeDB on 3106, Vite at http://127.0.0.1:5175 and the local provisioner started at the user's request. Local coordinator migrated additively; existing worlds preserved. Create a new session to play the statistics-enabled module. Production remains untouched. Definitions and rollout notes are in docs/CONTENT.md.

Verification complete: 77 unit tests, all three TypeScript targets, ESLint and frontend production build passed (existing bundle-size warning). Three isolated server integration tests passed, including persisted statistics after reconnect. Coordinator integration passed archive authorization, deduplication, identity-scoped private views and retention after session removal. An actual unprotected captain lost a scheduled match; the world delivered its report successfully before retirement. Tests used disposable databases on isolated port 3198. Browser gameplay remains for the user's manual playtest.

Statistics icon follow-up: replaced the HUD text glyph with a crisp chart icon and added existing pixel-art resource/combat icons to metric labels, section headings and table headers across live statistics, results and history. Kept translated text and accessible button naming. Icon mappings live in presentation config. Presentation only; formatted authored files, no automated checks or browser verification run for this follow-up. No database update required.

Statistics simplification: removed Control, Sale returns, troops landed, keep-reaching troop count and conversion percentage from the shared live/result/history report renderer. Offense now shows troops sent, enemy keep damage and meat spent. Removed the conversion/income explanation and shortened damage help to match the visible metrics in all three languages. Existing saved counters remain compatible. Formatted only; no automated checks or browser verification run for this presentation follow-up.

Statistics heading refinement: removed icons from Tower contribution, Economy & investment and Offensive pressure headings across live reports, results and history; individual statistic icons remain. Formatted only; no automated checks or browser verification run.

### 2026-11-16 — hosted world cleanup

At the user's request, deleted Maincloud world databases `tile-td-c20096a1909c-5` (Chris&Max) and `tile-td-c20096a1909c-7` (Test). Removed registry sessions 4, 5 and 7; the user had already deleted session 4's database through the website. Confirmed the hosted coordinator's session table is empty. Preserved the coordinator `tiled-tower-defense`. No module deployment or gameplay changes. Handoff: website database deletion does not remove coordinator registry entries; use `remove_session` for those stale entries. No automated tests or browser verification run.

### 2026-11-16 — Tiny Swords visual direction, statistics first pass

Direction: a captain's field board using existing Tiny Swords portraits, parchment (#f3e8c9), timber edges (#9a855c), moss (#607b4d), gold (#d3aa57), dark ink (#374638), and readable Fira type. Reserve faction colors for ownership. Use illustrated comparisons and progressive disclosure instead of equally weighted metric grids. Start with statistics before extending the direction to HUD/action trays.

Implemented four primary battle totals, illustrated tower contribution bars, expandable per-tower details, and collapsed economy, offense and keep-loss sections. Existing translations and configured tower portraits are reused across live/results/history reports. Live refresh preserves disclosure state, keyboard focus and scroll. No gameplay/server changes. Formatted authored files; automated checks and browser verification not run per user preference. Handoff: manually review readability, mobile layout and disclosures during a live match; HUD/action-tray overhaul remains future work after visual feedback.

Statistics visual correction from manual feedback: replaced the brown/gold field-board treatment with the existing pale parchment and muted green HUD palette, softer borders and matching corner radius. Removed the arbitrary gold highlight on the top tower. All tower and section disclosures now have explicit right-aligned down/up chevrons and hover feedback; section rows have a 48px minimum target. This supersedes the earlier timber/gold palette proposal. Formatted CSS; no automated checks or browser verification run.

Statistics separator correction: tower rows now draw separators only between adjacent towers. The following section owns the boundary line, removing the duplicate lines between the last tower and economy. Formatted CSS; no automated checks or browser verification run.

Island navigation polish: replaced HP text with the existing health icon and number, consistently for own and opponent islands. Kept localized phase text and the health stat tooltip/accessibility label. Formatted authored files; no automated checks or browser verification run.

Island navigation feedback: removed preparing/fighting/defeated phase copy from all occupied island buttons. Health now uses an 18px icon and bold 18px number with stronger contrast; unclaimed seats retain their label. Formatted only; no automated checks or browser verification run.

Wave-preview polish: enlarged enemy portraits from 42px to 56px on desktop and 28px to 40px in the compact layout, preventing flex shrink. Removed the redundant desktop size override. Formatted CSS; no automated checks or browser verification run.

### 2026-11-16 — living island sky

Replaced the oversized near-flat backdrop and fixed oval island shadows with a viewport-filling blue-to-pale sky and 18 reusable cloud images in three depth layers. Shared cloud directories contained no usable art; cloud textures are small, procedurally drawn stepped silhouettes with lit tops and shaded undersides. Slow delta-based drift and restrained camera parallax remain beneath all islands/units; reduced-motion disables drift and parallax. Camera zoom compensation preserves atmospheric scale and sky coverage while navigating. Palette/density live in presentation config. No gameplay, database or production changes. Formatted authored files; no automated checks or browser verification run. Handoff: manually assess cloud density, camera pan/zoom and mobile framing in the running local game.

Death-art inventory completed: 39/40 current unit families have source death sheets; Lizard is missing in both shared and original Bevy assets. All eight soldiers have all four player-color death variants. Recorded source filenames, PNG dimensions and legacy mappings in docs/DEATH-ANIMATIONS.md. Found legacy ranger.png matches an Archer Arrow image. Inventory only; animations remain unimplemented, no automated tests or browser verification run.

### 2026-11-16 — death animation implementation

Imported and visually inspected 72 death strips for every base unit and all soldier faction colors. Lizard uses its attack strip per user instruction. Added configured one-shot death playback, immediate health/status removal, brief corpse hold/fade, bounded body count and reset cleanup. Shared combat now records the last 128 killed fighter IDs/positions so animations reflect actual kills rather than arrivals, retirement or disappearance. Records persist across wave completion; new snapshots load without replaying historical deaths. Optional JSON field requires no generated bindings or schema migration.

Authored regression cases for kill recording, exclusion of keep arrivals/retirement, bounded history, save round-trip and restart; not run. Formatted authored files. Local module publish/build, automated checks, `bun run test:server` and manual visual playtest remain pending approval. No production deployment. Next: approve focused checks and local world module update, then playtest timing/alignment across units. Full inventory and implementation notes: docs/DEATH-ANIMATIONS.md.

Field-guide wave preview: replaced plain composition strings with expandable wave rows using numbered titles, enemy portraits and count badges. Expanded rows show wave descriptions, icon-led health/spacing modifiers and illustrated groups with scaled health, keep damage and defense. Shared the statistics down/up chevron styling via disclosure-summary. Added English/German/Spanish modifier labels and compact-screen wrapping. Formatted only; automated and browser checks not run. Death-animation checks and local world deployment from the prior task remain pending approval.

Mage Tower field-guide polish: collapsed the three skill branches behind icon-led disclosures with shared down/up chevrons. Hybrid rules are available under Details; overview and base stats stay visible. Tower cards no longer stretch to the tallest neighbor. Formatted only; automated checks and browser verification not run.

Mage Tower follow-up: restored the always-visible how-it-works/hybrid explanation; only skill branches remain collapsible. Formatted only; no automated checks or browser verification run.

Death animation local rollout: user authorized the module update. Successfully built and published the world module to local NEU (`tile-td-c200a493d5b5-18`, port 3106), preserving saved state. No breaking schema changes reported. Production untouched. Automated tests/type checks were not run; manual death-animation playtest is now ready. `bun run test:server` remains available with approval.

Release status: push c6f886d triggered production workflow 43955941336, which failed at lint before deployment due to eight missing-brace errors in recent presentation changes. Corrected all reported locations manually and formatted files. No local lint/test rerun or push performed. Pipeline deploys coordinator, Vercel/new-world module and itch.io frontend; existing production worlds require a separate module update.

Release follow-up: push cc1fa2f reached the itch build after lint/tests, then failed TypeScript checking at statistics NodeList iteration (run 43956442747). Replaced spread/for-of on NodeLists with Array.from to match the configured DOM library. Formatted; local checks not run, fix not pushed. Deployment remains blocked pending verification and another push.

### 2026-11-16 — pre-push release gate and itch account rename

Installed a native repository-local pre-push hook, scoped to this project and its CI workflows. It exports each relevant pushed commit into an isolated temporary snapshot, installs frozen dependencies and runs format, lint, three TypeScript targets, unit tests and the itch artifact build/limits. It excludes deletions/unrelated changes, checks new refs conservatively, and never publishes. Added hooks:install and check:push commands; installer refuses to overwrite other active hooks. User authorized automatic push checks and a local verification run. Added disposable Git-repository regressions for new refs, dirty working-tree masking and skip behavior.

The initial working-tree gate passed formatting, lint, all TypeScript targets, 80 tests and the itch build (361 files, 19.3 MiB; existing chunk-size warning). Follow-up hook regression verification recorded below. Git hook configuration is local to this clone; hook files must be committed and other clones run hooks:install.

Latest remote push 3acc5f6 passed CI but release 43956758306 failed at the final Butler upload with invalid target (bad user). User confirmed the account rename and game URL https://ucfreakyy.itch.io/tiled-tower-defense. Changed the workflow target to ucfreakyy/tiled-tower-defense:html5 and updated credential docs. No push or production retry performed by this session.

Final hook verification: full check:push passed formatting, lint, all three TypeScript targets, 83 tests (including three Git-hook regressions), and itch build/limits (361 files, 19.3 MiB). Only the existing bundle-size warning remains. Confirmed prior coordinator and Vercel deployment steps succeeded; itch upload alone failed on the old username. Target fix and hook changes remain for the user's commit/push; include unstaged updates and the new hook test file.

### 2026-11-17 — four missing enemy portraits

Generated dedicated dragon, dwarf, knight and mage avatars using the existing gryphon's mustard-yellow notched ticket and each unit's animation strip as references. Added transparent 256×256 PNGs under public/art/avatars and switched the four avatar references away from sprite-sheet fallbacks. Original unit movement art and the other portraits are preserved. Prompts and provenance: docs/AVATAR-ART.md.

Handoff: inspected all four final image files and formatted authored text/config. No automated checks, browser verification or publishing run. Reload the field guide and relevant wave previews to playtest the portraits; no server module change is needed for these client display references.

### 2026-11-17 — meaningful tile-placement previews

Replaced the draft placement tooltip's unconditional gold/meat sentence with compact rows using the existing resource and stat artwork. Zero gains are omitted; healing appears only when it restores health. Buildable meadow displays its build purpose, and shrine/windmill placements that improve no towers show a short neutral hint. Road growth and confirmation remain secondary text. Tooltip content is cached and reused while hovering, with wrapped text for localized labels. English/German/Spanish updated; authoritative placement calculations are unchanged.

Handoff: formatted authored files; no automated tests, lint, typechecks, builds or browser verification run. Manual playtest: preview grove/pasture (one resource), orchard (both), meadow (no resource zeros), spring at full/damaged health, and support tiles near/far from towers. No server publish required.

### 2026-11-17 — biome campaigns planned

Created docs/BIOMES-PLAN.md for a host-selected pre-match biome alongside COM controls: original campaign plus Volcano, Deep Ocean and Highlands, each with 20 waves and coordinated terrain/background themes. Plan covers authoritative lobby selection, shared campaign resolution, saved-state compatibility, preview/theme cache updates, 60 new waves, report metadata and opt-in verification. Proposed first slice preserves current campaign cycling and gameplay mechanics. Planning only; no runtime code changed or checks run. Implementation awaits user direction.

### 2026-11-17 — Sky Islands and Volcano biome slice

User approved renaming the original environment Sky Islands, retaining shared 20-wave looping, and implementing Volcano first. Added a host-only replicated lobby selector beside COM controls, two local illustrated thumbnails, stable saved biome/campaign IDs, original-save fallback and twenty explicitly authored Volcano waves. New lobby joins/COMs inherit the choice; starting locks selection. Shared campaign lookup drives spawning, completion/cycling, COM progression, wave previews and the field guide. Unknown IDs are rejected. Archived reports carry optional campaign metadata with coordinator validation and a history label.

Volcano presentation includes basalt ground/cliffs, warm roads, themed expansion/draft/guide colors, smoke, a distant crater and a bounded ember pool. Theme-specific texture caches and atmosphere cleanup handle lobby/world switching. Sky keeps the original waves and colors. Existing resource/landmark/tower art and gameplay effects are preserved. English/German/Spanish labels added; Deep Ocean/Highlands remain planned.

Handoff: domain/world regression cases added for selection permissions, invalid/stale orders, COM/join/reconnect inheritance, lock-on-start, campaign spawn/preview parity, old saves, restart and wave-20 looping. Formatting only so far; ad hoc lint/typechecks/unit tests requested from the user and not yet run. Browser checks, live-server integration, local publication and production deployment have not run. Offer bun run test:server with approval. Balance of the twenty new waves remains provisional. See docs/CONTENT.md and docs/BIOMES-PLAN.md.

Volcano verification follow-up: user approved lint, TypeScript checks and unit tests. Fixed the catalog validator's stale global-wave reference and corrected the new spawn-interval assertion to include the first simulation tick. ESLint, all three TypeScript targets and all 86 tests now pass. Authored files formatted (SVG thumbnails with the HTML parser). Production build, browser verification, live-server integration and publication remain unrun; local server module update is required before the lobby's biome command works. Full twenty-wave balance playtesting remains pending.

Volcano local playtest startup: user authorized starting local services. Started the disk-backed SpacetimeDB server on 3106, successfully published the coordinator with --delete-data=never, started the local provisioner and Vite on 5175. The local session directory is empty; create a new world to have the worker publish the current Volcano-capable game module automatically. Confirmed both ports are listening. No browser gameplay verification or live-server tests run; production untouched.

### 2026-11-17 — Volcano lava jumps

Replaced Volcano's cloud pool and drifting ember rectangles with six staggered decorative fireball arcs using the existing measured 32×32 fire-bolt art. Each jump rises and falls with a short fading trail and a quiet pause between launches; everything renders behind the battlefield. Sky Islands retains its clouds. Timing, count, art and size live in shared/config/presentation.ts. Reduced-motion mode hides the jumping effects, background tabs pause time, and biome switching destroys the complete effect pool. Formatted only; no new automated checks or browser verification run. Frontend-only: reload the running local game to playtest; no server publish required.

### 2026-11-17 — Volcano scenery depth and camera response

Replaced the flat crater silhouette with three native pixel-scale backdrop textures: distant ridges, a faceted cone with a glowing open crater and branching lava channel, and dark foreground rock shelves. Art generation is isolated in src/volcano-art.ts; palette and layer layout/parallax parameters live in shared/config/presentation.ts. Layers move at different camera-relative rates and subtly change scale on zoom; fireball origins share the foreground camera movement. This is 2D parallax, not actual 3D rotation. Reduced-motion mode suppresses decorative parallax/zoom and fireball jumps. Sky's cloud behavior remains intact.

Handoff: authored files formatted. No new lint, typechecks, tests or browser verification run for these visual follow-ups; the earlier 86-test result predates them. Frontend-only changes are available through the running local Vite server after reload. No server update or publishing required. Manually review pan, wheel/pinch zoom, world overview and switching between Sky/Volcano.

### 2026-11-17 — Deep Ocean and Highlands complete the biome set

Added `ocean-v1` and `highlands-v1`, each with twenty explicit waves and English/German/Spanish wave names. All four biomes are selectable in the host lobby, with themed terrain, draft swatches and local landscape thumbnails. Existing Sky behavior, lobby authority, COM inheritance, reconnects and repeating shared-world campaigns remain intact.

Deep Ocean uses blue-green reef platforms, pale paths, three coral/kelp depth planes, light shafts and sixteen subtle rising bubbles. Highlands uses moss/ochre platforms, slate cliffs, three faceted mountain planes with snowy caps and pine foothills, plus sparse drifting mist. Both react to camera pan/zoom and respect reduced motion; decorative drift pauses in hidden tabs. Existing unit abilities and movement are unchanged. The four-option picker is two-by-two on desktop and compact rows on narrow screens.

Validation: approved lint, client/world/coordinator TypeScript checks and all 92 unit tests passed. Extended spawn/preview parity, campaign persistence, host/guest permissions, COM/join inheritance and wave-twenty loop cases to all three new campaigns. No browser verification or live-server integration suite run. Local coordinator published with no reset; Vite and provisioner remain running. Create a new world at http://127.0.0.1:5175/ to obtain the current game module. Existing worlds were not republished or reset. No production publish.

Handoff: manually review both new environments while panning/zooming, narrow-screen biome selection, road/placement readability and complete campaigns with COMs. Balance is provisional. Optional `bun run test:server` still requires approval. All four biome slices are implemented; full campaign balancing and visual playtest feedback remain open.

### 2026-11-17 — biome selection indicator

Replaced the small selected-label text with a high-contrast SVG checkmark badge in the selected card’s top-right corner. Retained `aria-pressed` for accessible selection state and the existing selected border. Narrow cards reserve room for the badge. Formatted source; no new automated or browser checks for this presentation-only follow-up.

### 2026-11-18 — consistent biome previews

Removed the castle shapes from the Sky Islands and Volcano picker thumbnails. All four previews now focus on their landscape, island terrain and path. SVG source formatted; no automated checks or browser verification run for this artwork-only change.

### 2026-11-18 — configurable 4/8/16-player lobbies, local playtest ready

Implemented host-only lobby capacity selection via existing world action transport. Defaults and old snapshots remain four seats; authoritative saved seat count controls joins, COMs and capacity reporting. Capacity locks at start, rejects occupied-slot removal and preserves campaign/ownership. Extended the fixed island layout to sixteen with unchanged original origins, repeated faction art and numbered roster/target labels. Larger lobbies allow repeated COM personalities and per-slot removal. Added roster scrolling and expanded overview/pinch/wheel zoom range. Coordinator accepts sixteen-player occupancy/results with a correspondingly larger bounded result payload.

Verification: lint and all three TypeScript targets passed; 95 unit tests passed including 8/16 human-slot ownership, reconnect, overflow, campaign inheritance, resizing and fifteen-COM fill/removal. All three live-server tests passed against disposable local database `tile-td-capacity-test-20261118`; the multiplayer case used two human connections and fourteen COMs, verified host-only resizing, full capacity, start, simulation and reconnect. Sandbox WebSocket access required an escalated rerun. No browser verification or sixteen-human load benchmark run.

Local SpacetimeDB restarted at 127.0.0.1:3106, coordinator updated without reset, Vite serving http://127.0.0.1:5175/ and local provisioner running. Create a new world, select 8 or 16 Players, add COMs and start. Existing user worlds retained their saved data and published modules. No production deployment. Handoff: manually review large-world navigation and combat pacing; replication/rendering optimization remains deliberately deferred. Directory capacity-only updates use the existing thirty-second refresh cadence.

### 2026-11-18 — visual player-capacity picker

Replaced the 4/8/16 dropdown with a biome-style dialog: compact archipelago diagrams, large capacity numbers and the same top-right checkmark badge. Guests can inspect the authoritative selection; only the host can change it. Occupied higher slots disable downsizing with a short explanation. No gameplay/transport changes. Source formatted; automated and browser checks not rerun for this presentation follow-up.

### 2026-11-18 — clarify lobby capacity copy

Player-capacity cards now say “Up to” above their numbers; the lobby button reads “Up to N players,” localized in English, German and Spanish. This clarifies that the setting is a maximum rather than a required player count. Formatted source; no checks run for this copy-only change.

### 2026-11-18 — airship departure lounge and illustrated logo

Replaced the initial name/session form with an airship departure lounge: existing blue airship and captain art, a scenic dock, a compact yellow boarding pass and a departure board. Added generated transparent wordmark at `public/art/branding/tiled-tower-defense-logo.png`; removed the old title icon. Logo and airship occupy their own desktop column so the pass never covers the ship. Mobile rearranges into a compact header and stacked controls, including a full-width Create world button at 320px.

Simplified the flow to Create world or a session's Join/Resume/Watch action. World naming appears only after Create world. Name saves through existing create/join actions; removed the standalone Save action, visible Captain name label and save hint, retaining an accessible name. Run history now opens a native modal with an explicit close control and Escape handling. Rows show occupied captains/capacity. Existing reconnect, provisioning retry, history rendering and authorization remain. All new copy is localized EN/DE/ES; reduced-motion disables the airship bob.

Verification: lint, all three TypeScript targets and 95 unit tests passed. Approved browser review covered 1280x720, 390x844 and 320x640 layouts, modal open/Escape focus return, missing-name validation, local world creation/provisioning, joining and saved-name restoration. Found and corrected narrow-screen Create button overflow. Local QA created `Harbor UX review`, captain `Harbor Reviewer`, without touching existing matches. No production deployment or auth/schema changes.

Next phase proposed by user: authenticated profiles, followed by possible between-run progression and achievements. Before implementation, define account linking for existing anonymous identities/history and authoritative award rules. No sign-in controls, progression systems or placeholder achievement UI were added in this overhaul.

### 2026-11-18 — account action placeholder

Added a disabled Sign in / Coming soon button above Run history, aligned in one equal-width vertical action group on the boarding pass. Mobile places the group below and aligned with the name input. Localized EN/DE/ES. This is only the requested visual placeholder for future Spacetime Auth; no authentication behavior is wired. Source formatted.

### 2026-11-18 — straighter arrow presentation

Arrow sprites now use their projected travel heading without the tower launch-height offset that caused steep late-flight pitch. Preserve heading within one projected pixel of the target. Flight positions, combat timing and other projectile art are unchanged. Formatted source; no automated/browser checks run for this visual follow-up. Reviewed current official SpacetimeAuth setup documentation for the next account phase; no auth implementation yet.

### 2026-11-18 — SpacetimeAuth client supplied; account integration in progress

User supplied public client ID and selected Google/Discord. Added stable-origin OIDC popup/callback pages to the same Vite build, oidc-client-ts dependency, checked postMessage handoff, account-vs-guest token separation, expiry/signout handling, and coordinator-verified public name/avatar profile table with regenerated client bindings. Auth preserves guest credentials but does not merge histories. Dashboard provider configuration and check approval are pending; no lint/type/unit/browser checks run for this auth slice. See docs/AUTH.md for exact settings, remaining verification and known limitations. Production remains unchanged.

### 2026-11-18 — provider setup reported complete

User confirmed Google and Discord setup. Local coordinator account-profile table was published additively without a reset. Auth code is wired locally, but automated and browser verification still await explicit approval for this slice; provider callback behavior and real profile pictures are not yet verified.

### 2026-11-18 — sign-in prompt compatibility fix

User callback reported `invalid_request: unsupported prompt value requested`. Removed the explicit `select_account` prompt so SpacetimeAuth uses its default flow; corrected the generic failure message to avoid blaming callback configuration. Prior approved auth checks passed lint, all three TypeScript targets and 96 unit tests. Actual provider login/avatar handoff still requires verification after this fix. No production deployment.

### 2026-11-18 — auth release authorized

User confirmed Discord and Google sign-in work locally after provider configuration corrections and authorized shipping. Release includes account sign-in/profile handling and straighter arrow presentation. Use the installed isolated pre-push gate and main-branch release workflow (save-preserving coordinator publish, Vercel, itch.io). Production/embedded sign-in and profile pictures still need post-deployment playtesting; guest history remains separate and token renewal is not implemented.

### 2026-11-18 — itch.io sign-in bridge

Production auth release 739c196 passed both CI and deployment workflows, but user reported callback window.opener loss when signing in from itch.io. Added a stable top-level bridge that keeps the game opener while a separately opened provider window returns its validated result over a nonce-specific BroadcastChannel. Results are checked, retried until acknowledged and time-limited. One Continue to sign in click is required. No tokens in handoff URLs or persistent bridge storage. Lint, all three TypeScript targets and 99 unit tests passed; Chromium verified synthetic credential delivery into a sandboxed cross-origin iframe from a callback with no opener. Real hosted Google/Discord login from itch.io and Safari/iOS remain manual verification.

### 2026-11-18 — live itch.io opener isolation identified

Reproduced the immediate bridge error in Chrome: itch.io's SharedArrayBuffer hosting headers set COOP same-origin and sever the initial Vercel popup opener. Removing COOP/COEP only in the test browser restored the unchanged deployed bridge and navigation to SpacetimeAuth. Three auth unit tests passed; complete provider login was not exercised. Disable SharedArrayBuffer support in itch.io Embed options → Frame options, then verify the resulting CDN origin and account return; changing CDN origin may affect existing browser-stored guest identities. No live settings or production code changed. See docs/AUTH.md for evidence and follow-up.

### 2026-11-18 — captain profile avatars

User confirmed itch.io authentication is fixed. In-game captain navigation now uses verified Google/Discord profile pictures replicated in world seats, with existing faction/COM art for missing or failed images. Pictures refresh on re-entry without resetting gameplay. All three TypeScript targets and 34 targeted auth/world tests passed. No deployment or browser avatar check performed; existing worlds require a save-preserving module update before rejoining populates photos.

### 2026-11-18 — renew captain sessions during play

Added offline-access handoff and background refresh, with rotation, single-flight requests, bounded retries, wake-up checks and protection against late sign-out responses. Renewal does not leave the game; revoked or legacy sessions ask for sign-in without switching to a guest. Account connections can reconnect with fresh credentials while retaining the match, and HTTP provisioning/cleanup use current tokens. All three TypeScript targets and 24 targeted auth/localization tests passed; Chrome verified synthetic renewal and live itch.io token-endpoint CORS access. Real provider refresh requires a fresh-login playtest after frontend/auth-page deployment. Existing sessions lack refresh tokens and must sign in once. No server integration run or deployment; see docs/AUTH.md.

### 2026-11-20 — Android shell and build pipeline

Added Capacitor 8.6.2 with the approved name Tile Tower Defense and package ID
`com.maxgeorg.tiletowerdefense`. Native assets bundle the existing production web
client; gameplay and backend remain shared. Added local sync/build commands and a
separate GitHub Actions workflow producing a debug APK and unsigned release AAB on
push/PR/manual runs, without publishing or signing secrets. The pre-push hook now
recognizes this workflow; existing web release blockers remain unchanged. Native
sign-in is hidden in this guest-preview slice because the browser popup handoff is
not a native login flow. Native OIDC, secure credential storage, device/lifecycle
playtesting, final icons, signing and Play setup remain; see docs/ANDROID.md.

User approved builds/checks: formatting, lint, all three TypeScript targets and all
111 unit tests passed, as did the production Vite build, Capacitor sync, frozen-lockfile
install and workflow YAML parsing. Gradle `assembleDebug bundleRelease` succeeded,
including release vital lint, producing the debug APK and unsigned release AAB.
Local verification used Android Studio's Java 21 and an ignored project-local Gradle
home to avoid the machine's unreachable corporate repository override; global
configuration was preserved. Transient public dependency timeouts cleared on retry.
No emulator/device playtest, GitHub workflow run, commit/push or production deployment
has been performed.

### 2026-11-20 — Android account sign-in

Implemented an AppAuth Android plugin with system-browser authorization-code/PKCE
login, encrypted Android Keystore persistence, native refresh-token rotation and
sign-out. Native refresh credentials never enter Web Storage or the JavaScript
bridge. The account controller awaits native restoration before connecting the lobby,
preserves account identity on errors and protects against late sign-out responses.
Capacitor restores pending activity calls after process death; actual device behavior
still needs playtesting. Browser authentication remains on the existing popup bridge.

SpacetimeAuth rejected the private-scheme redirect. User confirmed registering
`https://tiled-tower-defense.vercel.app/auth/android.html` on the existing client.
Added this HTTPS callback as a Vite entry with a fixed app-scheme return, forwarding
only code/error and state, plus no-store/no-referrer/CSP headers. No database changes.
The hosted callback must be deployed before Android sign-in can complete; explicit
production deployment authorization is still pending. See docs/AUTH.md for handoff.

Formatting, lint, all three TypeScript targets and all 120 unit tests passed, including
nine new native-account/callback cases. Android debug APK and unsigned release AAB
builds, including release vital lint, passed. No real Google/Discord native login,
emulator/device verification, production deployment or Play upload performed.

### 2026-11-20 — Android callback deployed; Google photo follow-up

User authorized production Vercel deployment. Deployment
`dpl_BXGqdUUbq6VAwPWuLJxS8HwuyrNi` completed successfully and serves the stable
production domain. Remote build/typechecks passed. Verified Android callback HTTP
200 and no-store/no-referrer/CSP headers; separate asset-fetch verification was
interrupted. Excluded native Android files from Vercel uploads. No database publish,
Play upload or Git push performed.

User initially reported a missing Google profile photo in both Android views, then
confirmed it worked. Coordinator picture data and the Google image response were
valid; emulator inspection showed the expected URL and a prior failed image request
with fallback presentation. Exact network cause remains unconfirmed. No avatar code
changed. See docs/AUTH.md for evidence and remaining device playtests.

### 2026-11-20 — landscape mobile HUD and map controls

Implemented a compact layout for phones, short windows and coarse-pointer tablets
up to 1100px. Secondary controls move into the existing menu, grouped as Map,
Wave preview, Match setup and Guide/statistics. Existing command handlers and
desktop positions are preserved. Actions start collapsed; choosing a tower or
discovery closes the tray and leaves a placement hint. Inspecting another island
opens recruitment. Safe-area-aware, scrollable side panels keep the battlefield
available in landscape; camera framing respects the collapsed tray.

Pinch zoom anchors to the moving finger midpoint using current camera transforms,
continues as one-finger pan after lifting a finger, and suppresses placement after
gestures. Cancellation/outside releases and window blur clear gesture state.
Wheel zoom now anchors to the cursor. Rotation restores the focused island or
overview. New menu labels are localized in English, German and Spanish.

Handoff: authored files formatted. No automated lint, type checks, tests, builds,
browser checks or device verification run (per project instructions). Manually
playtest landscape pan/pinch, pinch-to-one-finger transition, tower placement,
two-tap discovery placement, menu navigation, recruitment, 16-seat scrolling,
safe areas and portrait/landscape rotation. No server changes or deployment.

### 2026-11-20 — Android build with compact mobile controls

User authorized the Android build. Frontend TypeScript compilation, Vite production
build, Capacitor sync and Gradle assembleDebug/bundleRelease (including release
vital lint) completed successfully. Outputs: installable debug APK at
android/app/build/outputs/apk/debug/app-debug.apk and unsigned release bundle at
android/app/build/outputs/bundle/release/app-release.aab. The initial sandbox run
could not access the shared Gradle cache lock; the authorized elevated retry passed.
No device installation/playtest, unit tests, database publish or deployment performed.

### 2026-11-20 — emulator pinch investigation

User reports panning without zoom despite two emulator touch markers over the
battlefield. Code inspection found Phaser's touch-move path skips fingers over
DOM overlays and the scene's previous pan handler could accept an untracked
pointer. These weaknesses are confirmed from source; they do not yet establish
the cause of the user's exact emulator symptom.

Map down/move/up now use browser Pointer Events and pointer capture directly,
with stable per-finger IDs, Phaser scale-coordinate conversion, tracked-pointer
guards and cancellation/blur/resize cleanup. Phaser still renders and handles
keyboard/wheel input. Snapshot-driven island/draft reframing no longer overrides
manual navigation; explicit island/world navigation and rotation still refit.

Handoff: formatted only. User explicitly chose manual playtesting and declined
automated gesture checks/rebuild for this fix. Existing APK predates these changes.
Rebuild when authorized, then verify two-finger zoom, midpoint pan, transition to
one finger, HUD crossing, cancelled gestures, mouse taps and tower/tile placement.
The emulator symptom remains unverified; no claim of a confirmed runtime fix.

### 2026-11-20 — Android pinch-fix rebuild

User authorized rebuilding after the native pointer-capture change. Frontend
TypeScript compilation, production web build, Capacitor sync, debug APK and
unsigned release AAB builds passed, including Android release vital lint. The
artifacts at android/app/build/outputs now include the pinch-control follow-up.
No installation or gesture verification performed; emulator playtesting remains
with the user. No deployment or database changes.

### 2026-11-20 — Google Play internal-test candidate

User has a developer account but no app entry. Confirmed support email
maxi.georg.mg@gmail.com, authorized a new local upload key, release checks and build.
Added environment-based release signing, explicit version requirements and the
android:release command. Generated a private RSA upload keystore and ignored
password environment file with restricted permissions; credentials were not printed.
Native adaptive/legacy launch icons and splash now reuse existing keep art.

Prepared English listing and privacy drafts, source-based data inventory and
docs/PLAY-STORE.md with the Console steps and outstanding public-release blockers.
Publisher name, asset rights, store graphics/screenshots, privacy publication,
end-to-end account deletion and device quality remain unresolved. No policy draft
was published and no account-deletion capability is claimed.

Validation: formatting, lint, all three TypeScript targets, 120 unit tests and
production web build passed. Signed release bundle and Android release vital lint
passed. Jarsigner confirmed the AAB signature; the archive contains the upload
signature and no native shared libraries. Missing release credentials correctly
stop the release command before building. Git ignores the key and password file.
Preserved candidate: .local/play-release/1/tile-tower-defense-0.1.0-1.aab, with
SHA256SUMS and public upload certificate. Back up private signing materials securely.
No Play Console creation/upload, device installation, server publish or deployment.

### 2026-11-20 — Play app created; upload blocked by browser tools

User created Play Console app 4973384007831405021 under developer
6007134330131227268 and explicitly authorized uploading the signed candidate.
Intended destination: internal-testing draft, without rollout. Browser tab listing
confirmed the app dashboard, but tab access, page reading and screenshots failed
with a browser-tool timeoutMs error. Native Chrome fallback reported missing
Computer Use permissions. No bundle upload, signing enrollment, draft save or
release rollout was performed. Candidate remains at
.local/play-release/1/tile-tower-defense-0.1.0-1.aab. Resume upload when browser
control is available; do not infer any Console release state from this attempt.

### 2026-11-20 — compact recruit tray and single-unit taps

Removed the quantity input and its client state. Each enabled recruit-card tap
sends one unit to the selected opponent. Reworked the roster into portrait/name/
per-unit-price buttons; combat values and traits remain in the expandable Compare
stats section. Compact layouts use two columns with vertical scrolling rather than
wide cards requiring sideways scrolling. The opponent selector uses the tray width.

Unit buttons and comparison rows persist across snapshots, preserving focus and
scroll position. Opponent options only rebuild when the available roster changes.
A localized status and in-flight airship count explain waiting/full-capacity states.
Existing pending-command lock and three-airship limit still apply: taps during a
pending command are disabled, not queued, and each purchase launches one airship.
No balance, server, transport or binding changes. This reduces the former maximum
of six units per purchase to one in this UI; saved flights and server batch support
remain compatible.

Handoff: authored files formatted. No automated checks, build, browser/device
verification or deployment run for this slice. Manually check all eight units,
repeated purchases after acknowledgement, full flights and return, insufficient
meat, opponent elimination, narrow landscape scrolling and expanded stat comparison.
Existing Android/Play artifacts predate this change and need an authorized rebuild.

### 2026-11-24 — clarified synchronized recruitment

User clarified that synchronization concerns airship departures: purchased units
wait beside the castle during defense and depart with the next wave. Added saved
per-seat staging, mixed-unit flight manifests, authoritative capacity reservations
and next-wave dispatch. Three ships × ten passengers is the provisional balance.
Units paid for but targeting an eliminated island refund at departure; dead
captains do not dispatch. Sent statistics count departure, meat spending counts
purchase net of refunds. Staging does not fight or block wave completion.

The castle-side staging pad reuses loaded faction unit/airship art, shows three
passenger rows with target seat numbers, and opens recruitment when tapped on the
owned island. Recruitment status and capacity explain next-wave departure in all
three locales. Existing in-flight and independent-world saves remain readable.
COMs can recruit for the next wave while their current airships are still flying.

Added unrun regressions for staging during combat, serialization, mixed manifests,
10/10/10 packing, overflow rejection, target retention/refunds and COM purchasing.
Formatted authored files; no automated checks, build, browser playtest or publish
performed. Existing deployed worlds require an authorized module update; no
reducer schema change or binding regeneration is needed. Manual playtest should
check staging readability, tap-to-recruit, wave-start pickup, mixed landings and
target elimination. `bun run test:server` remains available with user approval.

### 2026-11-24 — combat speed-up voting

Added configurable `speedUpDelaySeconds` (30) and `maxCombatSpeed` (4). Human
captains can opt in or withdraw through the existing wave button after the delay;
its countdown, current multiplier and vote count are localized in English, German
and Spanish, including the compact mobile HUD. Spectators, defeated captains and
COM identities cannot vote. Each surviving human contributes an equal fraction of
the 1×–4× range. COMs follow without adding votes. Disconnection does not silently
change consent or the denominator; reconnect restores the saved vote. A disconnected
non-voter can therefore prevent unanimous 4× until reconnecting or elimination.

The scheduler now calls shared `advanceWorld`, which advances COMs and combat in
fixed-size steps with persisted fractional credit. Airships, landings, towers,
projectiles, statuses and COM timers share the acceleration. The unlock delay and
survival statistic use unaccelerated scheduler time; control-duration statistics
remain simulation seconds. Combat credit is discarded at phase transitions, so
planning time and next-wave dispatch are not skipped. Vote/delay fields are optional
for old saves and reset with each new round; independent worlds stay at 1×.
Flight interpolation uses the replicated speed for its bounded presentation prediction.

Added unrun regressions for delay/authorization, duplicate/stale votes, withdrawal,
elimination, fractional stepping and save continuity, COM/flight equivalence at 4×,
real survival time and planning boundaries. Authored files formatted. No lint,
typechecks, tests, builds or browser checks run, and no module publish or deployment.
The reducer payload/schema is unchanged, so generated bindings were not edited.
Existing worlds need an authorized module update as well as the frontend.
Manual playtest: wait 30 seconds in combat, vote from separate captains, withdraw,
reconnect, and confirm the next draft keeps its full timer. Optional automated
verification, including `bun run test:server`, requires user approval.

### 2026-11-24 — local manual playtest startup

User authorized starting the local playtest stack. Started persistent SpacetimeDB
on 127.0.0.1:3106, Vite on 127.0.0.1:5175 and the local provisioner. Published the
current coordinator and game modules to the four directory-listed local worlds
(21 Neu, 25 NewWold, 24 Harbor UX review, 23 big), preserving saves. Required module
builds/publishes succeeded; no standalone tests, lint/typechecks or browser checks
were run. New worlds created through the running provisioner use current source.
No production changes. Create a fresh session with COMs for the complete new flow;
speed voting unlocks after 30 seconds of combat.

### 2026-11-24 — individual waiting formation

User clarified that recruitment controls are already fine; only the waiting army
needs reworking. Kept the roster, purchase interaction and opponent selection.
Replaced the tiny ship-row display with an extra terrain island showing each paid
unit individually at battlefield scale, in five columns and six rows (ten places
per ship). Added ground shadows and empty muster positions. Reused existing loaded
faction sprites and biome colors; no new assets or spritesheet loaders.

The presentation area sits clear of discovered terrain, joins island/world camera
framing and becomes the departure point for staged airships. Tapping it still opens
the existing recruit panel. Gameplay, saves and authoritative dispatch are unchanged.
Authored files formatted; no tests, lint, typecheck, build or browser verification
run. No server publish required. Refresh the running local frontend for manual
playtesting; check 1/10/30 troops, mixed units, expansion framing and wave departure.

### 2026-11-24 — castle-side barracks yard and real idles

User requested real idle animation and a closer, more engaging waiting area.
Located and measured all 32 shared-library soldier idle strips (eight recruits ×
four factions), inspected the blue strips and existing barracks art, and copied
source PNGs unchanged. Added explicit idle-sheet config, ground anchors, six-fps
playback with staggered starting frames and reduced-motion still poses.

Compacted the waiting ground, reduced its separation from the castle by 50 pixels,
and added a wooden bridge, faction barracks, crates and a gently bobbing moored
airship. Existing terrain-clearance and camera framing remain; recruitment and
server dispatch rules are unchanged. Authored files formatted. No lint, tests,
typechecks, builds or browser verification run; no server publish. Refresh the
local page to load idle textures. Playtest full formations, large unit alignment,
all biomes, mobile framing, reduced motion and departure from the barracks yard.

### 2026-11-24 — simplify waiting-area decoration

Removed the barracks, bridge, supply crates, paving apron, dock planks and mooring
posts at the user's request. Kept the waiting airship, individual idle-animated
troops and closer terrain area. Removed unused decoration config. Formatted authored
files; no automated checks, browser verification or server publish. Refresh the
local frontend to playtest the simplified presentation.

### 2026-11-24 — fixed recruitment edges replace the separate island

User chose an extra row and column on the starting island instead of a movable
recruitment island. Added eleven visually distinct, reserved cells on x=3 / y=3
(the two front-facing edges). The original 25 gameplay cells and road stay intact;
reserved cells add no economy, build land or draft progress. Shared build validation,
frontier growth and COM placement respect them. Existing saved roads/buildings and
special terrain take precedence for compatibility; a fresh session has all eleven.

Recruited soldiers now display one idle sprite per type with a ×count badge in a
stable roster slot. Counts combine targets visually only: paid purchases, selected
opponents, three ten-unit airships and next-wave dispatch remain unchanged. Removed
the floating-island renderer, relocation logic and extra camera area. Camera framing
uses the fixed edge tiles; the waiting airship sits off the front corner. Existing
recruitment controls remain. On crowded legacy edges, excess type badges share the
remaining cells rather than deleting saved terrain or hiding paid units.

Added unrun regressions for eleven-cell geometry, build rejection including legacy
meadow, frontier exclusion, occupied-save preservation and target-preserving stack
counts. Authored files formatted. Automated checks and browser playtesting remain
pending approval; `bun run test:server` is available for authority verification.

Local playtest handoff: published the updated game module to TEstWelt
(`tile-td-c200a493d5b5-27`) without resetting its save. The required module build
succeeded. Initial sandboxed upload crashed in macOS network configuration; the
approved elevated retry published successfully. Other existing local worlds were
not republished in this follow-up; newly provisioned sessions use current source.
No standalone tests, lint/typechecks or browser verification run; no production
changes. Refresh TEstWelt or create a fresh session for the complete eleven slots.

### 2026-11-24 — raid scaling, survivability and ability proposals

Added shared departure-wave HP/speed scaling and flight snapshots, with corresponding
recruit comparisons and field-guide/wave previews. HP multipliers are 1.25 at wave 1,
6.59375 at wave 10 and 18.46875 at wave 20 before rounding. Speed starts at +15%
and its additional wave bonus caps at 75%. Keep damage, prices and bounty are unchanged.
Tower base damage drops 20%; neutral HP rises 25%. Removed obsolete unit attack
stats from the guide while retaining tower combat stats. Added regression cases but
have not run them. This balance patch has not been published to an existing world.

Recorded eight distinct recruit effects above at the user's request. These are
proposals, not implemented abilities; numerical tuning and implementation order
remain open to playtest feedback. Authored files formatted; no automated checks or
browser verification run. `bun run test:server` remains available with approval.

### 2026-11-24 — eight recruit abilities and existing Monk heal art

Implemented all eight effects in the shared authoritative simulation, including the
accepted Archer interception replacement and Monk healing increase to 7%. Ability
state initializes on landing, persists through saves and respects sender ownership.
Existing landed fighters stay unchanged. Fixed-step clocks drive all effects; a
bounded event history bridges presentation snapshots. Added shield/guard/speed
indicators, arrow interception, and English/German/Spanish comparison/guide text.

After the user asked about Monk art, replaced the initial drawn heal marker with
the existing faction Heal and Heal_Effect sheets. Measured all variants at 2112×192
and inspected the Blue sheets: eleven 192px frames, no spacing. Copied eight files
unchanged into public/art/factions/*/abilities. The caster uses its heal pose and
the recipient overlay follows its sprite; reduced motion uses static frames.

With explicit approval, all three TypeScript targets and 104 focused domain/world/
magic/statistics/localization tests passed. Extended the speed equivalence case to
include all eight abilities and reran its 43-test world suite successfully. Fixed
two old expectations for tower base damage and staged departure statistics. The
server suite initially lacked its default server; isolated databases were published
on local port 3106. Adjusted the COM wait for synchronized departures and asserted
that server-landed troops contain ability state. All three server tests passed on
`tile-td-effects-test-20261124-b`. The earlier test database is
`tile-td-effects-test-20261124`; neither is a player's world. Extracted shared geometry
to avoid new circular imports. No schema/binding changes, lint or browser verification.
Visual readability, formation synergies and full-match balance still need playtesting.

Local rollout: published with `--delete-data=never` to the previously used database
name `tile-td-c200a493d5b5-27`; CLI reported creation rather than an existing-world
update. Coordinator inspection confirmed the former TEstWelt session was no longer
listed. Registered the fresh database as **Recruit effects playtest** through the
local coordinator. Other listed sessions were not modified. Reload localhost:5175
to load the new Monk assets and select this fresh entry. Production untouched.

### 2026-11-24 — resume unit manual playtest

User chose to prepare the unit playtest before continuing the roadmap. Restarted
the persistent local server on port 3106, Vite on port 5175 and the local
provisioner. The coordinator still lists **Recruit effects playtest**
(`tile-td-c200a493d5b5-27`) as ready; its world table is empty, so the first join
starts a fresh lobby. No save reset or module republish was needed.

Added `docs/UNIT-PLAYTEST.md` with staging/departure, ability feedback, mixed-army
and reconnect observations. Gameplay and provisional tuning are unchanged. No new
tests, lint, typechecks, production build or browser verification ran. The prior
session's automated results remain recorded above; manual verification is still
pending. Production untouched.

### 2026-11-24 — first-load feedback and recruit visual follow-up

Split startup into a small entry, the harbor menu and a dynamically imported game
runtime. Phaser and battlefield textures start loading on Join; the world connection
starts after scene and UI initialization, so the player cannot enter combat behind
an unfinished asset load. Engine/textures persist across world switches. A plain
HTML/CSS startup indicator appears before JavaScript/assets; menu indicators distinguish
account/session connection, world provisioning, artwork progress and world connection.
Asset progress reflects file completion, not a guessed timer or byte percentage.
Missing assets block entry with Reload; initial connections time out after 30 seconds,
individual asset requests after 30 seconds, and overall runtime preparation after
120 seconds. English/German/Spanish copy and reduced-motion indicators are included.

Converted the 1774×887 RGBA menu logo to lossless WebP (1,572,516 bytes) while keeping
the original PNG. Added intrinsic dimensions and asynchronous decoding; fonts use
swap. No CDN configuration or production deployment changed. Actual cold-load times
and browser interaction still need measurement/manual verification.

User reported not noticing Archer shots or Monk heals and requested a blue shield
health bar. Replaced the shield ellipse/thin line with a framed blue bar above HP.
Interception has a larger arrow, 280ms flight, trail and 650ms impact feedback; lifted
impact placement makes self-cover visible. Monk effects are larger, last 1100ms,
show the source/recipient link and a following green cross. Observed cast poses hold
for at least 900ms of presentation time. Ability rules, saved events, balance and
server modules are unchanged; only the client needs refreshing. These visual changes
await another playtest and do not prove the original effects were firing correctly.

Authored files formatted. With user approval, all three TypeScript targets, ten
localization tests and the production Vite build passed. Output separates the
1,562.21 kB game runtime (365.55 kB gzip) from the menu; Vite still reports its
large-chunk warning. No browser verification, server tests or publish ran.

### 2026-11-24 — continuous airship departures and unit sizing

User reported that flights appeared out of a stationary decorative ship. Replaced
that decoration with three persistent ships in separate berths beside the castle's
front edge. Each departure reuses a parked container at its actual current position;
unused berths stay occupied. Takeoff eases upward over 800 presentation milliseconds,
then follows authoritative flight progress. Completed flights return visually over
1800ms; this does not reserve transport capacity or change server arrival timing.
Existing flights seen on first connection render at their current progress. Fleet
cleanup handles world switches, elimination and results. Reduced motion removes
decorative bob/lift and snaps visual returns home.

User also requested natural soldier proportions and clearly larger late enemies.
Measured movement frame/alpha bounds for all 40 units plus six legacy definitions,
and inspected a source-frame contact sheet. Every actor had used an 88px square
display size; this shrank the padded 320px Lancer/Horseman/Swordsman bodies relative
to 192px soldiers. Added uniform pixel scales and ground/top anchors in
`shared/config/unit-sprites.ts`. Golems, dragons and selected heavy monsters now
have explicit larger silhouettes. Staging uses the same pixel scale; HP/shield bars
and burn badges clear the taller silhouettes. Combat rules and source art are unchanged.

With user authorization, all three TypeScript targets passed and Playwright captured
before/after lineups plus in-game unit/airship views using a disposable local fixture.
The fixture imports the real renderer but does not connect to or modify saved worlds.
The two-ship departure check confirms both ships reuse parked sprites, one ship stays
parked, and the same containers return afterward; no page errors in that sequence.
Screenshots and fixture scripts live in ignored `.local/visuals/`. These checks cover
presentation, not a full campaign or multiplayer authority. No module publish needed
or performed. Authored files formatted; manual preference/balance feedback remains open.

### 2026-11-24 — quieter castle names and larger lists

Removed persistent island-name banners from the battlefield. Hovering a castle
shows its captain name; clicking/tapping pins it until dismissal, navigation or
camera movement. Player colors and the roster retain identification. A local
Playwright fixture verified hover, leave, click, Escape and drag dismissal.

The 16-player roster now has edge fades, a clipped following row, a thin scrollbar
and conditional up/down controls instead of explanatory text. Controls have
localized accessible names, respect reduced motion and stay inside the open mobile
menu. Roster updates preserve scroll position and keyboard focus. Small rosters
hide the overflow controls. Mobile keeps the existing two-column roster.

World discovery uses five entries per page with numbered pages and previous/next
controls, hiding pagination for a single page and clamping when worlds disappear.
The world list no longer has a nested scrollbar; short screens scroll the menu.
The first eight-entry preview still overflowed, so the final page size is five.
English, German and Spanish accessible labels are included.

Approved checks: all three TypeScript targets and ten localization tests passed.
Playwright checked 16 players and 24 synthetic worlds on desktop and mobile,
including roster scroll retention, mobile menu persistence, page navigation and
list shrinkage; no page errors. Screenshots are in ignored `.local/visuals/`.
The production build also passed, with the existing deferred Phaser chunk-size
warning. These are real UI components with disposable client fixtures, not a
multiplayer or full-campaign test. No server changes or deployment were needed.

### 2026-11-24 — pre-push lint repair

Fixed all 49 lint errors reported after the previous commit: added required braces
at 48 control-flow sites and retained the original startup error with `Error.cause`.
No gameplay rules changed. Formatted the affected authored files and reran
`bun run lint`: passed with zero warnings. No additional tests or build were run
for this syntax/error-diagnostics repair; the normal pre-push gate remains enabled.

### 2026-11-26 — SpacetimeDB 2.16.3

Pinned the client, coordinator, world module, release CLI, Vercel compiler, and
worker image to 2.16.3. Refreshed the lockfiles and regenerated the client and IDC
bindings. Tables retain the default in-memory cache policy.

All three TypeScript targets and 140 local tests passed. Three server tests and
the IDC integration test passed against a disposable 2.16.3 server. Production
deployment and existing-world migration are pending.

### 2026-11-26 — tower upgrade alignment

Upgrade branches share row heights for headings and tiers. Options wrap localized
text, reserve space for their lock messages, and align prices across each tier.
Refreshing the selected tower preserves its scroll position. Build card prices
also align along the bottom of the tray. Pending manual playtest on desktop and
compact screens, especially after unlocking an upgrade or reaching its max rank.

### 2026-11-26 — COM balance benchmark

Ran 96 four-seat simulations with 12 paired seeds per biome. Across 144 COM
seats per scenario, 144 reached wave 4 with recruitment disabled and 61 reached
it with normal raids. In free-for-all, 34 COMs lost their keeps before wave 4
and 49 were still alive when their match ended before wave 4. Wave-4 clears
were 123 with recruitment disabled and 38 with raids enabled.

An isolated Sky trial reducing the neutral health multiplier from 1.25 to 1.0
raised free-for-all COM clears at wave 4 from 7 to 13 out of 36. Early COM
eliminations fell from 12 to 6. Production balance values were not edited.
Same-seed replays matched, and the strict gate detected the downgrade when
comparing the current Sky results against that trial. Raw baseline and trial
reports are in the workspace's ignored `.context/` directory. No project
lint, type checks, test suites, builds, or browser checks ran.

### 2026-11-26 — opening health tuning

Set Sky's extra neutral HP multiplier to 1.0 for waves 1–4, 1.08 for wave 5
and 1.17 for wave 6. It returns to 1.25 at wave 7. New expeditions departing
on lifetime waves 1–3 have 20% less HP before rounding. Shared combat and
previews use the same scaling, and existing flights retain their frozen stats.

In the 96-match baseline comparison, free-for-all wave-4 clears increased
from 38 to 52 of 144, including 7 to 14 of 36 in Sky. Eliminations before
wave 4 stayed at 34 of 144 overall and fell from 12 to 8 in Sky. Wave-20
clears fell from 16 to 12 of 144. In the separate raid-only run, wave-4
clears increased to 45 of 144 and early eliminations increased to 37.
Manual playtesting is pending. Updated boundary tests and spawn assertions
were formatted but not run. No module publish ran.

### 2026-11-26 — add COM captains in groups

The 8- and 16-seat captain picker shows available seats and a quantity
selector on each card. One lobby order fills the selected number of seats.
A captain's lobby count expands to show individual removal controls.
Four-seat lobbies still use the single-captain picker. Large lobbies require
the updated world module for group additions. The existing reducer arguments
carry the order, so bindings stay compatible. The new domain test, browser
playtest, and module publish are pending.

### 2026-11-29 — patch notes and release versioning

Added a static patch-notes archive and version links in the harbor and game
settings. The generator compares gameplay data against the previous release
snapshot. The first entry is version 0.69, with opening-wave balance changes
and hand-written highlights. Main-branch release builds now trigger from a
patch-notes entry and upload itch.io with the package version.

Formatting, lint, all three TypeScript targets, 146 tests, and both the
production frontend build and itch.io artifact build passed. A disposable
v0.70 dry run captured a Watchtower damage change and rejected duplicate
versions. Chromium opened the archive from the harbor and verified the page
fits a 390px viewport. The production release has not run.

### 2026-11-29 — Mage HP and patch-note portraits

Raised the neutral Mage from 80 to 90 base HP for v0.69. Generated unit and
tower changes now use portraits from the game catalog. Regenerated the v0.69
entry from its original baseline. The release check, all 146 tests and the
frontend build passed. Chromium verified the portrait, health change and
mobile layout. Production publish and gameplay playtesting are pending.

### 2026-11-29 — Catapult damage upgrades

Reduced Counterweight and Scattershot to 18% damage per rank and Great boulders
to 30%. Updated the three localized tooltips. The v0.69 archive groups upgrade
changes under one Catapult portrait and shows old and new bonuses per rank.
All 147 tests and the frontend build passed. Chromium verified the grouped
entry and mobile layout. A disposable v0.70 generation verified that a new
unit carries its starting stats and portrait. Production release is pending.

Patch notes now include each changed upgrade’s game icon. The release check,
patch-note tests and TypeScript checks passed. Chromium verified the three
Catapult icons and the mobile layout.

### 2026-11-30 — CrazyGames integration assessment

Research only; implementation remains pending. Keep Phaser and the authoritative
SpacetimeDB coordinator/worlds. Add a platform-specific HTML5 SDK v3 integration
for room presence, incoming invitations, account handling and gameplay events.
Current lobbies support 4/8/16 seats and spectators; private rooms, invitation
routing and group rematches still need implementation. Review provisioning latency
and the 32-active-world/four-per-creator limits before public traffic.

Basic Launch can use guest play with external login controls hidden. Full account
integration needs verified CrazyGames identities and provider profiles. Investigate
a server token exchange to an OIDC issuer compatible with SpacetimeDB; direct
CrazyGames JWT compatibility is not established. Existing guest/account saves do
not automatically merge. Keep backend saves authoritative.

Upload the static frontend through the developer portal; keep databases and the
provisioning API hosted separately. Add a dedicated build target with public
endpoints, relative assets and CrazyGames limits. Existing public assets occupy
about 23 MiB and the existing dist about 25 MiB; these are filesystem observations,
not fresh-build or initial-download measurements. Mobile eligibility is unverified.

Sources: [SDK](https://docs.crazygames.com/sdk/intro/),
[multiplayer](https://docs.crazygames.com/requirements/multiplayer/),
[accounts](https://docs.crazygames.com/requirements/account-integration/),
[technical requirements](https://docs.crazygames.com/requirements/technical/),
[SpacetimeDB authentication](https://spacetimedb.com/docs/core-concepts/authentication/).
No gameplay changes, automated checks, browser verification, build, upload or
deployment performed. Next step: implement Basic Launch packaging or the complete
friends/account integration, according to the selected release scope.

### 2026-11-30 — CrazyGames guest upload build

Implemented `bun run build:crazygames` and ran it with user authorization. The
build hides Sign In before the first render, disables account restoration and
sign-in, and keeps guest multiplayer on the existing production endpoints. Normal
builds keep accounts enabled. The upload excludes auth callback pages and contains
no CrazyGames SDK integration; full accounts/friends integration remains pending.

Vite built successfully: 414 files, 25.00 MB uncompressed, within the desktop
Basic Launch limits enforced by the packaging script. The Phaser runtime retains
the large-chunk warning. The ZIP is in `.local/releases/` with `index.html` at its
root; frontend output is in `dist/crazygames/`. No lint, type checks, tests, browser
verification, upload or backend deployment ran. Portal/manual playtesting is next.

### 2026-12-01 — defeated island presentation

Fallen islands retain their map footprint and roster entry. The battlefield
shows ash, tower rubble and a collapsed keep with a localized destruction label.
The renderer clears units, health and status effects, projectiles and transient
effects as soon as the keep falls. The defeated captain sees a spectator status
in a continuing shared match, and the roster still focuses the ruins.

The client uses the existing defeat phase, including in older saved matches.
Simulation and saved state require no migration. Manual playtesting is pending.

### 2026-12-01 — recruit opponent picker

The Recruit tray shows the selected opponent as a captain card. Its picker
uses the world roster's portraits, seat numbers and keep health. A check mark
identifies the current target in the scrollable list. Choosing a captain closes
the picker and sets the target for subsequent purchases. Manual playtesting is
pending.

### 2026-12-01 — guided first match

The harbor and Field guide offer a **Learn to play** walkthrough. It points out
the current control, then follows the live match through land placement, tower
construction and upgrades, wave completion, and airship launch. It adapts to
the host, other captains, and spectators. Compact layouts open the action
tray when the tutorial reaches land selection. The walkthrough uses normal
match timing and reads the replicated world state for progress. The raid step
highlights the opponent picker and the Warrior card. Prompts are available in
English, German, and Spanish.

Manual playtest pending. Follow the walkthrough from the harbor with one COM
opponent on desktop and a compact layout. Confirm that the prompts advance
after each action, that the airship goal counts at launch, and that closing and
reopening the walkthrough recovers the current step.

### 2026-12-02 — Tiny Swords banner UI

The harbor departures use the Tiny Swords scroll. Blue ribbons label
Departures and land draft. The pack's blue button has regular and pressed
artwork for primary actions and selected tabs. Its flat paper frame is shared
by the HUD, trays, and dialogs. Worlds appear as ruled rows, and cards keep
their portraits, costs, and rarity labels on solid paper.

The Recruit tray shows the opponent, recruit cards, and capacity. The compact
Compare stats action sits to the right of capacity and opens current
departure-wave values, traits, and abilities in its own dialog. The Field
guide and other dialogs with close buttons keep their headers visible while
the content scrolls. The resource strip shows only the counters and their
stat icons.

The harbor puts Patch notes above Learn to play. The in-game settings menu
omits Patch notes, and its Sessions button is desktop-only.
The boarding pass aligns account actions with the captain name field and
shows Run history when the current captain has a saved report.

Manual playtest pending. Review the harbor at a narrow width, then switch
between Build, Recruit, and land draft in a match. Check wrapped labels, keyboard
focus, unavailable purchases, dialog scrolling, and the tutorial highlight on
the match action.

The Hangzhou workspace is serving the game at http://127.0.0.1:5175/
with a ready **Banner UI playtest** world in its local SpacetimeDB.

### WarcraftCN theme trial

The harbor uses WarcraftCN card, button, and input frames on the existing
boarding pass and departures board. It
uses the native lobby controls, dark timber, and warm text over the game's
harbor scenery. The theme carries into the match HUD, Build and Recruit trays,
land draft, tower upgrades, and dialogs with thinner frames for the battlefield.
WarcraftCN is the sole interface theme on the web and in embedded builds.
The upstream artwork came from [WarcraftCN at `67dfa8e`](https://github.com/TheOrcDev/warcraftcn-ui/tree/67dfa8e30442ae042b3d63030c17cb00590542ff/components/ui/warcraftcn/assets).

Land, Build, and Recruit use individual WarcraftCN tab frames. The tabs support
arrow-key navigation between tabs. In the harbor and during the match, Learn to
play unrolls the parchment for each hint and rolls it shut before showing the
next hint or dismissing it. Reduced-motion mode switches hints immediately.
Match cards use a lighter timber surface. The desktop roster groups the captain
cards in a framed board and uses gold trim to identify the player's island. The
compact menu aligns the Field guide and Statistics icons and labels.

Build and Recruit cards distinguish available, unavailable, focused, and
selected states. Tab reaches unavailable cards so players can inspect cost and
availability. The Build tray keeps focus through resource and countdown updates.
The speed-up control reserves space for its countdown and vote labels.

A solo host gets Add opponent as the primary lobby action. The compact layout
opens the Land tray when a new draft becomes available. Compact Settings opens
below the full HUD, including after it wraps, and offers Back to sessions.

The Ashgabat preview is at http://127.0.0.1:5176/?ui=warcraftcn with a ready
**Harbor UI playtest** world in an isolated local SpacetimeDB.

The wave title uses bold 15 px text, enemy names use 13 px, and stats use 12 px.
The stat row can wrap between values in a narrow preview or the compact settings
panel.

Manual playtest pending. Join the preview world on desktop and at a compact
width. Open Learn to play in the harbor or from the Field guide and follow the
scroll through a draft, build, and raid. Check the roll-up between hints and on
dismissal, including with reduced motion enabled. Use the arrow keys to switch
between Build and Recruit, then Tab through the cards and activate an available
card with Enter or Space. Check focus across a countdown tick and a purchase,
and the speed-up control as the timer goes from 10 to 9 and opens voting. Check
longer translated labels, the wave preview, and the desktop roster with enough
players to scroll.

### WarcraftCN biome palettes

The match HUD, lobby controls, and captain portrait frames follow the active
biome. Sky uses Human blue and gold, Volcano uses Orc ember
and copper, Ocean uses Elf teal and sea glass, and Highlands uses moss and the
Default gold frame. Each palette colors panel textures, controls, selected
states, and trim. The WarcraftCN card texture and recolored button and tab art
are used alongside the original avatar frames. The roster and opponent picker
keep each captain's portrait and mark the seat color with a dot. The frame
artwork is bundled at the WarcraftCN revision linked above.
All four palettes share 6 px corners. Highlands uses the card texture without
the diagonal stripe overlay.

Build and Recruit use solid card edges in every biome. Unavailable cards retain
readable costs and add a lock beside them. A muted red cost chip indicates a
resource shortage. Keyboard focus still reaches unavailable cards to expose
their reason.

Chromium verified all four biome changes in a local shared lobby with two
captains and one COM. The host and guest received the same frame on each change.
The opponent picker worked in desktop and compact layouts, and an injected
portrait load error restored the captain art. `bun run check` passed with 148
tests and a production build.

### 2026-12-08 — continuous tower construction

The shared wave starts and staged airships depart as soon as the ten-second
draft expires. The action dock offers the Land tab alongside Build and Recruit
while a draft is available. Captains can build, upgrade and sell throughout an
active match. COM captains can also build and upgrade during combat. Saved
shared matches in preparation enter combat on their next tick. Independent
islands use the Start wave button.

Manual playtest pending. Use Build while the first draft is still running,
then switch back to Land and place a discovery. Confirm that the wave starts
when the timer expires and that building, upgrading and selling work during
combat. Repeat on a compact layout. The project checks passed, and the server
integration suite passed against an isolated local SpacetimeDB instance.
Existing deployed worlds require the updated world module.

### 2026-12-10 — opening balance

Fresh islands have 210 starting gold. The first shared draft lasts 25 seconds,
giving captains time to read the controls, place a discovery and build. Neutral
HP ramps through wave 6 across all four biomes. Wave 3 spawns its enemies every
0.85 seconds. Early raids ramp in HP across the first four waves. Later drafts
use the ten-second timer.

The benchmark now reports wave-3 starts, clears, early losses and keep damage.
The delayed-opening scenario gives opponents a 22-second head start. Its
wave-3 clear target and the wave-4 baseline regression gate are available for
future tuning. Version 1 baselines need to be recaptured. Across 288 matches
on seeds 1–24, delayed-opening wave-3 clears rose from 40.6% to 97.9% and
free-for-all clears rose from 76.4% to 97.6%. The 80% target and wave-4
regression gate passed. The weakest cohort cleared wave 3 in 87.5% of its runs,
both on seeds 1–24 and on the independent seeds 25–48. The focused gameplay,
localization and patch-notes suite passed 122 tests.
In the 20-wave runs on seeds 25–48, 30.2% of delayed-opening hosts cleared
wave 20.

Bee, Bat, Imp, Boom Fish, Torch Goblin and Slingshot Gnome use dedicated
movement, portrait and death art. All six
appear in the Field guide and from wave 6 onward, replacing existing enemies
with the same combat stats.

Manual playtest pending. In a fresh four-seat solo match, take time to read the
opening guide, then try a mixed two-tower defense. Record keep HP at the start
and end of wave 3, with notes on the biome, tower positions and incoming raids.
Repeat with a different biome and tower opening. The Wellington workspace serves
the fresh **Opening Balance Playtest** lobby at http://127.0.0.1:5181/ on an
isolated local SpacetimeDB server.

The wave preview caption shows the wave title. The HUD action button displays
the draft countdown and speed controls. The action dock shows the unit count
during combat. Gameplay tips live in the optional Learn to play walkthrough.

On desktop, the resource strip and wave preview share the same width and inset.

The Match guide opens to a section menu for towers, enemies, recruits, land and
waves. The Enemies entry uses the Ogre portrait. Captains can return to the
menu from any section and open Learn to play there.

## Holy Tower and build menu

- [x] Add the Bevy monastery as a divine-damage tower with faction art and damage, range, and attack speed upgrades.
- [x] Present all four towers in a 2×2 build menu.
- Manual handoff: build and upgrade a Holy Tower, check its shots against mystical enemies, and try the build grid on desktop and mobile.

### Holy Tower mastery and battlefield performance

Holy Tower upgrades preserve the three opening rank IDs and add two tiers to
each branch. Radiance strengthens each hit, Reach unlocks area damage, and Zeal
shortens the interval between shots. Twelve points allow two full branches or a
mixed build. A gold bolt, pillar of light, impact ring, and the Bevy holy sound
identify the attack. Reduced motion uses a fading ring at impact.

The battlefield reuses fighter path positions within each snapshot and hides
terrain outside the camera view. Fighter positions and their overlays interpolate
between snapshots. Existing deployed worlds require the updated world module
for Holy Tower upgrades and attacks.

### Match speed control and biome cards

The speed vote uses the same height and button treatment as the match controls.
The WarcraftCN tooltip shows the existing vote help on hover or keyboard focus.
Sky and Volcano cards drop the repeating line texture. The world roster uses
larger names, health values, and portraits.

### Wave limit, gold income, and action dock

Shared matches finish after wave 20 and award victory to every surviving captain
with the highest keep health. Recruitment closes during wave 20 because there
is no later departure. Base wave income drops from 45 to 25 gold. The action
dock keeps the same width and height across available tabs, using compact tower
cards in the existing two-column Build grid.

The paired benchmark ran 144 matches per configuration with 12 seeds across
four biomes. Free-for-all matches with a wave-20 clear fell from 16 to 13 of 48.
Defense held at 34 of 48. Delayed openings fell from 14 to 13 of 48, and
wave-3 clears across all seats in those matches fell from 192 to 180 of 192.
Every updated match finished by wave 20.

Manual handoff. Check the dock on desktop and a phone, then play through wave
20 with at least two surviving captains. Verify that surviving captains with
less health receive defeat and that a tie for first gives each leader a victory.
The authoritative change requires the updated world module.

### Heavy enemy movement

The two highest-health enemies now cover ground faster. Stone Golems move at
0.438 tiles per second, up from 0.312. Ogres move at 0.500 tiles per second, up
from 0.391. The shared simulation and enemy guide use the same values.

In the 144-match paired benchmark against the reduced-gold build, free-for-all
waves featuring either enemy finished a median 8.1 seconds sooner when both
runs cleared that wave. Free-for-all matches with a wave-20 clear fell from
13 to 8 of 48. Wave-4 clears held at 188 of 192 seats. Manual playtesting of
late-wave pacing and difficulty is pending.

### Dock and damage guide playtest follow-up

The four tower cards each fill one quarter of the Build panel. Build, Land,
and Send troops retain the shared dock footprint. Land cards divide the panel
evenly, with each effect on its own line. Removed the Land heading and live
invader and defender counts.

Match guide now has a Damage types section. It explains how to read tower
attack and enemy defense icons and shows each matchup as a percentage of base
damage. The table reads from the shared combat matrix.

## Enemy animation handoff

The five animated enemies use measured 192px strips. Torch Goblin and Imp
have per-frame shadow corrections. The Boom Fish death filename now matches
the loader key. Chromium playback with simulated kills covered both facings,
fade cleanup and reduced motion. All 156 tests, typechecks, targeted lint and
the production build passed. Vite flagged the game runtime chunk size.

Torch Goblin and Imp shed embers, Bat kicks up dust and Bee scatters pollen
on contact. Each has its own fade timing. Chromium confirmed cleanup and
reduced-motion behavior with simulated kills.

Torch Goblin now has a seven-frame fall. The client uses the first two
poses and animates the body, free hand and dropped torch from the third pose
in `src/torch-goblin-fall.ts`. If replacing the source art, remeasure these
crops. The original floating fourth pose is unused.

Slingshot Gnome uses the six-frame movement strip and a ten-frame death
strip with a separate slingshot bounce and dust on landing. Chromium playback
with simulated kills covered both directions, cleanup and reduced motion.

## Maincloud idle timeout — 2026-12-18

Removed Max&Chris (#43) and MyWorld (#45) with authorization after checking
last activity and confirming no gameplay connections. Confirmed both database
identities were gone and the hosted session directory was empty. Preserved
the coordinator, captain profiles and archived results.

New hosted worlds expire 24 hours after the last gameplay connection leaves.
Idle lobbies reduce their clock from ten ticks per second to one every 30
seconds. Expired worlds reject new entries and retire without match results.
Completed matches still archive first. Both stop ticking on coordinator
acknowledgement. Player-triggered cleanup and an authenticated daily Vercel
job remove retired databases after the two-minute grace period. See
[hosted world lifetime](docs/SESSIONS.md#hosted-world-lifetime).

Handoff: deployment `dpl_792erDYh8Jw47QRMqV2nLfBxchX6` is live. Vercel
confirmed the daily schedule on this deployment. The hosted directory remained
empty. No coordinator change, fleet migration or itch.io upload was required.
Three TypeScript targets, two lifecycle tests, three isolated server tests and
the IDC integration passed. The two-tab regression caught a delayed retry.
The lobby now slows on a report boundary. A disposable local module with an
accelerated timeout verified expiry, rejection of late entry, no fabricated
reports and clock removal. The real 24-hour interval has not elapsed in production.

### 2026-12-19 — Local tooling

Pinned Bun 1.5.0 and SpacetimeDB 2.19.0 across local development, CI and
deployment configuration. Regenerated bindings. Use `bun lint` for native
type-aware checks and `bun test` for unit discovery. Live-server tests remain
opt-in. Production services have not been upgraded.

## Local playtest checkpoint — 2026-12-19, v0.74

- Added Slime, Mimic and Stone Elemental as neutral wave enemies in all four campaigns. Placeholder portraits, movement and deaths are ready for playtesting. Holy Tower has nine distinct skill icons from the shared library.
- Kept unrestricted building. New road segments cannot curl back into a tight loop. A shield on the first four tiles fades with distance. Neutral bounties fall from wave 5. Retuned splash damage, tower progression, recruits, COM decisions and later waves.
- Packed and decoded game art before world entry, trimmed animation padding and grouped short sound effects. Music streams separately. Updated terrain, scenery, the desktop dock and the troop selector. The opponent label remains available to screen readers.
- A local 24-seed run covered 288 four-seat matches. All cohorts cleared waves 3 and 4. Mean waves cleared in free-for-all rose from 10.6 to 13.3. All three captains reached wave 20 in some free-for-all runs. The benchmark stops when the human loses, so individual clear rates depend on the other seats.
- A separate scripted defense bought towers only within 3.25 tiles of the changing entrance and chose the tightest legal turns. Watchtowers and catapults cleared seven of eight campaigns before tuning and none afterward. Covering the full road with catapults still works. Highlands needs the most human feedback. Upgraded defenses could win there, but no benchmark cohort cleared wave 20 on that map.
- Chromium at 10 Mbps and 60 ms latency, three cold runs per version, gave median Join-to-game times of 8.97 s before and 5.33 s after. The checked game and guide used 6.11 MB of encoded resources, down from 14.77 MB. Tested biome changes, draft, Holy Tower upgrades, raids, movement and deaths on a local server. Mobile checks used emulated viewports.
- Handoff for manual testing. Compare a compact route against distributed fire, try Highlands waves 15 and 18, and check the troop picker with a long opponent name. Physical phones and large human lobbies remain unverified. The release files are local. Nothing was pushed or deployed.

## Shared islands playtest — 2026-12-20

- The local branch `feature/coop-islands` starts at the independent v0.74 checkpoint `ab474f5`. Open a fresh world and choose Mode, Co-op and a size from 2v2 through 8v8. The host can swap seats and fill vacancies with COMs. Free-for-all remains the default.
- Each crew shares one island. Captains draft their own roads and can spend personal gold on friendly land. Towers share one cooldown across all roads in range. A lost keep leaves the captain in play. The last surviving crew wins, or total health decides at wave 20. Reinforcements, raid limits and crew art are documented in [content authoring](docs/CONTENT.md#team-mode-and-crew-art).
- Eight original pixel crests and localized names follow the biome in co-op. Chromium verified all four pairs, a full four-client match including a displaced winner and archived results, and mobile layouts with up to 16 seats. Switching a filled co-op lobby to free-for-all removed all crests from the HUD, map and raid picker.
- All 84 mirrored simulation pairs produced matching results with sides reversed. In 1,344 opening simulations, three of 672 focused attacks and zero of 672 distributed attacks took a keep on wave one. The new limits apply to raid staging. Tower counts remain unrestricted. A separate 36-match free-for-all comparison matched the v0.74 checkpoint through all sampled waves, statistics and timing.
- The local release gate passed formatting, lint, three TypeScript targets, 184 tests, patch notes and the production build. Vite still warns about the Phaser runtime chunk. The isolated SpacetimeDB checks covered classic play, 16 co-op clients plus a spectator, contested purchases, rescues, reconnects and coordinator reports. See [local verification](docs/SESSIONS.md#local-team-mode-verification).
- Handoff for playtesting. Try a tower near a boundary, a rescue for an ally under pressure, and a raid after losing a keep. Check whether the opening limits still allow coordinated attacks. Physical phones, 16 human players and remote network conditions remain unverified. Local work only. No hosted deployment.

### Mirrored co-op shores — 2026-12-20

- Both islands face the channel. The right island mirrors tile positions, input, berths and unit facing. Fixed spacing by team size leaves room for all six drafts. Airships pass at different heights and unload just off the defending entrance. The world camera leaves space for the roster and wave preview.
- This is a presentation change. Saved coordinates, combat, flight timing and free-for-all remain unchanged. The local release gate passed with 186 tests, including projection and picking checks for 2v2 through 8v8. Chromium verified drafting and building from both sides, opposing flights and returns in 2v2 and 8v8, plus a two-client touch check on Deep Ocean at 390×844.
- Handoff for playtesting. Refresh the local client, resume a match and select World view during a raid. Try both shores after the sixth draft. Physical touch devices remain unverified.

### Local main integration — 2026-12-20

- Merged the v0.74 checkpoint and the shared islands branch with the Bun 1.5.0 and SpacetimeDB 2.19.0 changes on main. Automatic test discovery includes the frontier and co-op suites. The live server and coordinator suites remain separate.
- The release gate passed 186 tests and built the production client. The world and coordinator compiled against 2.19.0. All three freshly generated binding sets matched the checked-in files.
- Four isolated server tests and the coordinator integration passed with the merged dependencies. A two-client browser match verified both islands, allied construction and returning flights.
- Release handoff. The v0.74 notes cover the co-op mode alongside the new enemies, balance and loading changes. The release workflow publishes the coordinator, Vercel game and itch.io build. Check the run for each destination's status.

### Combat playback and enemy art — 2026-12-21

- All lanes now share a client playback clock. It interpolates between confirmed combat updates, allowing one 100 ms tick plus up to another tick for jitter. Input, building previews and the HUD use the latest state. Reduced motion bypasses interpolation. No server, schema or balance changes.
- Corrected the Stone Elemental's eight 256 px walk frames, ground anchor, health bar and last-frame dust effect. Chromium verified its five death frames and all three new portraits in the enemy guide and wave previews. All came from the preloaded pack.
- The local gate passed 191 tests and the production build. Four isolated SpacetimeDB tests passed. Chromium exercised free-for-all, reduced motion and two clients in 2v2 and 8v8 with simulated delays. Both co-op comparisons showed fewer repeated unit positions during movement.
- Handoff for the next release. Check a cross-Atlantic match on real devices, especially a late wave with speed votes and raids. The local comparison measured visual pauses. Command confirmations still depend on the network round trip.

### Team mode playtest and v0.75 handoff — 2026-12-23

- Team mode replaces the co-op label in English, German and Spanish. Volcano pairs the Stone Legion with the Ember Guard. The existing `A` and `B` save IDs and `coop` mode command stay compatible.
- Every new planning phase lasts 20 seconds, including the opening and rounds after land runs out. Losing a keep clears its road and that captain's towers elsewhere, including outstanding shots. Statistics remain intact. Displaced captains can rebuild on surviving roads.
- Rescue sits beside Actions on compact screens. Select a threatened keep and send two archers for 4 meat, one faction-colored warrior for 6 or one swordsman for 3. Each captain can send and receive one squad per wave. Older modules offer archers only. Results show the winning crest and remaining HP, compare both scores at the wave limit and center the expandable report.
- The local build, lint, formatting, three TypeScript targets and 204 tests passed. Four isolated SpacetimeDB tests and coordinator reporting passed. Both client binding sets matched fresh generation. All 84 mirrored match pairs agreed after COMs started evaluating keep health before same-tick relic healing.
- Chromium checks covered a two-client match, mobile and desktop controls, and simulated victory, defeat, draw and wave-limit results across three languages. The Phaser runtime size warning remains. Playtest rescue costs and the fixed timer on real phones. New worlds use the updated module after deployment. Existing worlds need the updated module for new timing and squad choices.

### Desktop offline play and distribution — 2026-12-23

- [v0.75](https://github.com/maxgeorg99/web-game-spacetime-starter/actions/runs/51285211234) reached Maincloud, Vercel and the itch.io HTML5 channel. The desktop release uses the same gameplay version.
- [Desktop builds](docs/DESKTOP.md) bundle Electron, SpacetimeDB Standalone and both modules. The harbor starts Offline with a single loading spinner. Online uses a separate guest identity. Local worlds pause on leave and do not expire. Hosted policies are unchanged.
- Apple silicon packaging, local desktop startup without external connectivity, Team play, server shutdown, restart on a different port, blocked save directory recovery and Butler validation passed. A live guest directory check with simulated connection loss returned to the local match without joining an online game. Four isolated server tests and the coordinator integration passed.
- Handoff. The desktop workflow tests Windows x64, Linux x64 and both Mac architectures before manual publication to four dedicated itch.io channels. Check the Actions run and Butler processing for each release. Windows publisher signing, Apple notarization and desktop account sign-in remain open.

### Island workers and tower construction

Implemented faction-colored workers, grazing sheep, and meat-carrying trips.
Each island starts with two workers and gains one per four meat income above the
base rate, up to ten. Tower orders reserve the tile and start a roughly one-second
construction timer. A worker runs to the foundation and hammers before the tower
can fire. Construction also advances during drafting and follows the real match
clock during combat speed-up. Existing towers load ready to fire.

Manual playtest priorities are the visibility of the hammer animation during
back-to-back builds, sheep and worker placement on expanded islands, and teammate
builds across district boundaries.

Verification passed for all three TypeScript targets, 205 unit tests, and four
integration tests on disposable local SpacetimeDB worlds, including completion
of a teammate's tower during drafting. Browser playtesting is pending.

Playtest follow-up: the sheep herd and farming loop use spare recruitment
staging cells after the eight soldier slots. This gives classic islands three
slots and five-column Team districts two. The routes stay off the enemy road
and the flock stays clear of buildable cells. Distant production still
contributes to meat income and worker count. Distant towers get a local builder.

The spare staging cells display grass and a small farmer's hut from the start.
Pawns spawn when the match leaves the lobby.
Workers carry meat from the flock to the staging edge beside the keep, then
return by the staging tiles.

Farm workers move more slowly and pause longer after each delivery. Builders
retain their quick approach and hammering pace.

Nearby combatants and workers now spread slightly at their feet for readability.
The offsets affect sprite presentation only. Worker routes avoid occupied
recruit staging tiles and retry deliveries when the way to the keep is blocked.

### First-time captain and world names

The harbor suggests random names for blank captain and world fields. Join and
Create accept those suggestions unless the player types a name. The suggestions
hide on input focus, and existing captain profiles still load their saved name.
Manual verification is pending.

### Biome art and Team pasture layout

Painted panoramas and material swatches now ship in the art pack. Phaser
animates drifting clouds over Sky Islands and gliding birds only over the
Highlands. Both grass palettes are muted. Lava highlights move more slowly
with a softer glow. Larger fish swim beneath the caustics and bubbles.
Reduced motion freezes the backdrop. Terrain uses cached diamond surfaces
and stepped cliff faces sampled from the material atlas.

Team sheep now graze beside the keep with the hut on the outer tile.
Workers deliver to the keep threshold between the two banks of troops.
Removed dynamic sprite separation to restore smooth movement. Units on the
same path can overlap again.

Typechecks and 206 unit tests passed. A local browser preview verified motion
and reduced motion across the four biomes and checked the Team farm route
with eight occupied slots, including a mirrored district. Live multiplayer
playtesting of this art pass remains pending.

### Empty terrain and instant towers

Empty buildable meadows now mix plain ground with seven scenery arrangements
per biome. Stone, flowers, crystals, coral and lava fissures are decorative.
Building replaces the scenery, and selling restores it at the same coordinates.
Roads, pasture and troop staging remain clear.

Tower placement is immediate again, superseding the construction timer above.
Pawns only farm and deliver meat. Older saved timers are ignored. Use a newly
provisioned local world for these server rules.

All 206 unit tests and four isolated local server tests passed, including
the 16-client Team scenario. The browser preview covered all four biomes,
reduced motion and the occupied Team pasture route.

### Captain houses and local scenery

Both pasture huts and farm tiles now use the captain's House1 sprite from
the shared building library. Rounded shrubs, dry grass and heather, branching
sea fans and low basalt shelves replace the repeated crystal shapes.
The four-color browser preview verified both houses per captain, including
a mirrored district. Typechecks and 206 unit tests passed.

### Match setup and mobile controls — 2027-01-01

Completed all five items in [the backlog](BACKLOG.md). **Match setup** groups
free-for-all capacity, Team mode and COM captains. The host can start once
the roster is ready. Mobile keeps the start and speed controls at the bottom
and the close button at the top right of the scrolling dock. Drafted farms and
starting pastures share a 36 × 54 house. **Compare stats** keeps the wave-scaled
values and drops the departure explanation.

Lint, type checks and 206 unit tests passed. Chromium covered 726 layout
combinations across English, German and Spanish. A local SpacetimeDB match
with a touch-emulated host and desktop guest reached combat with two COMs.
The browser checks also covered speed votes, all eight recruit stat rows
and matching houses in all four colors on both map layouts.

For the next device playtest, rotate the phone with the build dock open
and check that the close button and speed vote clear the screen edges.
