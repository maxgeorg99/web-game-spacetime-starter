# Tiled Tower Defense desktop

## Playing without a connection

The packaged game starts in **Offline** on every launch. The game files, audio, SpacetimeDB Standalone and both JavaScript modules are in the download. Players need no developer tools, login, activation request or first-run download. Extract the entire folder and start Tiled Tower Defense, or use Play in the itch.io app. Choose the appropriate Mac download for Apple silicon or Intel.

Start a world and add COM captains, or choose **Team mode** and fill the empty seats. Unfinished worlds pause when the last player leaves. They have no hosted inactivity deadline. A completed match goes into local run history. The directory permits four unfinished worlds per captain.

**Online** connects to the live directory as a desktop guest. Desktop guest credentials are separate from web sign-in and the offline captain. The app always keeps the mode switch available in the harbor, even when a server is unavailable. A failed connection never moves a match to another server. Reconnect to resume an available online world.

### Saves

Close the app before copying saves. Back up the entire `offline` folder in Electron's per-user data directory, including the identity tokens and signing keys. Keep these private. On a default installation look under the following locations.

| System  | Local saves                                                                               |
| ------- | ----------------------------------------------------------------------------------------- |
| Windows | `%APPDATA%\Tiled Tower Defense\offline`                                                   |
| Linux   | `$XDG_CONFIG_HOME/Tiled Tower Defense/offline` or `~/.config/Tiled Tower Defense/offline` |
| macOS   | `~/Library/Application Support/Tiled Tower Defense/offline`                               |

The app starts one child process on an OS-assigned `127.0.0.1` port. Offline and online pages have different browser origins. Only the local page can request a session from the publisher. The publisher keeps its own credentials, checks session ownership and derives the database name from the local directory. It only creates missing databases. Existing saves keep their module until an explicit compatible migration is prepared. The client always uses the current process's port.

## Build and verify

Use Node 24, Bun 1.5.0 and a native Windows x64, Linux x64, Intel Mac or Apple silicon Mac host. On macOS install Xcode command line tools. The build downloads and checks the matching server archive and Electron distribution. The SpacetimeDB CLI builds the coordinator and world modules. Only the standalone runtime goes into the download.

```sh
bun install --frozen-lockfile
bun install --cwd desktop --ignore-scripts --frozen-lockfile
bun install --cwd coordinator --frozen-lockfile
bun install --cwd spacetimedb --frozen-lockfile
bun run desktop:build
bun run desktop:smoke
```

The result is `desktop/dist/upload`. The hidden `.itch.toml` selects the game executable. Keep it with the package. Run the smoke test under `xvfb-run -a` on headless Linux. The test uses disposable profiles, blocks external DNS and HTTPS in Chromium, starts a Team game, checks pause and restart with the old port occupied, exercises an unreachable online server and tests startup recovery. Screenshots are in `desktop/dist/smoke`. An optional `bun run desktop:smoke --online` connects to the live directory as a guest and simulates a dropped connection without creating or joining any hosted world.

## itch.io release

Run [Tile Tower Defense desktop](https://github.com/maxgeorg99/web-game-spacetime-starter/actions/workflows/tile-tower-defense-desktop.yml) on `main`. A manual run builds and verifies all four downloads by default. Select **Publish** to also upload. A patch notes release on `main` triggers verification only. The existing HTML5 release remains independent.

If GitHub cannot assign a Mac worker, select `windows-linux` under **platforms** to ship those channels independently. Use `macos` to retry just the Mac downloads. The `macos_image` input selects a hosted runner pool for both Mac architectures. It defaults to `macos-15` and `macos-15-intel`. Start a new run with `macos-26` to try the other pool. A rerun of an existing job keeps its original runner label.

All selected targets must pass before publishing starts. The production jobs build the same commit, test the exact files again, validate the itch.io manifest and push to `ucfreakyy/tiled-tower-defense` via Butler. Only the upload step reads `BUTLER_API_KEY`. The public workflow retains only diagnostic screenshots on failure. The itch.io dashboard controls pricing and access.

| Download            | Butler channel |
| ------------------- | -------------- |
| Windows x64         | `windows-x64`  |
| Linux x64           | `linux-x64`    |
| macOS Apple silicon | `osx-arm64`    |
| macOS Intel         | `osx-x64`      |

Check `butler status ucfreakyy/tiled-tower-defense` for processing and the version on each channel. Windows builds have no publisher signature. Mac builds are ad hoc signed and lack Developer ID notarization. Operating systems may warn on first launch.

The package includes the [SpacetimeDB 2.19.0 license](https://github.com/clockworklabs/SpacetimeDB/blob/v2.19.0/LICENSE.txt). Its production grant restricts instance count and database services. Check distribution terms with Clockwork Labs for your deployment. When updating SpacetimeDB, update the three SDK pins, both sets of generated client bindings, module bindings, release checksums and runtime version together.
