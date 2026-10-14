# Public deployment on Render

Roomie's production image serves the exported Expo web app at `/` and the Express API at `/api`.
The browser uses `/api` on the same HTTPS origin; it never contacts your Mac's localhost.
The API stores data in a separate Render PostgreSQL database. This deploys the browser app;
Android/iOS store distribution and signed release builds are separate work.

## Deploy

1. Sign in to [Render](https://dashboard.render.com) and connect GitHub with access to the private
   `Showkiip/Roomie` repository.
2. Choose **New → Blueprint**, select that repository and its `main` branch, and use `render.yaml`.
3. Review the resources: `roomie` Docker web service and `roomie-db` PostgreSQL 17 database in Frankfurt.
   Both are set to the **free** plan for a demo. Apply the Blueprint.
4. Render builds the image, supplies `DATABASE_URL` over its private network, and starts the service.
   Startup initializes a fresh database and runs recorded upgrades before accepting requests.
5. Open the HTTPS URL shown on the `roomie` service. `/api/health/database` should return
   `{"status":"ok"}`. Test create/join in two browser sessions, a shared chore and a reload.

The Render plugin can perform and inspect deployment once it is installed, connected and has access
to the selected workspace. Never paste API keys, database passwords or recovery keys into chat.
No Render deployment has been performed by these source changes alone.

## Free-plan limits

Render's free web service sleeps after 15 minutes of inactivity and can take about a minute to wake.
Free PostgreSQL **expires after 30 days**, has no backups and is unsuitable for lasting household data.
Upgrade the database before expiry; review any paid plan in Render before applying it.
See [Render's current limits](https://render.com/docs/free). The Blueprint explicitly uses free plans
and does not automatically upgrade them. Future commits to `main` trigger another web deployment.

## Data and configuration

- The cloud database begins empty. Existing local apartments, sessions and records stay on your Mac;
  this setup does not copy them to a third-party service. Use a fresh cloud apartment to start.
- `DATABASE_URL` is supplied from `roomie-db`. External database connections are disabled by default.
- `TRUST_PROXY_HOPS=1` trusts Render's reverse proxy for per-client invitation attempt limits.
  Adjust it only for a verified change to the proxy network. Locally, the production server defaults to 0.
- `PORT` is supplied by Render; the server binds to `0.0.0.0`. Database-aware readiness prevents a
  disconnected instance from being considered healthy.
- To enable receipt photo reading, set `OPENAI_API_KEY` in the web service's private environment
  settings and redeploy. `RECEIPT_MODEL` is optional. The web bundle contains neither server secrets
  nor a copy of your local `.env`. Receipt entry and splitting work without an AI key.
- Native clients can use `EXPO_PUBLIC_API_URL=https://<your-service>.onrender.com/api` in their build
  environment. Existing development clients retain their local API URL until rebuilt/configured.
- Migrations use an advisory lock, transactional upgrades and an existing foundation check. They
  preserve records on a restart or redeploy. Do not reset a database to update the app.

## Check the production image locally

From the repository root, build with `docker build -t roomie .`. Run it with a PostgreSQL connection
in `DATABASE_URL`, attach it to your database's Docker network, and publish container port 3000.
Use a separate temporary database for acceptance tests. The container runs as the unprivileged
`node` user and serves already-built assets; Metro and your local API process are not required.

The runtime contains only backend production dependencies, source, migrations and exported web
assets. `.dockerignore` excludes secrets, Git metadata, native build folders and local caches.
