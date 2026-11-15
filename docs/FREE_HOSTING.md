# Free web hosting

The repository includes a Render Blueprint for one **Free** web service. It runs
the exported web app and Express API together, with an external PostgreSQL
database such as Neon's Free plan. No paid disk or expiring Render database is
created by this configuration.

## Publish

1. Connect Render to GitHub and grant access to the private `Showkiip/Roomie` repo.
2. In Render, create a Blueprint from that repository's `main` branch. The root
   `render.yaml` selects the Free plan and Frankfurt region.
3. Enter `DATABASE_URL` as a private environment variable using the PostgreSQL
   provider's connection string, including its TLS parameters. Existing production
   credentials are kept locally in the ignored `.env.production.local`; never add
   them to Git or chat. A fresh Neon project can keep a demo separate from existing
   household data.
4. Deploy, then open the service's assigned HTTPS `onrender.com` URL.
5. Check `/api/health/database` returns `{"status":"ok"}`. Test create/join, shopping
   confirmation, saved chore schedules and receipt entry before sharing the link.

The build installs backend and mobile dependencies and runs `npm run build:web`.
The browser uses `/api` on the same HTTPS origin, so it needs no localhost URL or
cross-origin API configuration. The server applies migrations at startup, which
avoids a paid pre-deploy job. Later pushes to `main` trigger deployment automatically.

AI receipt scanning requires a server-side provider key configured separately in
Render's environment. Manual entry remains available without one. The notification
inbox works in the browser; browser alerts require permission and an open Roomie
tab. Phone notifications scheduled beyond the current browser session require the
mobile app. These are local device alerts; no background server-push service is configured.

## Costs and limits

Render's Free web service sleeps after 15 minutes without traffic and may take
about a minute to wake. It shares the workspace's 750 monthly Free instance hours
and included bandwidth/build limits. Choose the Free instance explicitly and
check the account's spending settings before enabling paid usage.

Neon's Free database has separate compute, storage and network allowances.
Render's own Free PostgreSQL expires after 30 days, so this Blueprint deliberately
uses an externally configured database. AI provider usage has its own terms and
quotas; free web hosting does not include unlimited AI requests.

References: [Render Free limits](https://render.com/docs/free),
[Render Blueprint specification](https://render.com/docs/blueprint-spec),
[Neon pricing](https://neon.com/pricing).
