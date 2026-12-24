# Deploy K Explore on Azure for Students

The [live demo](https://k-explore-ananya.azurewebsites.net/) runs in Indonesia Central on Linux Free F1 and PostgreSQL Flexible Server B1ms with 32 GiB storage. Estimated monthly cost is $21.06 before credits and extra usage. The steps below describe a separate B1 deployment and can spend credit. Review the portal quote, available credit and permissions before creating anything.

## Design and budget

One Linux App Service serves the Vite output and Express API on the same HTTPS origin. One Flexible Server holds all state. Static Web Apps alone would need a separate API. Container Apps would add container delivery and ingress configuration. No uploads require Blob Storage.

Indicative East US retail USD at 730 hours per month, one instance, no HA or discounts. Queried the [Microsoft retail API](https://prices.azure.com/api/retail/prices) for Consumption meters in eastus.

|Resource|Rate|Monthly|
|---|---:|---:|
|App Service Basic Linux B1|$0.017/h|$12.41|
|PostgreSQL Flexible Server Burstable B1ms|$0.017/h|$12.41|
|Flexible Server storage 32 GiB|$0.115/GiB|$3.68|
|Estimated total||$28.50|

Exclude taxes, extra backups, outbound traffic, extra IOPS, monitoring and currency conversion. Check [App Service rates](https://azure.microsoft.com/en-us/pricing/details/app-service/linux/) and the [calculator](https://azure.microsoft.com/en-us/pricing/calculator/). [Azure for Students](https://azure.microsoft.com/en-us/free/students) advertises $100 credit for eligible students and limited free services for new customers. Your remaining credit, free meters, allowed regions and SKU quotas are unverified. Do not assume free PostgreSQL. Set a budget and alerts in Cost Management. Alerts do not cap spending.

## Portal setup

1. Select your student subscription. Create a dedicated resource group, for example rg-kexplore. Use the same permitted region for app and database.
2. Create Web App, publish Code, Linux, Node 24 LTS, new Basic B1 plan, single instance. Skip optional monitoring for the minimal estimate. Enable HTTPS Only and minimum TLS 1.2 or later. Record the default domain and all possible outbound IP addresses from Properties.
3. Create Azure Database for PostgreSQL Flexible Server, PostgreSQL 17, Burstable B1ms, 32 GiB, local backups with seven days retention, no HA. Use PostgreSQL authentication with a unique strong password. Keep TLS enforcement enabled. For public networking, allow only the app outbound IPs and temporarily your own address for setup. Avoid broad Azure-wide firewall rules. Recheck IPs if changing plans.
4. Connect with a trusted PostgreSQL client using the portal hostname and verified TLS. In psql as server administrator, create a dedicated application owner. Use the interactive password prompt.

```sql
CREATE ROLE kexplore LOGIN;
\password kexplore
CREATE DATABASE kexplore OWNER kexplore;
```

5. In Web App → Environment variables → App settings, set the following. URL-encode password characters. Keep the actual connection string in app settings or a Key Vault reference. Never add it to GitHub source or VITE variables.

```text
NODE_ENV=production
DATABASE_URL=postgresql://kexplore:<encoded-password>@<server>.postgres.database.azure.com:5432/kexplore
DB_TLS=true
SEED_DEMO=false
SCM_DO_BUILD_DURING_DEPLOYMENT=false
```

Set SEED_DEMO=true only for a synthetic demo. App Service supplies PORT. Set PROXY_HOPS=1 only after confirming exactly one trusted proxy appends the actual client IP. Otherwise keep it unset and check shared-IP throttling. No CORS allowlist is necessary because requests use /api on the same domain.

6. In Configuration → General settings set startup command to `npm run migrate && npm start`. Save and restart. Set Health check to /api/health once deployed. [Node on App Service](https://learn.microsoft.com/azure/app-service/configure-language-nodejs) describes runtime configuration. If Node 24 is unavailable in the selected region, choose a supported region before provisioning.
7. Register your organizer, verify the exact user ID through the database and grant admin per README. Remove your temporary firewall rule.

## Delivery

CI builds with Node 24 on Linux using npm ci and npm run build, then npm ci --omit=dev. It packages dist, server, src/data, package manifests and runtime node_modules in release.zip. Deploy the inner zip, without a wrapper folder. For a manual release from authenticated Azure CLI use `az webapp deploy --resource-group rg-kexplore --name <app> --src-path release.zip --type zip`.

For GitHub deployment after code review:

1. Create a Microsoft Entra app registration and service principal. Grant Website Contributor scoped to the web app only. In Certificates & secrets → Federated credentials choose GitHub Actions, owner ananyagoswami2, repo k-explore, entity Environment, name production. Confirm subject `repo:ananyagoswami2/k-explore:environment:production` and audience `api://AzureADTokenExchange`. See [Azure OIDC login](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect).
2. Configure the GitHub production environment with required reviewers and main as the allowed branch. If approvals are unavailable on the plan, keep deployment credentials unset and use the manual process. Store AZURE_CLIENT_ID, AZURE_TENANT_ID and AZURE_SUBSCRIPTION_ID as environment secrets and AZURE_WEBAPP_NAME as an environment variable. No publish profile is required.
3. Once reviewed changes reach main, run the workflow manually from main with deploy checked and approve the environment. Normal pushes and pull requests only verify and package.

## Check and recover

Open the exact HTTPS Default domain shown in Overview. Check /api/health returns {"ok":true}. Register, reserve a demo seat, restart the web app, sign in again if needed, confirm the reference persists and cancel. Verify another account cannot read it. Check Log stream for HTTP status codes and sanitized failures.

- A 503 or startup loop usually points to missing runtime files, the startup command, or database connectivity. Check Node version, port injection and the migration log.
- For a TLS or connection timeout verify hostname, encoded URL without query options, firewall and CA trust. Never disable certificate verification.
- If cookies fail, use HTTPS on the same host. Check proxy settings on repeated 429 responses.
- For OIDC failures check environment spelling, issuer, subject and resource-scoped role assignments.

Keep the previous release.zip and confirm database restore points before rollout. For a compatible schema redeploy the previous artifact and repeat checks. For incompatible changes stop writes, restore PostgreSQL to a new server at a pre-release timestamp, review lost writes, update firewall and DATABASE_URL and deploy the matching package. Restore servers cost extra.

Stop PostgreSQL between demos if appropriate. Storage remains billable and the server may restart automatically. Stopping a web app alone leaves its plan billable. To end charges export needed data and delete the dedicated resource group including the plan, databases and restored servers. Check Cost Management and remove unused federated identity access.
