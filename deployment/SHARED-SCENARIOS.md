# Shared Scenarios

User scenarios are stored in Cloudflare D1 and exposed by Cloudflare Pages Functions. The canonical dashboard is `https://l3-asp-hub.pages.dev`.

## Storage Configuration

| Environment | Database ID | Pages Binding |
| --- | --- | --- |
| Production | `3ad43e2a-a22e-48bf-97ce-6b7f58574a91` | `SCENARIOS_DB` |
| Preview | `8d0445ba-4366-4cf1-97a6-3593ee675570` | `SCENARIOS_DB` |

Apply the numbered SQL files in `migrations/` in order to each database. The API uses the environment's `SCENARIOS_DB` binding. Preview deployments use the preview database. Migration 0003 transfers Test 13A’s existing alternative trigger to its saved record and preserves its last-edited timestamp.

Both libraries supply simulator suggestions. Migration 0004 adds nullable approval metadata. Existing records start as drafts. Approval retains the record ID, scenario content and edit history, and records the publication time and approver. Published ASPs open in view mode. Migration 0005 provides session-bound TAN confirmations for editing and deleting individual published ASPs. Editors enter the on-screen code during its 30-second lifetime and explicitly confirm the action after the countdown. A verified confirmation awaits this final click for up to two minutes. Opening the editor grants one save of the reviewed revision within the same sign-in session. The API accepts historical document identifiers on older payloads. The retired 23-plan data resides in `tests/fixtures/published-plans.js` for archived regression tests.

## Collaboration Contract

Anyone with the dashboard link can view user scenarios and try their triggers. Creating, duplicating, importing, editing and deleting saved scenarios require a signed-in administrator or editor on the same origin. Sign in on the canonical Pages dashboard. The legacy Sites copy can read the library and directs account actions to the canonical dashboard. Responses are never cached. See `AUTHENTICATION.md` for provisioning and account limits.

A saved scenario can include `alternativeTriggers`, a list of complete point, RA, TP and platform selections. Each group matches independently and uses the scenario’s saved movements. On update, omit this field to preserve existing alternatives or send an empty list to clear them.

The library stores user scenarios centrally, so saving on one browser makes a scenario available to other users. Browser-only legacy entries require an explicit import. A failed network request must leave the local draft available; the UI must not claim it was saved remotely.

Records contain `id`, `name`, `description`, `scenario`, `createdAt`, `updatedAt` and `revision`. Dates use Unix milliseconds. Imported legacy dates may be null if their original date was unknown. The server assigns dates for ordinary saves.

## API

| Method | Path | Request | Response |
| --- | --- | --- | --- |
| GET | `/api/scenarios?limit=200&cursor=<id>` | No body | `{items, nextCursor}` |
| GET | `/api/scenarios/:id` | No body | `{entry}` |
| POST | `/api/scenarios` | `{id?, name, description?, scenario}` | `{entry}`, 201 for creation or 200 for retry |
| PUT | `/api/scenarios/:id` | `{name, description, scenario, revision}` | `{entry}` |
| DELETE | `/api/scenarios/:id` | `{revision}` | `{deleted: true, id}` |

List pages are ordered by ID, with a maximum of 200 entries per page. Follow `nextCursor` until it is null. Mutation requests require `Content-Type: application/json`; the body is limited to 64 KiB. Names are limited to 90 characters and notes to 600 characters. Scenario fields and station, point, key, mission and plan references are validated.

Clients should generate and retain a creation ID across retries. The server also generates a UUID if no ID is supplied. Retrying POST with the same ID and exactly the same normalized name, description and scenario returns the existing record. Different content or a deleted ID returns HTTP 409 and never overwrites it.

Legacy import uses POST with `imported: true`, an existing safe ID, and optional original `createdAt` / `updatedAt` dates. A retry must match both normalized content and original dates. Unknown dates remain null. Import conflicts must be surfaced instead of replacing shared content.

Updates and deletions require the last loaded `revision`. The SQL update compares the revision atomically. A stale revision receives HTTP 409 with `code: "revision_conflict"`; the client must keep unsaved work and let the user reopen the latest version or save a copy. Saving unchanged content preserves its revision and last-edited date.

## Revision History and Recovery

Delete sets `deleted_at` and increments the revision; it does not physically erase the row. Deleted entries are excluded from public reads and cannot be resurrected by creation retries. SQLite triggers preserve every creation, changed update and deletion in `shared_scenario_versions`. This audit table is not exposed by the public API. A database administrator can inspect its JSON snapshots for recovery; restoring data should be a deliberate administrative action.

## Local Development

Use Node 24 or later for the built-in `node:sqlite` adapter. From the app directory:

```sh
node scripts/dev-scenario-api.mjs
```

The API listens on `127.0.0.1:5194`, with the same production request handler and the migration applied to a local SQLite database. Start Vite separately on port 5193 and proxy `/api` to port 5194. By default the development database is in memory. To retain scenarios across API restarts, set `SCENARIO_DEV_DB` to an absolute SQLite file path outside Git. Optionally set `SCENARIO_DEV_PORT` to change the API port.

```sh
SCENARIO_DEV_DB=/tmp/line3-shared-scenarios.sqlite node scripts/dev-scenario-api.mjs
node --test server/scenarios-api.test.js
```

The integration suite exercises actual SQLite, including concurrent revision conflicts, idempotent saves/imports, soft deletion, revision history, validation and protection of all 23 source plans. The local adapter is never imported by production Pages Functions or the browser bundle.

The default collection lists drafts. Use `?scope=published` for the ASP Library or `?scope=all` for both. Editors publish one draft with `POST /api/scenarios/:id/approve` and its current revision. For a bulk action, read `?scope=draft-summary`, then POST its count and version to `?bulk=approve` or `?bulk=delete`. A concurrent library change requires fresh confirmation.
