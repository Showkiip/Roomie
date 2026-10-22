# Roomie

**New teammate? Start with [SETUP.md](SETUP.md)** for first-time setup, daily run
commands, and troubleshooting.

**Household workflow and AI:** [feature comparison, new design, AI setup and remaining gaps](docs/FLATASTIC_COMPARISON_AND_AI.md).
Home now includes a personal seven-day chore view, AI-assisted receipt reading with
a reviewed automatic equal split, AI chore-plan drafts and a shared Noticeboard.
Receipt reading supports a server-side Gemini or OpenAI key; chore AI uses OpenAI.
See [the integrated receipt guide](docs/RECEIPTS.md). Manual flows work without keys.

A shared apartment app in development for TAM.
Chores are the primary workflow: see your turn, divide the work, mark it done and
keep a shared conversation. See [the chore guide](docs/CHORE_WORKFLOW.md) for the
new screens, creator permissions, deletion recovery and reminder behavior.
Implemented: anonymous create/join, short invitation codes and QR scanning, saved device sessions,
a redesigned Home/Chores/Shopping/Board/Apartment interface, shared shopping and assigned chores,
equal and custom expense splits, personal balances and recorded payments, flexible shared funds,
shared receipt drafts with each roommate selecting their own items, recurring chore rotation,
money corrections, saved drafts, private profile recovery and opt-in device reminders. PostgreSQL persists the
household data. Photo receipt reading supports Gemini or OpenAI with server-side configuration.

## New household features

- **Home:** your next chores, who does what, apartment progress, reminders and recent updates.
- **Shopping:** multiple tagged lists, quantities, notes, reference photos, editing, custom order,
  suggestions, search, completion and removal confirmation.
- **Noticeboard:** shared notes, pinned announcements and reply threads; authors control their own posts/replies.
- **Calendar:** open from Home or Apartment, browse months, and tap marked dates to see events. Add plans on the selected day with optional time/place and attendance responses.
- **Reports and personal spending:** monthly household reports, exact personal shares, CSV export and
  separate private expense tracking under Apartment. Browser exports a CSV file; Android shares CSV text.
- **AI smart receipt:** select who joined and who paid, then take or upload a receipt photo.
  AI reads it and Roomie automatically saves equal shares for only those participants.
  A three-person party is split three ways, even in a larger apartment. Unreadable or
  mismatched totals open for correction; manual entry is also available. Saved receipts retain their items in expense history.
- **AI chore plan:** describe the work, review suggested assignments and editable checklists,
  then explicitly confirm. Chore AI uses server-side OpenAI configuration.
- **Chores:** a three-step form to choose tasks, assign roommates and set a date. Select kitchen,
  bathroom, living room, hallway, trash, floors or a custom chore. Repeat weekly, every two weeks
  or monthly, or do them once. Weekly and all roommates are selected to start.
  New plans default to fair rotation: each repeat passes the job to the next selected roommate.
  Choose fixed ownership instead, or customize participant order and 1–10 effort points.
  Automatic starting assignments consider estimated existing effort. The table keeps one row per
  chore, with current and next scheduled roommates, status and cover information. Sick/away cover
  affects only one occurrence. Creators can edit participants, order, rule, checklist and points;
  completed history is retained. A 30-day scorecard shows completed effort credit.
  Anyone in the apartment can comment or remind another assignee; assigned roommates or the creator
  can finish/reopen work. Only creators edit, delete and restore chores; Recently deleted preserves history.
  See [the chore guide](docs/CHORE_WORKFLOW.md) for the exact fairness policy and limitations.
- **Shared expenses (under Apartment):** choose who paid and who shares an expense, then split equally or enter exact custom
  amounts. Roomie allocates remaining cents deterministically. Each person sees their own balance;
  Settle up records a payment already made outside the app. The entry’s creator can undo
  an expense or payment with a required reason; the original stays visible in the history.
