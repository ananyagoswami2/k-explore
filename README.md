# K Explore

**[Open the live Azure demo](https://k-explore-ananya.azurewebsites.net/)** · [API health](https://k-explore-ananya.azurewebsites.net/api/health) · [Engineering report](REPORT.md)

Try the reservation flow from start to finish. Browse events without signing in, then create a demo account with a unique password, choose a ticket tier and reserve a seat. Open **My tickets** to see the seat number, download a calendar entry or cancel the reservation. No payment is collected.

The demo runs on Azure App Service Free F1 with Azure Database for PostgreSQL Flexible Server in Indonesia Central. The first visit after inactivity may take a moment while the app starts.

Discover concerts, sports, theater and conferences in one directory. Fans and students can compare dates and venues and reserve seats without exchanging spreadsheets with organizers. Promoters can contact the artist team. Organizers publish events and handle requests.

This is a **reservation MVP**. All bundled listings, tour dates, prices and artist material are demonstration content. Never treat a demo reference as admission to a real event.

## Architecture

```mermaid
flowchart LR
 Browser[React + TypeScript] -->|same-origin /api JSON| API[Node 24 + Express 5]
 API -->|pg parameterized SQL| DB[(PostgreSQL 17)]
 API -->|Vite dist| Browser
 Browser --> Rank[Local TF-IDF similarity]
```

The directory loads the upcoming calendar in 100-item batches, then filters locally by text, category and city. Sort by date or starting price. Theme and currency preferences stay in the browser. Approximate exchange rates come from the original catalog. Seats, accounts, messages and sessions live in PostgreSQL.

Selecting a tier sends its ID, quantity and optional first seat. A transaction locks the tier, checks availability and assigns seats automatically or consecutively from the requested number. Database uniqueness prevents duplicate seats and limits each account to one booking per tier. A successful write refreshes the calendar and wallet. Cancel before the start time to free inventory. The ticket reference and calendar export are available in My tickets.

## Run locally

Use Node 24.12+ in the 24.x line, npm and PostgreSQL 17. Run all commands from the root. For a local-only Docker demo run `docker compose up --build` and visit http://localhost:3000. Use `docker compose down` to stop while retaining the volume.

For development with just the database in Docker, start with free ports 3000 and 5432.

```sh
cp .env.example .env
docker compose up -d --wait db
npm ci
npm run migrate
npm run build
npm start
```

Alternatively create an empty database owned by a dedicated role and update DATABASE_URL in .env. Migrations use an advisory lock, a transaction and a version table. SEED_DEMO=true inserts 10 listings and eight tour stops once with dates relative to installation. Set it false before first migration for an empty catalog. Run migrations on each release.

Use http://localhost:3000 for the built application or run `npm run dev` separately for hot reload. Vite proxies /api to port 3000. PORT changes the server port. Match the proxy in vite.config.js if changing it locally. NODE_ENV=production forces secure cookies and TLS to PostgreSQL. DB_TLS=true also enables verified TLS in development. Use a URL-encoded connection string without query parameters. PROXY_HOPS is optional and only for a verified reverse proxy chain.

Register with an email and a 12–128 character password. For an organizer, verify the account identity independently, then run the following as database owner, replacing the sample address with your own registered address.

```sql
UPDATE users SET admin=true WHERE email='organizer@example.org' RETURNING id;
```

Reload to see Manage. Publish a general admission event with a future local start, whole-dollar USD price and capacity. Open its card to remove it if no one has booked. In Manage, resolve or reopen messages. No email is sent.

## HTTP API

All paths below begin with /api. Send JSON, the session cookie and `X-K-Explore: 1` for mutations. Cross-origin browser access is disabled. Errors have an error string. Expect 400 for invalid input, 401 for authentication, 403 for insufficient rights or missing header, 404 for unavailable records, 409 for conflicts and 429 for throttling. Successful creates return 201, other successes 200.

|Method and path|Access|Input and result|
|---|---|---|
|GET /health|Public|Database readiness, ok flag|
|GET /events?q=&offset=0|Public|Upcoming event array with tier prices, capacities and remaining counts|
|GET /me|Public|Current user including admin flag, or null|
|POST /register, /login|Public|email, password → user and HttpOnly session|
|POST /logout|Public|Revokes current token|
|GET /bookings|Member|Own tickets, seats and times|
|POST /bookings|Member|tier UUID, quantity 1–8, optional first integer → id and seats|
|DELETE /bookings/:id|Owner|Cancel upcoming reservation|
|POST /inquiries|Member|subject (Contact or Artist booking), message 10–2000 characters → id|
|GET /inquiries|Admin|Inbox with account email|
|PATCH /inquiries/:id|Admin|resolved boolean → ok|
|POST /events|Admin|title, venue, city, description (2–150 characters each), domain (concerts, sports, theater or conferences), starts (UTC ISO), price (0–100000), capacity (1–100000) → id|
|DELETE /events/:id|Admin|Remove unbooked event|

## Verification and deployment

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. For end-to-end tests use a **fresh disposable seeded database only**. These tests create users and grant test admin privileges. Start the built app as above, export the same DATABASE_URL to your test shell and run `npx playwright install chromium` followed by `npm run e2e`. CHROME_BIN can point at an installed Chromium. CI creates an isolated PostgreSQL service.

See [Azure deployment](AZURE_DEPLOYMENT.md) for costs, security settings and rollback and [verification report](REPORT.md) for actual results and limitations.

## Scope and future work

The active React entry is src/App.tsx. Older components and local registration utilities remain for reference and legacy tests. No automatic import of old browser purchases occurs. The original simulated checkout, player and stream are outside the live workflow. Seat numbers are relative to a tier, without venue geometry. Next steps include email verification and recovery, organizer-specific permissions, event editing, shared rate limiting for scale-out and relevance evaluation with human labels. External photos and fonts may be unavailable offline.

Created by Ananya Goswami and K Explore Contributors. [MIT license](LICENSE).
