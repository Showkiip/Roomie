# Hostinger Business deployment and teammate APK

Roomie runs an Express API and a PostgreSQL database. Hostinger Business supports
managed Node.js apps; it does not run PostgreSQL itself. Use a separate PostgreSQL
service (for example Neon) while keeping the web/API app on Hostinger.

## Teammate quick start

1. On an Android phone, download [Roomie-test.apk](https://roomie.skarduadventures.com/downloads/Roomie-test.apk).
2. Open the downloaded file. If Android asks, allow installation from the browser
   or file app used to open it, then install Roomie.
3. Open Roomie and create an apartment. Share its invite code with your roommates.
4. Other roommates install the same APK and choose **Join apartment** with that
   code. Everyone can use their own Wi-Fi or mobile data.

The web app is also available at [roomie.skarduadventures.com](https://roomie.skarduadventures.com).
Use a fresh test profile for this hosted database. If you already use the local
emulator app, keep its recovery key and log out before switching to the cloud APK.

## Hostinger package

From the project root, with the mobile dependencies installed:

```sh
node scripts/package-hostinger.mjs
```

This creates `build/hostinger/roomie-hostinger.zip`. It includes the production
web export, API source, SQL migrations, dependency lockfile and a `server.js`
entry point. It excludes local environment files, database contents, native
projects and dependency folders. The browser uses `/api` on its HTTPS origin.
The generated entry dynamically imports the async API module without top-level
`await`, so Hostinger's LiteSpeed `require()` launcher can load it.

In hPanel, create a **Node.js web app** with a dedicated Roomie domain/subdomain.
Upload the ZIP and choose Express.js (or Other), Node **22** or **24**, build
command `npm run build`, entry file `server.js`, and start command `npm start`.
There is no front-end output-directory setting needed for this Express server;
it serves its included `web/` assets itself.

Set these as private hPanel environment variables before starting:

- `DATABASE_URL`: a dedicated PostgreSQL connection string supplied by the
  provider, keeping its TLS settings. A separate Neon project can isolate test data.
- `NODE_ENV=production`.
- `TRUST_PROXY_HOPS=1` for one hosting reverse proxy; adjust to the observed proxy chain.
- Optional receipt/chore AI keys from [Receipts](RECEIPTS.md); never put them in the APK.

The app honors Hostinger's `PORT`. It applies existing migrations at startup and
will not start without its database or web assets. Start with a dedicated cloud
database; local apartment data is not copied automatically.

SSH works for file transfers and inspection. Hostinger manages the Node runtime
through hPanel; do not replace an existing website or install a background Node
daemon through shared-hosting SSH. Deploy from source rather than manually editing
the managed `public_html`, `hbuilds` or `nodejs` output folders.

### Current Home release (30 October 2026)

The redesigned Home page is live from `home-20261030-160305`, staged at
`/home/u556151449/roomie-deploy/releases/home-20261030-160305/app`.
The existing managed build's `nodejs` symlink now points to this release.
The source archive is `build/hostinger/roomie_20261030_160305.zip`
(SHA-256 `1d32f34c5396a70c4eb7c6731596abcc87f12202933d19daf08109ee2786cce1`).

The backend source, migrations and dependency lockfile were byte-for-byte identical
to the previous chore release. The final display refinement reuses installed `node_modules` through the earlier
Home release `home-20261030-104905`, which points to the chore release. Retain
all three release directories. Previous immutable web assets
are retained for browser sessions opened before deployment. The existing Android
APK download is preserved; this Home update did not rebuild that APK.

Lint, TypeScript and all 27 mobile tests passed. Browser checks against an isolated
local database covered personal counts, weekly boundaries, completion persistence,
expense balance refresh, navigation, 320px/desktop layouts, empty states and failed
request recovery. Live checks matched the exact Home bundle and HTML, confirmed
healthy database access and API authentication, and verified the APK download.

To roll back this Home release, atomically replace the current build's `nodejs`
symlink with one pointing to
`/home/u556151449/roomie-deploy/releases/home-20261030-104905/app`, then restart
only Roomie's existing Passenger runner. For a future managed hPanel deployment,
use the 30 October archive above or a newer package; old source will undo this UI.

### Previous chore release (29 October 2026)

The chore update was published through the user's supplied SSH access after live
publication was approved. Hostinger OAuth did not complete. The existing Passenger
Node 22 runner remains in use; no background Node daemon was installed.

The release is staged privately at
`/home/u556151449/roomie-deploy/releases/chores-20261029-212616/app`.
The current managed build's `nodejs` path points to that release. Its original app
directory is retained alongside it as `nodejs.before-chores-20261029-212616` under
`hbuilds/versions/01a1895d-e213-7102-b3cd-a184fa22707f/`. Original routing was restored.
Existing environment configuration and the Android APK download were preserved.

For the next hPanel deployment, upload the updated
`build/hostinger/roomie_20261029_212616.zip` (or generate a newer package), rather
than using the old uploaded source. A managed hPanel deployment replaces the SSH
release. Prefer the managed source-upload/build workflow once account access is
available. `.hostinger/site.json` records the target and current release.

Rollback: verify that `hbuilds/current` still targets the build above and that its
`nodejs` path is the release symlink, remove only that symlink, then rename the
retained original app directory back to `nodejs` and restart only Roomie's Passenger
runner. Keep the current source archive and release until rollback is no longer
needed. Do not remove or replace the hosted database.

Verify `https://YOUR-ROOMIE-DOMAIN/api/health/database` returns `{"status":"ok"}`
and test create/join from a second browser/network before distributing the APK.

## Standalone internal-test APK

The 15 November 2026 rebuild is available locally at `build/apk/Roomie-test.apk`
(29.8 MiB), with its checksum and build metadata alongside it. It contains the
latest Home cards, saved chore schedules, day-before reminders and notification
inbox, built with Expo SDK 58 / React Native 0.88.1 for ARM64 phones and x86_64
emulators, Android 7.0 or newer. Signature, package alignment, bundled API address,
notification permission and checksum checks passed. Physical-phone installation
has not been checked for this rebuild.

The user selected the existing `https://roomie.skarduadventures.com/api` endpoint.
Its HTTPS health request failed during the build, so `build-info.json` records
`apiVerified: false`. The APK is installable and matches the earlier test signing
certificate, but login and shared data require that server to be restored. This
local rebuild has not been uploaded to the existing website's APK download.

Use Android Studio's Android SDK and Java runtime, then run from `mobile/`.
On macOS, configure the tool paths first:

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
node scripts/build-test-apk.mjs https://YOUR-ROOMIE-DOMAIN/api
```

The script first verifies HTTPS database health. It uses the supplied API address
without changing the mobile `.env`, forces a fresh embedded JavaScript bundle,
and builds an Android release variant for ARM64 phones and x86_64 emulators.
If you intentionally need an installer for a selected server that is currently
offline, append `--allow-offline-api`. This keeps HTTPS enforcement in the app,
prints a warning, and records `apiVerified: false` in `build-info.json`. The APK
can be installed, but online features need that server restored. Normal builds
still stop when the backend health check fails.
Native configuration is generated when absent; after changing Expo plugins,
run `npx expo prebuild --platform android --no-install` before building again.

Outputs are `build/apk/Roomie-test.apk`, a SHA-256 checksum and build metadata.
The local build uses the generated Android **test/debug signing key** for internal
testing. A Play Store release needs managed production signing; the existing EAS
preview profile is another route to an internally distributed APK.

Send the APK file to teammates. They can open it on Android and allow installation
from the app used to download it, or install over USB with:

```sh
adb install -r ../build/apk/Roomie-test.apk
```

No Expo Go, Metro, USB forwarding or shared Wi-Fi is needed after the public
backend is running. The server/database must remain online. Local sessions from
an earlier localhost build belong to that old database; use a fresh test device
or log out of that build before installing a cloud build, then create/join the
new shared cloud apartment. Keep any private recovery key for the original profile.

To include the built APK and checksum in the Hostinger source package, run from
the project root:

```sh
node scripts/package-hostinger.mjs --include-test-apk
```

Redeploy that ZIP to expose `/downloads/Roomie-test.apk`. The script verifies the
APK against its build metadata before including it. This download is public, so
include only the test build intended for sharing. Later deployments need the same
flag to retain the download.

## Deployment status

Target: `https://roomie.skarduadventures.com`, with APK API URL
`https://roomie.skarduadventures.com/api`.

On 2026-10-19, the separate `roomie.skarduadventures.com` website was created on
the existing Business plan, its DNS A record was added, and HTTPS was verified
active. The Node 22/Express app now connects to the dedicated PostgreSQL database.
Current managed deployment: `01a1544d-97be-720c-ab06-877c958cdd29`.
`/api/health/database` returns HTTP 200 with `{"status":"ok"}`. Live checks passed
for apartment create/join, shared membership, chore completion and comments,
creator-only deletion, and restoration. Temporary test records were removed.

`build/apk/Roomie-test.apk` is a signed internal-test release for ARM64 phones and
x86_64 emulators, Android 7.0/API 24 or newer. Its embedded API URL, signature and
checksum were verified. It does not require Metro. This build has not yet been
installed on a physical test phone.
The public APK download was fetched over HTTPS and its SHA-256 matched the local
signed build. The checksum is also published at
[/downloads/Roomie-test.apk.sha256](https://roomie.skarduadventures.com/downloads/Roomie-test.apk.sha256).

AI receipt scanning is currently disabled because no provider key is configured
on Hostinger. Manual receipt entry is available. Add server-side Gemini/OpenAI
credentials using [Receipts](RECEIPTS.md) to enable scanning.

The private database connection is stored locally in the ignored root
`.env.production.local` file and configured in the Roomie app's private Hostinger
environment alongside `NODE_ENV=production` and `TRUST_PROXY_HOPS=1`.

For API-assisted activation, save the Hostinger management API token in the ignored
root `.env.hostinger.local` file (`HOSTINGER_API_TOKEN=...`), rather than chat or
Git. SSH authentication is separate from management API authentication. Alternatively,
create the Node.js app/domain in hPanel using the package and settings above.

References: [Hostinger Node.js deployment](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/),
[Hostinger database support](https://www.hostinger.com/support/which-databases-and-data-tools-are-supported-at-hostinger/),
[Expo APK builds](https://docs.expo.dev/build-reference/apk/).