- **Shared funds:** create a goal such as Cleaning supplies. Roommates record their own contributions;
  the bar shows the total, remaining amount, or surplus. Contributions do not change expense balances.
  My contributions lists your entries and lets you undo a mistake without hiding the original.
- **Receipts:** enter items manually or photograph a receipt. Review the names, prices and printed
  total before sharing. Each roommate can tap only their own dot; selected roommates share an item.
  The creator finalizes the split when every item is claimed, or chooses an equal split with selected
  roommates. Drafts can be discarded by their creator. Finalized receipts become expenses.

New apartments use six-character invitation codes. Existing 12-character codes still work.
Choose EUR or CZK at creation; existing apartments keep their currency. Screens refresh on focus,
pull-to-refresh and every 10 seconds while the tab and app are active. This is polling, not instant push.
Financial writes include transactionally stored retry identifiers so retrying the same entry cannot
record it twice. Pending requests now persist locally: after a reload, open Money and use
Confirm saved entry to finish the same request safely. Chore plans, comments and reminders use
the same retry protection, with their pending confirmations on Chores.
Unsubmitted chore, expense, fund, contribution and receipt forms are saved per member on this device;
Discard draft clears them. Requests are not automatically submitted while offline.

### Recovery and reminders

In Apartment, use **Manage my recovery key** and save the private text or QR code. On another device,
choose **Recover my existing profile** from the welcome screen. Recovery restores the same member,
chores and balance, signs out other devices, and consumes the key. Create another key on the recovered
device. Creating a new key replaces the previous one; Disable my recovery key revokes it. Keep keys
private. The server stores only a SHA-256 hash; a lost recovery response can be retried with the same
request identifier. Native retry secrets use SecureStore; web recovery attempts use sessionStorage.

The Home bell and Apartment reminder settings control notifications and a preferred time (8 am/6 pm).
Notifications start disabled and permission is requested only when enabling them. Native reminders
are scheduled locally for known tasks, including upcoming rotation turns. The app checks for shared
updates when foregrounded, every minute, and after confirmed writes; it projects the next 30 days.
Chores get a pre-turn reminder and daily follow-ups for unfinished work; roommate nudges are
delivered once per reminder. Receipts get one selection reminder. Completed chores, finalized receipts,
and stopped repeats are reconciled against the local schedule. Tapping a reminder opens its screen.
Browser preview shows upcoming tasks and accurately marks device notifications unavailable.
These are local notifications, not server push: roommates’ new changes require opening Roomie to sync.

After pulling this update, run `npm ci` in mobile and `npm run migrate` in backend. Rebuild the native
app for notifications, the native date picker and AsyncStorage: `npx expo prebuild --platform android`
then `npm run android`. An old installed debug binary cannot load the new native modules.

### Enable photo receipt reading

In `backend/.env`, add `OPENAI_API_KEY` and optionally `RECEIPT_MODEL=gpt-4.1-mini`, then restart
the API. Keep the key on the server; never use an `EXPO_PUBLIC_` key. With no key configured,
receipt entry and shared item splitting still work. The scan flow explains that the photo is sent
to OpenAI. The Roomie backend does not store the photo. Scanning reads only items and prices, with no person
assignment. Mismatched receipt currency is rejected, and prices remain editable before sharing.

The camera uses the existing expo-camera dependency. Native camera capture and the updated
permission text still require a device build and physical-phone acceptance.

### Local database port

Docker now binds to `127.0.0.1:5433` by default to avoid a separate local PostgreSQL installation
on port 5432. The example `DATABASE_URL` matches this. Set `ROOMIE_DATABASE_PORT` before
`docker compose up -d` to use another port and update `backend/.env` to match. Existing volumes
are preserved; apply the new household tables with `npm run migrate` from `backend`.


