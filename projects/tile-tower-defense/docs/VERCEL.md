# Vercel deployment

The frontend stays available on itch.io. Vercel hosts a copy of the frontend plus `POST /api/provision?id=<sessionId>`. Maincloud owns the coordinator and saved worlds. There is no continuous production worker after cutover.

## Provisioning

The browser first creates a pending session through the coordinator. It sends its own SpacetimeDB bearer token to Vercel. The endpoint calls `authorize_provision` with that token, then uses the private publisher token to acquire a ten-minute durable lease. Only the creator can request provisioning; the existing four-world-per-identity and 32-world directory caps still apply. Anonymous identities are not a strong anti-abuse boundary; keep the global cap for this prototype.

The deployment builds the game module once with SpacetimeDB CLI 2.19.0. The function publishes its JS bundle over HTTP with `host_type=Js`. No CLI or compiler runs in a request. A retry checks whether the named world already exists and never republishes it. Failed or uncertain requests retain the lease; the creator can retry after ten minutes. This is on-demand recovery, not an autonomous background queue.

Before completing provisioning, the function registers the world's database identity with the coordinator and configures its typed IDC target. Both operations are idempotent. IDC setup is required for every world; old pre-release worlds were reset for this cutover. A setup failure leaves the lease retryable; it never republishes an existing world.

New worlds send occupancy changes and 30-second heartbeats directly to the coordinator via IDC. The menu reads only the coordinator subscription; its 15-second UI timer updates stale labels without network polling. Reports older than 60 seconds are shown as last reported. The local worker only provisions worlds. The production menu uses `VITE_PROVISIONER_URL`; Vercel builds set it to `/api/provision`, while itch.io needs the absolute production URL.

Deploy the updated coordinator before the provisioner/world bundle. IDC requires same-server delivery support on Maincloud. Local integration and a disposable Maincloud delivery test passed during the original IDC rollout. The user authorized resetting existing game worlds and both directories for that pre-release cutover. Ordinary future deploys do not automatically reset worlds.

## Accounts and secrets

The local project is linked to `maxigeorgmg-7735s-projects/tiled-tower-defense`. Vercel holds `SPACETIME_ADMIN_TOKEN` as a sensitive production variable. Keep it out of all `VITE_` variables.

GitHub Actions requires `SPACETIME_ADMIN_TOKEN`, `BUTLER_API_KEY`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. After filling `.env.provisioner` and linking Vercel, `bun run secrets:github` uploads these without printing their values. The Vercel token belongs to the linked project’s team/account and must be renewed before expiry.

Set repository variable `VITE_PROVISIONER_URL` to the stable production alias plus `/api/provision`. Do not use a preview URL: preview protection can prevent itch.io from calling it. Production must allow players to reach the endpoint without Vercel login; player authorization is enforced by the endpoint itself.

## First cutover

1. Stop the existing Maincloud provisioner; the old worker does not participate in serverless leases. Leave the local development worker alone.
2. Publish the updated coordinator with `--delete-data=never` (no reset). This adds private leases and HTTP authorization/completion reducers without replacing public session tables.
3. Deploy Vercel production and record its stable alias.
4. Configure the GitHub repository provisioner URL variable and rebuild/publish itch.io with that URL.
5. When verification is authorized, exercise create, duplicate create, retry, join and slot refresh against the deployed system.

The initial cutover requires production publishing approval. Local automated verification was explicitly skipped by the user. Vercel still runs its mandatory build, including the existing build script’s type checks.

## Push releases

`.github/workflows/tile-tower-defense-release.yml` runs when a patch-notes entry changes on `main`, or manually. See the [release checklist](PATCH-NOTES.md). It requires release configuration, runs the existing CI checks, builds itch.io, publishes the coordinator without data deletion, deploys Vercel and finally uploads itch.io. Releases are serialized. GitHub environment `production` may apply any repository-configured protection rules.

No git push or commit is performed by these setup scripts. Avoid enabling a second Vercel Git auto-deploy pipeline; GitHub Actions owns release ordering.

New worlds receive the module bundled in the latest Vercel deployment. Existing worlds retain their current module and data; a future explicit fleet migration is needed to update their game rules. See [hosted world lifetime](SESSIONS.md#hosted-world-lifetime) for the 24-hour idle policy.

## Scheduled cleanup

Keep a separate random `CRON_SECRET` in Vercel production. The daily
`GET /api/cleanup` job uses bearer authentication and runs on the
`15 3 * * *` UTC schedule. It accepts no caller-supplied database names.
Only finished sessions past the two-minute grace period whose database name
matches the coordinator identity prefix and session ID are eligible. Cleanup
removes the directory entry after DELETE succeeds or the database returns 404.
A 503 leaves failed rows available for the next sweep or client retry.

Production deployment `dpl_Gnm3AKydhnZDSCSi1BrPQKG3vLk4` enabled this job on
2026-12-18. An authenticated invocation returned zero removals on the empty
directory. No coordinator migration was required. Final deployment
`dpl_792erDYh8Jw47QRMqV2nLfBxchX6` corrected idle reporting retry timing.
The Vercel project confirmed the schedule on this deployment.

## Deployment record — 2026-10-29

Production coordinator updated without deleting data; only the private lease table was added. The old Maincloud worker was stopped, and the local development worker remains running. Vercel deployment `dpl_Bx2eaWpNuL9wVGyHE3JhA6Rvxbqx` reached READY at https://tiled-tower-defense.vercel.app. Repository variable `VITE_PROVISIONER_URL` and `.env.production` now point to its `/api/provision` endpoint.

The Vercel and itch.io production builds passed, including their required TypeScript checks. The initial Vercel attempt found missing module declarations in the credential scripts; these were fixed before the successful deployment. Separate lint, unit/integration tests and browser/gameplay verification were not run, as requested. The release workflow changes are local until committed and pushed.

itch.io upload completed and processing succeeded: `maxgeorg99/tiled-tower-defense:html5`, build `2247444`, version `vercel-cutover-20261029`.

## IDC-only release — 2026-10-30

User authorized resetting the game's local and Maincloud worlds and deploying this version. Removed three local worlds and one hosted world listed in their coordinators, reset both directories, and created Fresh islands in each. Unrelated databases were preserved. Both worlds reported zero occupied seats through IDC.

Production is READY at https://tiled-tower-defense.vercel.app, deployment `dpl_CkjTwx485kHGsmqrbKvtXkHL4MET`. The first deployment exposed a Node ESM import-resolution error in the new helper import; adding the `.js` extension fixed it. The final live endpoint rejected unauthenticated creation, created a new world, returned ready on repeat provisioning, and delivered its initial slot report to the coordinator. The frontend returned HTTP 200; browser gameplay was not checked.

itch.io build `2255349`, version `idc-only-20261030`, processed successfully. Local typechecks, lint, 31 unit tests, solo server integration, IDC integration and production builds passed; the existing chunk-size warning remains. This authorized reset was performed manually and is not part of the ordinary push-release workflow.
