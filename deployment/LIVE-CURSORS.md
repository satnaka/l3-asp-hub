# Live Dashboard Cursors

The overlay adapts the licensed beUI Pro `bento-showcase-live-tiles` cursor visual. The existing header tiles remain beside the account icon. A logged-in user sees their name beside the native pointer; other viewers see the user's colored pointer and name. There are three stable, distinct account colors. Anonymous visitors receive cursors but cannot publish one.

## Runtime

`/api/cursors` upgrades a same-origin WebSocket after validating the dashboard session cookie. The Pages bridge creates fresh internal headers, so client-supplied identity cannot be forwarded. It connects to `CURSOR_ROOM`, a separate Durable Object Worker. The Worker public entry point returns 404; only its namespace binding reaches the room. The room obtains names and account state from D1. No browser-provided name or color is trusted.

Deploy `workers/wrangler.jsonc` first, then bind its `CursorRoom` namespace to the production Pages project as `CURSOR_ROOM`. Keep the existing `SCENARIOS_DB` and `AUTH_PEPPER` bindings. Preview deployments must use their own Worker and preview D1 database. Do not bind preview to production. The secondary static Sites copy does not connect to the cursor API.

Pointer updates are limited to 20 per second in the browser and validated/rate-limited on the server. Coordinates are normalized to the viewport, and only peers on the same dashboard page are drawn. This is presence, not shared scenario editing or synchronized scrolling. The fixed, non-interactive overlay sits outside the workspace's display scaling and does not alter the map or GIF export. Reduced-motion preferences remove pointer interpolation.

Hidden tabs, sign-out, lost connections, and stale pointers disappear. Active sockets are checked against account/session revocation at least every 15 seconds; absolute and idle expiry apply between those checks. Multiple tabs of one account resolve to its latest visible pointer. Opening account/password panels hides the publisher. Pointer coordinates are transient WebSocket attachments, never scenario records or a movement history. Only account-to-color slots are stored in the room's SQLite database. No railway rules or ASP source records are modified.

## Verification

`pnpm test` runs auth, protocol, color, revocation, expiry and existing scenario checks. `pnpm test:cursors` exercises real Workers WebSockets with Miniflare, including multiple authenticated users and anonymous viewers.

For local browser testing, `pnpm dev:live` runs the API and Durable Object in workerd on port 5194. Vite on 5193 proxies both HTTP and WebSockets. Supply private `AUTH_PEPPER` and `DEV_ADMIN_PASSWORD` environment variables to create an in-memory development administrator; these never reach the frontend. Local state is discarded when the process stops. Production account credentials must not be used for tests.
