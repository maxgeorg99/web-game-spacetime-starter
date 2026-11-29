# Patch notes and releases

1. Finish the game changes for the release.
2. Run `bun run patchnotes:release 0.70` from this project. Use the next version
   you want to publish. A two-part version gets a zero patch component in
   `package.json`. The game and archive display `0.70` for `0.70.0`.
3. Review the generated entry in `patch-notes/releases/`. Add player-facing
   features, fixes, or explanations to its `highlights` array as plain text.
   The generator compares against the previous release snapshot. It covers
   towers, units, tower upgrades, campaign waves, combat tuning, damage
   modifiers, and recruit abilities. Changes to gameplay logic or presentation
   need a highlight when they affect players. Unit and tower entries use the
   portraits configured in the game catalog. Changed upgrades show their
   in-game icons under the tower portrait.
4. Run `bun run patchnotes:check`. Commit the new entry, the updated balance
   snapshot, and the package version with the release changes. Use a new
   version for each release so older links keep pointing to their notes.
5. Merge to `main` to start the release workflow. Changes outside the tracked balance catalog can land
   between releases. Adding the release entry triggers the coordinator publish,
   Vercel deployment, then itch.io upload. Use the workflow's manual trigger
   to retry a release. itch.io receives the package version as its build version.

Vite renders the archive to `dist/patch-notes/index.html`. The harbor and game
settings open the archive at their build's version. Production builds use the
Vercel URL even when the game is embedded on itch.io. During local development,
open `/patch-notes/` on the Vite server. Archive entries are currently in English.

Version 0.69 uses the catalog at `2b6fcd9` as its initial comparison baseline.
