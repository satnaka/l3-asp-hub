# Dashboard Accounts

The canonical dashboard uses a username/password login for a maximum of three accounts: one administrator and up to two editors. There is no public registration. The administrator username is `admin`. Provision its password privately; never include credentials in source, build variables prefixed with `VITE_`, browser storage, this file or Git.

## Storage and Deployment

Apply `migrations/0002_editor_accounts.sql` to the production and preview D1 databases. The migration is additive and does not modify user scenarios or the 23 ASP source records. Database triggers enforce the three-account limit and protect the sole administrator. Disabled accounts still occupy a slot; deleting an editor frees the slot.

Bind a distinct, cryptographically random `AUTH_PEPPER` as an encrypted Pages secret in each environment. The secret must contain at least 32 characters. Provision the initial administrator by computing `hashPassword(password, pepper)` from `server/auth-crypto.js` privately, then insert its versioned verifier into `auth_users` using bound SQL parameters. Do not store the plaintext password. Preview uses its own database, secret and credential; never reuse production credentials for tests. Rotating the pepper requires resetting every account password.

Password verifiers use a per-password random salt, native WebCrypto PBKDF2-SHA256 at the Workers 100,000-iteration limit, and a separately stored HMAC-SHA256 pepper. WebCrypto verifies the HMAC without application-level secret comparisons. Login attempts are limited in D1 by keyed IP and username, including across isolates.

## Sessions and Permissions

Sessions use random opaque tokens. Only a SHA-256 token digest is stored in D1. The production cookie is `__Host-l3_asp_session` with Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain attribute. It expires after eight hours, with a one-hour idle limit. Password resets and account disabling revoke existing sessions. Logout deletes the current session. HTTPS is required in production; the HTTP-only local development cookie has a separate name.

All account mutations and shared-scenario POST, PUT and DELETE operations check same-origin requests. New scenario creation is public; existing record PUT/DELETE requires authentication. POST never updates an existing record. Scenario reads remain public. Only the administrator can list/manage accounts; both administrator and editors can update existing scenarios. Editing always operates on user records, never on the source ASP catalogue. Saved scenarios open in View Mode with no canvas Edit/Save controls. Signed-in editors can choose Edit in the Shared Scenarios manager. Visitors may interact with a saved diagram; the first change automatically detaches a new working copy with no saved-record ID. They may save that new copy or export a GIF. Successful Save returns to View Mode.

## Live Tiles

The installed beUI Pro `bento-showcase-live-tiles` collaboration tile is adapted to actual session presence. Visible signed-in tabs send a heartbeat every 15 seconds. A user is online if any valid session was seen within 60 seconds. Multiple tabs/devices are deduplicated by account. Closed or hidden tabs expire from presence; logout removes the current session immediately. Presence means recently active, not an authoritative connection count.

## API

- GET `/api/auth/session`: current user, online users and capacity.
- POST `/api/auth/login`: username/password, sets the HttpOnly cookie.
- POST `/api/auth/logout`: revokes this browser session.
- POST `/api/auth/presence`: authenticated heartbeat.
- GET/POST `/api/auth/users`: administrator lists/creates editor accounts.
- PATCH/DELETE `/api/auth/users/:id`: administrator updates or removes editor accounts.

## Local Verification

Run the API with a private local `AUTH_PEPPER` and optionally `DEV_ADMIN_PASSWORD` / `DEV_ADMIN_USERNAME` to seed a local test administrator. These are server process environment variables, never client settings. Start Vite on port 5193; `/api` proxies to the development API on 5194. The default SQLite database is in memory. `pnpm test` exercises authentication, permission checks, max-three enforcement, revocation and the existing scenario invariants.
