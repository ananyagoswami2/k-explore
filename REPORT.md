# K Explore engineering and verification report

## Scope and assessment

Verified ananyagoswami2/k-explore on main at 5c3b4df. The original README emphasized campus discovery while the active React app emphasized an artist and multi-category ticketing. I retained discovery and artist content, consolidated tour stops and events, and made reservations the core transaction. Initial estimate for a single engineer was roughly 4–7 focused days including integration and deployment preparation. This is a planning estimate, not measured elapsed time.

|Acceptance criterion|Baseline|Review branch|
|---|---|---|
|Browse four categories and view artist content|Local data and tested filters|PostgreSQL discovery with city, category, search, price and date controls plus a static artist archive|
|Reserve from another browser session and prevent overselling|Browser-local simulated checkout|Account wallet, server-controlled tiers, seat assignment, cancellation and export. Two clients racing for one ticket produced one 201 and one 409|
|Persist through restart|Storage tied to browser, server controllers used memory|Fresh Node process recovered the same session, reservation ID and two seats over verified PostgreSQL TLS|
|Keep private records isolated|Admin API lacked role checks|401, 403 and wrong-owner 404 exercised. Only admins publish, delete unbooked events and manage inquiries|
|Deliver inquiries to staff|Timers and local records|Authenticated contact and promoter messages stored in a shared admin inbox with resolve and reopen|
|Build and deploy|Vite built. TypeScript rejected the module resolution setting. Separate server lacked a lockfile|One lockfile, Node 24, Express 5, PostgreSQL, React, built static assets and manual Azure deployment gate. Cloud deployment untested|

The launch path replaces the previous modal chain and static site configuration. Original artist bio, track lists, photos and journal are accessible through Artist. Native dialogs, field labels, keyboard controls, loading and error messages, theme and currency selection support the responsive directory. Existing local orders were never verified purchases and are not imported. Legacy components outside the active entry remain in source. This branch does not promise parity with every prototype interaction.

## Security and data

Versioned SQL creates related users, sessions, events, tiers, bookings, seats and inquiries. A migration lock prevents two startup processes applying the same change. A per-tier row lock serializes reservations and unique constraints protect inventory. SQL parameters separate user inputs from queries. Scrypt uses random salts. Only hashes of random session tokens are stored. Tokens expire after one day. Cookies are HttpOnly, SameSite=Lax and Secure in production. Mutations require a custom header and the service grants no cross-origin permissions. Helmet, escaped React text, schema validation, request size limits, IP throttling and sanitized logging reduce exposure. No application API keys are needed. This is not an independent security audit.

## Matching evaluation

The model builds TF-IDF vectors from category, title and description and ranks by cosine similarity. It returns up to three other positive-scoring catalog items and an empty list without matches. No remote inference, generated text or user data leaves the app for ranking. Tests checked the first example from each category in the original ten-item catalog. Concerts, sports, theater and conferences each returned a same-category first result, 4 of 4. The one-item case returned no result. Category is an input, so these are regression checks only. There is no evidence yet of user preference prediction or generalization.

## Tests executed

|Command or check|Observed result|
|---|---|
|Original npm ci, npm test, npm run build|37 passing tests and a successful frontend build|
|Original server npm ci and root npx tsc --noEmit|Failed for missing lockfile and removed Node module resolution. Replaced separate manifest and switched to Bundler|
|npm run migrate|PostgreSQL 17 initialization, demo seed, second migration and repeat invocation succeeded|
|npm run lint and npm run typecheck|Oxlint and formatting on selected active paths passed. TypeScript passed for src and tests. Server JavaScript is runtime tested|
|npm test|30 passed, 0 failed across five files. Retained 23 legacy unit checks, replaced 14 old UI tests tied to the prototype with two directory component checks, five ranking tests and separate Playwright coverage|
|npm run build|Vite built 2,064 modules. Final JS 248.24 kB, 78.57 kB gzip|
|CHROME_BIN=/usr/bin/chromium node --env-file=.env node_modules/@playwright/test/cli.js test|3 passed, 0 failed. Mobile registration, login, logout, booking seat 7, reload, inquiry, cancellation, API authorization, invalid inputs, last-ticket race, organizer publishing and deletion. No horizontal overflow at 360, 768 and 1440 pixels. External assets blocked during browser tests|
|npm audit --omit=dev|0 known production vulnerabilities reported|
|Clean Git archive, npm ci, npm run build, npm ci --omit=dev, npm run migrate and two production Node starts|Passed on Linux with a temporary local CA and verified database TLS. Checked Secure cookie attribute and manually replayed the test cookie on loopback. Public HTTPS termination remains untested|
|docker compose config -q|Passed|
|docker build -t k-explore:review .|Initial registry certificate failure. Retry with --secret id=ca,src=/etc/ssl/certs/ca-certificates.crt succeeded. Docker Compose runtime was not exercised.|
|git diff --check main|Passed|