## Prerequisites
VS Code, Node.js 22 or 24 LTS with npm, Git, Docker Desktop and a web browser.
Expo Go and a phone are optional for browser development; use a phone or emulator for native testing.
Use Android as the assessment target; test on iOS if available. Install a standalone Android APK
for final assessment; Expo Go alone is not the final installation package.

## Public browser app

Render deployment is prepared in [render.yaml](render.yaml) and the root Dockerfile. The production
image serves the web app and API together, initializes an empty hosted PostgreSQL database and
applies upgrades on startup. See [deployment instructions](docs/DEPLOYMENT.md) to connect the
private GitHub repository and launch the Blueprint. This setup requires a connected Render account;
pushing the code by itself does not create a public URL. Free PostgreSQL is a 30-day demo database.

## Android emulator development
Install Android Studio and its Android SDK, accept the SDK licenses, then start a virtual phone
from **Tools > Device Manager**. Keep the backend and PostgreSQL running using the setup below.
Each teammate installs the tools locally; the React Native source and lockfiles are shared through Git.

On macOS, from `mobile`, configure the terminal and build Roomie:
```sh
export ANDROID_HOME="$HOME/Library/Android/sdk"
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export JAVA_TOOL_OPTIONS="--enable-native-access=ALL-UNNAMED"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
adb devices
adb reverse tcp:3000 tcp:3000
npm run android
```
The API port above must match `backend/.env` and `EXPO_PUBLIC_API_URL` in `mobile/.env`.
This computer uses port **3001**, so its command is `adb reverse tcp:3001 tcp:3001`.
Port forwarding allows the app's `localhost` API URL to reach the backend on the computer.
Repeat it when you restart the emulator. The first build downloads SDK 36 and NDK 27.1.12297006
if missing, then compiles and installs the Roomie app. No Expo Go or QR code is required.

`npm run android` generates `mobile/android` if needed. Open that folder in Android Studio;
edit app screens under `mobile/src` in VS Code. Generated native folders stay out of Git.
If Gradle reports that it cannot start `node`, run `./android/gradlew --stop` from this
configured terminal and retry the build so Gradle starts with Node.js on its PATH.
The native-access setting above is needed with Android Studio's bundled Java 25 to prevent
Prefab configuration from failing on Java's native-library warning.

For subsequent screen changes, keep Metro running and use Fast Refresh. If Metro is already
running on port 8081, use `npm run android -- --no-bundler` to install and launch Roomie with it.
Forward Metro too with `adb reverse tcp:8081 tcp:8081` when it listens only on localhost.

If the emulator is slow, edit its device configuration in Android Studio's Device Manager:
use **4 CPU cores** and **Hardware/host graphics** in Additional Settings, then restart it.
On this Mac, automatic graphics selected software rendering and the virtual phone had only
one CPU core; host graphics was verified to use the Apple GPU. Stop idle build processes with
`./android/gradlew --stop` after compiling to free memory. The API 37 Play Store image still
allocates at least 4 GB of guest RAM, even when a lower memory value is requested.

## Local browser phone preview
All four teammates can clone the same repository and run the app locally. The browser preview
uses the same React Native screens in a phone-sized frame. No Expo account, Expo Go app,
QR code or internet tunnel is needed. Expo remains the project's development framework.

After cloning, open the Roomie folder in VS Code. From the project root:
```sh
docker compose up -d
cd backend
cp .env.example .env
npm ci
npm run migrate
npm run dev
```

In a second terminal, from the project root:
```sh
cd mobile
cp .env.example .env
npm ci
npm run preview
```

Open http://localhost:8081/preview.html. The app opens with **Add apartment** and **Join apartment**.
Choose **Add apartment**, then enter your name and an apartment name on the next app screen.
Dashboard shows your apartment and roommate count. In Apartment, you can find the invitation
QR code, manual invite code and roommate list. Keep both terminals running.
The full-window app is available at http://localhost:8081/.

