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

### Current managed deployment (26 November 2026, chores update)

Adds **+ Add a chore yourself**: manual assignment, a calendar date picker, hand-over
on completion and the one-chore-one-day rule. Managed build
`01a21750-ab96-7202-b7f1-e2d4860418ea`, archive `roomie_20261126_chores.zip`
(28,797,342 bytes). Migration 018 added the hand-over columns and the unique index on
the originating turn. The existing database was reused and its data untouched.

Live verification passed 21 checks against the public API and real database: a one-off
chore shared by two chosen roommates, a hand-over chore starting with the first
roommate, the order and gap stored, a 409 for a day that chore already has, a
different chore sharing that day, a rejected gap of 0, no turn waiting before the
current one is done, the follow-up created for the next roommate a week on, reopening
taking the follow-up back, completing repeatedly never duplicating it, and the turns
appearing on the month calendar as tickable entries. Test turns were deleted and the
session revoked afterwards.

The published APK is rebuilt and is byte-identical to the signed local build
(`2dcbbed01aa701056840bc158c32ccc9257b7060c5fe548b34bfae11a3edb0ef`), replacing
`b1e1414c…`. Teammates need to reinstall it to get this screen.

**Two earlier attempts produced an APK with no `assets/index.android.bundle` in it,
which installs but cannot start.** A Gradle run interrupted mid-configure left its
incremental state inconsistent, so `:app:packageRelease` reported UP-TO-DATE and
packaged the app without the JavaScript the build had just regenerated.
`scripts/build-test-apk.mjs` now removes the release APK and packaged resources
before building, and **fails** if the finished APK has no embedded bundle, rather than
writing out an installer that cannot launch. Recovering needed
`./gradlew :app:clean` in `mobile/android` before rebuilding. Never publish an APK
from an interrupted build without checking its bundle.

### Previous managed deployment (26 November 2026, new design)

The new Roomie design is live: the weekly chore chart with a day and frequency per
chore, the month calendar, clearing the chart, shopping item units, roommates added
by name and receipt-level discounts. The existing Neon database was reused and its
data was not reset; migrations 013-017 applied at startup and added the
`chore_list_items` table and the fund-closing, added-roommate, weekday and repeat
columns.

Managed build: `01a21728-97cc-7024-b2c8-d34237c7469f`, Node 22 / Express, source
commit `df94960c4d1adec7fc6dc746fd181098d043de4a` plus a fix restoring the
non-leaking receipt provider error message. Uploaded archive
`roomie_20261126_live.zip` (28,787,800 bytes, generated as
`build/hostinger/roomie-hostinger.zip` with `--include-test-apk`).

Deployment used the public Hostinger API rather than hPanel: `POST
/api/hosting/v1/files/upload-urls` for TUS upload credentials, a TUS upload of the
archive to `public_html`, then `POST
/api/hosting/v1/accounts/{username}/websites/{domain}/nodejs/builds` with
`source_type: archive`. Build settings were confirmed first through
`nodejs/builds/settings/from-archive`, which auto-detected the same Express/Node 22
settings already in use. Build, publish and restart took 17 seconds.

Live verification passed 37 checks against the public API and the real database:
create/join/session restore and revoke, a roommate added by name showing as pending,
a chore list with weekday and daily/weekly/fortnightly/monthly frequency, changing a
chore's day and frequency, rejecting an invalid frequency, assigning the whole list
as a rotating chart across three roommates, clearing the chart while keeping the
list, the month calendar for two months, shopping items with free-text units and
priority shared between roommates, a receipt split with a receipt-level discount,
rejection of a mismatched printed total, resulting money balances, web deep links,
the hashed bundle, favicon and 404 handling. The published APK download is
byte-identical to the signed local build
(`b1e1414cb0a1bfc173956b538690487e13f6d84b16c0cb54fe5539dac9a23ba6`), so the
25 November APK with the new design is now the public download.

One throwaway apartment remains in the live database from this verification:
"ZZ deploy check 2026-11-26T09:23", invite code `MCAH4B`, with five test members
and one 9.00 EUR test expense. Its chores, chore list and shopping items were
deleted and its sessions revoked. The API has no apartment-delete route, so
removing the row needs a direct database query. No existing apartment was touched.

Startup logs one platform error, "App did not call listen() within 3 seconds",
because migrations run before `listen()`; the server then binds normally and
health has been stable since. `pg` also warns that `sslmode=require` in
`DATABASE_URL` is currently treated as `verify-full` and will change meaning in
pg v9; set `sslmode=verify-full` explicitly before that upgrade.

### Previous managed deployment (16 November 2026)

The Roomie website was missing from the hosting account, so the APK could not
reach its configured HTTPS API even though the existing Neon database was still
available. The website has been restored on the existing Business plan, HTTPS is
active, and the latest application is deployed through Hostinger's managed
Node.js archive workflow. The existing database is reused; no database reset or
local data import was performed. Existing email and verification DNS records
were preserved.

Managed build: `01a1e3ca-59d2-71f8-9c62-00e51b4d8d18`, Node 22 / Express,
source commit `d611a572e2b7a26f96cedc4796298137f416434a`, uploaded archive
`roomie_20261116_live.zip` (generated locally as
`build/hostinger/roomie-hostinger.zip` with `--include-test-apk`).
This managed deployment supersedes the October SSH/Passenger releases. Use a new
managed deployment for updates; the old symlink rollback instructions no longer
apply to the restored website.

Live verification passed for HTTPS database health, apartment creation, joining
with an invite code, two shared members, authenticated session restoration, and
persistence in the existing PostgreSQL database. Temporary test records were
removed. The public APK download returns HTTP 200 and matches the signed local
APK's SHA-256. Calendar and notification routes also return the web app.

The exact signed APK was installed in an isolated Android API 37 emulator.
Creating an apartment, joining it as a second profile, displaying both roommates,
and restoring the joined session after reopening all passed against the public
API and live database. The temporary apartment, profiles, sessions and default
shopping list were removed after testing. No physical-phone test was performed.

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
`apiVerified: false`. This records the server's state at build time. The server
was restored and live create/join verified on 16 November; the existing APK uses
the same API URL and does not need rebuilding or reinstalling. The signed APK is
now published at the public website's `/downloads/Roomie-test.apk` address.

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

The 16 November managed deployment and live verification are recorded above.
The public APK download and its checksum are available without GitHub sign-in:

- [Roomie-test.apk](https://roomie.skarduadventures.com/downloads/Roomie-test.apk)
- [SHA-256 checksum](https://roomie.skarduadventures.com/downloads/Roomie-test.apk.sha256)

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
