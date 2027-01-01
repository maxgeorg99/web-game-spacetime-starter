# Tiled Tower Defense — Tile Tower Defense

Phaser + TypeScript + SpacetimeDB. Persistent worlds with individual islands in free-for-all or two shared islands in Team mode. Upgrade towers, draft land and send eight kinds of soldiers by airship.

## Play

Open http://127.0.0.1:5175, choose a captain name, then join/resume a world or create one. Multiplayer is the only browser mode. The menu shows provisioning and connection status with retry controls.

- Choose **Learn to play** in the harbor for a guided first match. In a world, open **? Match guide** and choose **Learn to play** to resume the walkthrough.
- To play against the computer, open **Match setup** in the lobby, choose **Add COM** and pick a captain. Close the picker, choose **Done** and select **Start match**.
- Build towers on empty meadow and select them to purchase skill ranks.
- Recruit one of eight soldiers, choose an opponent and send an airship.
- Plan for 20 seconds before every wave. Choose land while your road can grow. You can keep building during combat. In free-for-all, every captain tied for the most remaining keep health after wave 20 wins.
- Drag or use arrow keys to pan, scroll to zoom, and use island/Home/World view shortcuts.
- On desktop, use the settings menu to return to Sessions. Your world and island stay saved.
- Mute or adjust music/effects in settings. Audio starts after interaction and pauses in background tabs.

### Desktop downloads

The Windows, Linux and macOS apps open in **Offline**. Pick a captain name, create a world and add computer captains in the lobby. In Team mode, fill the remaining seats with COMs. Returning to the harbor or quitting pauses an unfinished local match. Choose **Resume** to continue.

Use **Online** above the world list to play on the live servers as a separate desktop guest. Return to the harbor to change modes. If the connection drops, reconnect or choose **Offline**. The two profiles, worlds and histories stay separate. Online matches continue on the server and keep the hosted expiration rules.

The [desktop guide](docs/DESKTOP.md) covers save locations, building, release checks and publishing.

### Play Team mode

In a fresh lobby, the host opens **Match setup**, selects **Team mode** and chooses 2v2 through 8v8. Pick a seat from each crew to swap them. Invite players before filling any remaining spaces with COMs. Choose **Done**, pick a biome and start the match. The biome determines the crew names and crests.

Each captain drafts a road and defends a keep. Spend your gold on any friendly road. Towers can shoot across roads. Only the builder can upgrade or sell a tower. Tap a crest to see the island or a keep number to focus on an ally.

During combat, **Rescue** suggests a threatened ally. On mobile it sits beside **Actions**. Tap another friendly keep number to change the target. Pick a squad to spend meat and deploy immediately. Two archers provide ranged fire for 4 meat, a warrior blocks enemies for 6, and a swordsman strikes quickly for 3. Each captain can send and receive one squad per wave. Help lasts up to eight seconds.

When a keep falls, its road loses all towers. The captain's towers on other roads also disappear. There are no refunds. The captain still earns base income and can rebuild on friendly roads, reinforce allies, raid and vote. Destroy the last enemy keep or lead on total keep health after wave 20. Equal totals are a draw.

## Run locally