If API port 3000 is occupied, choose a free `PORT` in `backend/.env` and use that same port
in `EXPO_PUBLIC_API_URL` in `mobile/.env`; restart both servers. If preview port 8081 is occupied,
run `npm run preview -- --port 8082` and open http://localhost:8082/preview.html instead.
Local `.env` files and `node_modules` are ignored by Git; each teammate creates their own `.env`.
Commit the source files and package lockfiles so everyone installs the same dependencies.

This browser preview validates screens and API calls. Native gestures, permissions and device
features still need a real phone or Android/iOS emulator before release.

### Test two roommates on one computer
1. In your normal browser, choose **Add apartment** in the app and create an apartment as Alex.
2. In Apartment, select and copy the invitation code.
3. Open an incognito/private browser window at http://localhost:8081/preview.html.
4. In the app, choose **Join apartment**, enter Sam and the code, then submit the form.
5. In the first window, open Apartment or press **Refresh roommates**. Both names should appear.
6. Reload each preview. Each browser profile should keep its own saved session.

Regular windows in the same browser profile share a session; use a private window or a different
browser for the second roommate. Native sessions use SecureStore; browser sessions use localStorage.
Sessions expire after 30 days. Signing out revokes that device's token and keeps its member entry.
Joining with an apartment invitation after signing out creates a new roommate entry. Use your
private recovery key to restore your existing identity; duplicate-member cleanup is not implemented. Protect the invitation code and use HTTPS
for a deployed API.

## Join an apartment with a QR code
1. The existing roommate opens **Apartment** and shows its QR code.
2. The new roommate opens **Join apartment > Scan apartment QR code**.
3. Allow camera access and point the camera at the QR code.
4. The scanner fills the invite code and closes. Enter your name, then tap **Join apartment**.

Scanning does not create a membership until the new roommate confirms Join apartment.
Camera access is requested only in the scanner. **Enter code instead** returns to the form and
preserves the entered name. The scanner stops the camera when it closes or the app goes into
the background. Camera failures or denied permission have a manual-entry fallback.

The QR encodes `roomie://join?inviteCode=ABC123DEF456` using the apartment's actual invite code.
Installed native apps also support this link, with the code prefilled on the Join screen.
Unrelated QR links and invalid parameters are rejected. The server still validates every join.
Both devices need a reachable instance of the same backend; scanning does not configure a server.

After pulling these camera/SVG dependencies, run `npm ci` in `mobile`. For an existing native
project, run `npx expo prebuild --platform android` and `npm run android` to rebuild the app.
JavaScript-only Fast Refresh cannot add new native modules to an already-installed binary.
Use a physical camera to finish device acceptance; the emulator's virtual camera does not see
the QR displayed on the same emulator. Two browser contexts with a synthetic QR camera feed
were used for the automated scan/join check.

## Shared shopping list
Open **Shopping**, enter an item name and tap **Add**. The Milk/Bread/Eggs suggestions fill
the input for you; tap Add to save. Tap an item's checkbox to mark it purchased. Open the
**Purchased** filter and tap its checked box to move it back to **To buy**. The trash icon
asks for confirmation before removing an item. Item rows show the roommate who added them.
Use **To buy**, **Purchased** or **All** and search by name to find items. The summary shows
remaining items and shopping progress; completed items remain available to reuse.
All roommates in the same apartment use the same saved list. Other apartments have separate lists.
The list refreshes when you return to Shopping. Pull down or tap the refresh icon at the top right to fetch updates
while staying on that screen. Writes require the backend; a failed write shows an error.

After pulling database changes, run `npm run migrate` from `backend` with PostgreSQL running.
This applies unapplied SQL upgrades and preserves existing apartments, members and sessions.
Run it after `npm ci` on a fresh clone too; Docker creates the foundation tables and the migration
adds Shopping. Restarting Docker alone does not apply upgrades to an existing volume.