Not exercised on Azure, GitHub-hosted runners, physical devices, Safari or Firefox. No load test, accessibility certification, calendar client import test or exhaustive negative security testing. Original simulated payment, audio preview and broadcast controls were retired. No payment processor, recovery email, email verification, venue-specific seating diagram or third-party ticket validation. Catalog pages are fetched in batches but the UI keeps all upcoming records in memory. Rates are illustrative, limiters are per-process and staff have global access. Validate content and rights, add account recovery and manage privacy before public use.

## Delivery and operations

Local branch fullstack-azure-upgrade preserves main history. Commits f66c01a (API, database and authentication), 87d250c (React, ranking and tests), 043e7fa (seat assignment and calendar), 0f27e38 (contact and organizer journey) and 56ff107 (deployment package and runbook) precede this report. No AapdaSetu changes. GitHub integration returned 403 on tree and branch creation. The CLI also lacked effective write access. No remote PR or merge was made.

To publish from the supplied Git bundle with an authenticated GitHub CLI and a credential allowed to write contents and workflows, run from the folder containing the bundle.

```sh
git clone -b fullstack-azure-upgrade k-explore.bundle k-explore-review
cd k-explore-review
git remote set-url origin https://github.com/ananyagoswami2/k-explore.git
git push -u origin fullstack-azure-upgrade
gh pr create --base main --head fullstack-azure-upgrade --title "Connect K Explore reservations to PostgreSQL and prepare Azure deployment" --body "Review account isolation, transactional seats, organizer inbox and Azure workflow. See REPORT.md for test results and limitations."
```

See AZURE_DEPLOYMENT.md for exact portal settings. Cost estimate is $28.50 per month before credits for Linux B1, PostgreSQL B1ms and 32 GiB storage in East US. No resources were provisioned. Configure database access, HTTPS, the environment approval gate and federated identity before deployment.

## Resume bullets

- Built a React and Express event reservation platform backed by PostgreSQL, with authenticated ticket management and a role-protected organizer dashboard.
- Implemented transactional seat assignment and verified that two concurrent requests for the last ticket produced exactly one successful reservation.
- Added local TF-IDF event recommendations, Chromium journey tests and an approval-gated Azure App Service workflow.

## Interview preparation

**Why use PostgreSQL locks?** Two requests could both read the same available count. Locking the tier before querying inventory lets the second transaction see the first commit. A primary key on tier and seat provides a final constraint.

**How do you protect another user's tickets?** The API derives ownership from the session and constrains SQL by that owner. An attempted cross-account cancellation returned 404.

**Why choose similarity ranking?** A new catalog has little behavioral data. Content similarity works immediately and can run locally. Evaluate future improvements using independent relevance judgments and held-out user selections.

**Why one App Service?** A single origin avoids credentialed CORS and separate frontend hosting. PostgreSQL holds durable state across restarts. Shared throttling, bounded pagination and connection budgeting would come before scaling out.

**What happens if deployment fails?** Redeploy the last compatible release. For an incompatible migration, stop writes, restore to a separate server and reconcile newer records before switching the connection string.