Use Bun **1.5.0** and SpacetimeDB CLI/server **2.19.0**, matching the pinned client and module SDKs. See the [IDC architecture](docs/SESSIONS.md#idc-slot-reporting).

SpacetimeDB 2.16 keeps tables resident in memory by default. To let a table page cold data to local disk, set `cachePolicy: 'required_on_disk'` in its table definition and republish the module. See the [SpacetimeDB cache policy documentation](https://spacetimedb.com/docs/tables/storage-and-cache-policies/).

```sh
bun install --frozen-lockfile
bun run server                 # persistent server, port 3106
bun run coordinator:publish    # session directory / captain profiles
bun run provisioner            # trusted worker; keep running
bun run dev                    # Vite, port 5175
```

Use separate terminals for long-running processes. See [session setup and architecture](docs/SESSIONS.md) for configuration and restart behavior. Create new worlds from the menu; the worker configures IDC automatically. The game assets, audio, configs, both modules and worker all live in this project. The Bevy source is not a runtime dependency.

For multiple captains in one browser, use `/?captain=2`, `/?captain=3`, and `/?captain=4`; enter the same session from the menu. Keep browser tokens and `.local/spacetimedb` to retain identity and saved worlds.

## Code and content

- `shared/config/`: editable serializable TS content, balance, skill trees, art manifests and sound mix.
- `shared/game/`: rendering-free commands and fixed-step simulation.
- `spacetimedb/`: game module deployed separately per world.
- `coordinator/`: session directory, captain names and activity.
- `scripts/provisioner.ts`: local trusted provisioning worker.
- `src/`: multiplayer menu, connections, Phaser island rendering and HUD/audio.

Read [ROADMAP.md](ROADMAP.md) and [content authoring](docs/CONTENT.md) before the next session. Generated bindings live in `src/module_bindings` and `src/coordinator_bindings`; regenerate rather than editing them.

## CrazyGames upload build

Run `bun run build:crazygames` to create a guest-only Basic Launch build in
`dist/crazygames/` and an upload ZIP in `.local/releases/`. The command uses the
public endpoints in `.env.production`, hides Sign In, skips account restoration,
and excludes the auth callback pages. Normal web and Android builds keep account
sign-in. Upload the ZIP as an HTML5 game; `index.html` is at the archive root.

This build does not integrate the CrazyGames SDK. It enforces the 50 MB total
download limit for builds without the SDK and the 1,500-file limit. Multiplayer
still connects to the hosted coordinator and provisioning API; building does not
publish backend modules. The command bundles and packages the frontend without
running lint, type checks, tests or browser verification. Playtest in the portal
preview before submitting.

## Checks

Run `bun lint` for type-aware linting with the existing ESLint rules and
`bun test` for unit tests. Bun discovers new unit tests under `tests/`.
The two live-server suites have separate commands.

```sh
bun run format
bun run check
bun run test:server  # legacy solo integration suite, not coordinator coverage
```

Agents format files and ask before running automated verification. The IDC integration suite is available as `bun run test:idc` with an isolated `TEST_IDC_HOST`; browser playtesting is separate. Module generation/publishing bundles code but is not a substitute for type checking or gameplay verification.

## Balance benchmark

Run `bun run balance:bench` for seeded defense, free-for-all and delayed-opening matches. See [Balance benchmark](docs/BALANCE.md) for wave-3 survival targets and baseline comparisons.

## Push gate

Run `bun run hooks:install` once per clone. The native Git pre-push hook checks only changes to this project or its CI workflows. It preserves existing hook configurations instead of overwriting them. No hook framework or global Git setting is required.

Before Git uploads a relevant commit, the hook exports that exact commit into a temporary directory, installs its frozen dependencies, then runs formatting, lint, all TypeScript targets, unit tests and the itch release build (including upload-size limits). Multiple pushed refs are checked separately; ref deletions and unrelated-project changes are skipped. New refs and unknown remote commits are checked conservatively. Temporary files are removed on completion/failure; the working tree and running local game are untouched. Dependency installation may need network access.

A failure blocks the push. Fix the reported problem **and commit the fix** before retrying: uncommitted edits cannot make a broken commit pass. `bun run check:push` runs the same checks against your current working tree when you want earlier feedback. These checks do not publish anything or run live-server/browser integration tests.

Hooks are local guardrails, not remote enforcement: Git can bypass them, other clones need installation, and web edits do not run them. CI remains authoritative. Agents still request approval for ad hoc checks; checks triggered by your own push are the intended automatic gate.

## Current scope

Four permanent island seats per world; further visitors spectate. Fixed road, independent economies and repeating neutral waves. Existing saved defenders remain supported, while the Recruit tab always sends purchases to another island. Monster special abilities and armor matrices are not implemented. Only units with source faction variants change sprite colors; others use their original art and captain-colored health bars. Portrait borders are removed.

Worlds persist independently. One provisioner handles up to 32 registered worlds, four creations per captain identity. Names are display labels. Account recovery, private worlds, deployment rollouts, world sleeping and multi-host allocation remain future work. New Maincloud worlds expire after 24 hours without a gameplay connection. See [hosted world lifetime](docs/SESSIONS.md#hosted-world-lifetime).

Art/audio are copied from the Bevy project and shared asset pack; retain upstream licenses/credits when distributing.

## Localization and mobile controls

Android shell, local APK/AAB commands and GitHub Actions artifacts: [Android delivery](docs/ANDROID.md).
Native account sign-in requires the hosted Android callback described in [Captain accounts](docs/AUTH.md).
Play signing remains follow-up work.

Edit the English UI/content catalogs under `src/i18n/locales/en`; see [Localization](docs/LOCALIZATION.md) for typed keys, plural counts and adding languages.

On phones, drag to pan and pinch to zoom. **Start match** and the combat speed vote sit at the bottom. Tap **Actions** to open the dock and **×** at its top right to close it. Scroll vertically for more recruits. Select a tower to open its upgrade sheet. Compact layouts live in `src/responsive.css`, including safe-area spacing and a landscape side dock.

## Releases

See [Patch notes and releases](docs/PATCH-NOTES.md) for the version bump, generated balance notes, and Vercel and itch.io release flow.