## Setup on a physical phone
Extract this folder, then open Roomie with File > Open Folder in VS Code.
Terminal 1, from the project root:
```sh
docker compose up -d
cd backend
cp .env.example .env
npm ci
npm run migrate
npm run dev
```
On Windows PowerShell replace cp with Copy-Item if needed.
Visit http://localhost:3000/health and http://localhost:3000/health/database.
The database health route needs Docker running; /health only verifies the API process.
The SQL initialization runs only when a new database volume is created. Later schema changes
need migrations; restarting Docker does not rerun this file. Do not delete the volume to upgrade real data.

Terminal 2, from the project root:
```sh
cd mobile
npm ci
cp .env.example .env
npx expo start
```
Set EXPO_PUBLIC_API_URL in mobile/.env to http://YOUR_COMPUTER_LAN_IP:3000
before starting Expo (for example http://192.168.1.20:3000). Phone and computer must share Wi-Fi.
A phone's localhost points to the phone, not your computer. Android emulator can use
http://10.0.2.2:3000. Ensure your firewall permits port 3000 on your development LAN.
Scan the QR code using Expo Go, then create or join an apartment.
Dashboard, Shopping and Apartment are the available tabs.
The API URL is public configuration; never put credentials in EXPO_PUBLIC variables.
If Expo Go reports a version mismatch, follow Expo's mismatch guidance or create a matching
Android development build; do not arbitrarily edit React Native versions.

## Team repository
Repository: https://github.com/Showkiip/Roomie (private). The owner adds teammates as collaborators
in **Settings > Collaborators**. After accepting their invitation, teammates can clone it:
```sh
git clone https://github.com/Showkiip/Roomie.git
cd Roomie
```
Follow the local setup above, including `npm run migrate`. Each teammate creates their own
`.env` files and installs dependencies using the committed lockfiles. Use feature branches
and reviewed pull requests to combine work.

## Validation
```sh
cd mobile
npm run lint
npx tsc --noEmit
npm test
```
Backend integration tests (start PostgreSQL and configure `backend/.env` first):
```sh
cd backend
npm test
```
The mobile tests validate invite links and reject malformed or unrelated QR payloads.
The backend tests use a uniquely named temporary database schema and remove it afterwards. They cover
validation, create/join, hashed sessions, expiry, apartment isolation, transaction rollback,
API restart persistence, sign-out and invite-attempt rate limiting.
Backend: node --check src/server.js; health routes after installation/start.
Read docs/API_AND_DATA.md for acceptance tests before implementing household features.

## Standalone APK (Week 5)
An eas.json preview profile is included. From mobile:
```sh
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --platform android --profile preview
```
Requires an Expo account and build service access. Configure a reachable deployed HTTPS backend
and EXPO_PUBLIC_API_URL for the build; a LAN URL works only on that LAN. Keep backend available
through marking or supply reproducible local-server instructions with the final archive.
Test the downloaded APK on a clean device. The local Android workflow builds a debug APK that
requires Metro; a standalone assessment APK and a deployed backend still need to be prepared.

## First milestone
Create/join with saved sessions and server persistence is implemented and can be tested with two
independent browser profiles. Verify this flow on two physical phones before native acceptance.
Shared Shopping, Chores, Money, funds, receipt splitting and a household Noticeboard are implemented.
Events, weighted chore points, multiple shopping lists, reference photos, reports and private spending are implemented.
Server push, date-range absences and recurring bills remain future work. See [feature status](docs/FEATURE_STATUS.md).
See docs/SIX_WEEK_PLAN.md and docs/API_AND_DATA.md.

Official references checked 6 October 2026:
- https://docs.expo.dev/more/create-expo/
- https://docs.expo.dev/build-reference/apk/
- https://expressjs.com/en/guide/migrating-5/

Implementation references:
- [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/)
- [Expo Camera](https://docs.expo.dev/versions/v57.0.0/sdk/camera/)
- [OpenAI image input](https://developers.openai.com/api/docs/guides/images-vision)
- [OpenAI structured output](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)
