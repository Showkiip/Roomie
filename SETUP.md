# Run Roomie locally

This guide is for teammates setting up a fresh clone and returning to the project
later. Start with the browser preview: it runs the app's screens on your computer
without Android Studio, a phone, or an Expo account.

Roomie has three parts. Keep all three running while using the app:

| Part | Location | Default local address |
| --- | --- | --- |
| PostgreSQL database | Docker Compose at the project root | `127.0.0.1:5433` |
| Backend API | `backend/` | `http://localhost:3000` |
| App development server | `mobile/` | `http://localhost:8081` |

## 1. Install the tools

- Node.js **22.13 or newer in the 22.x series**, or **24.3 or newer in the 24.x series**, with npm. These versions satisfy the committed React Native/Metro requirements.
- Git.
- Docker Desktop. Open it and wait for its engine to start.
- A browser and an editor such as VS Code.

Check your installation in a terminal:

```sh
node --version
npm --version
git --version
docker compose version
```

## 2. Get the project

Accept your invitation to the private GitHub repository first, then run:

```sh
git clone https://github.com/Showkiip/Roomie.git
cd Roomie
```

If you already have the project, open your existing `Roomie` folder instead.
Run the following setup commands in the VS Code terminal, or another terminal
opened in that folder. Paths containing spaces should be wrapped in quotes.

## 3. Start the database and backend — terminal 1

From the **Roomie root folder**:

```sh
docker compose up -d --wait
cd backend
cp .env.example .env
npm ci
npm run migrate
npm run dev
```

**Copy `.env.example` only on first setup, when `.env` does not already exist.**
Keep your existing settings on later runs. In Windows PowerShell, you can use
`Copy-Item .env.example .env` instead of `cp .env.example .env`.

The example `backend/.env` includes:

```dotenv
PORT=3000
DATABASE_URL=postgresql://roomie:roomie_local@localhost:5433/roomie
OPENAI_API_KEY=
RECEIPT_MODEL=gpt-4.1-mini
```

Leave `OPENAI_API_KEY` empty for normal manual development. AI chore planning
uses it; receipt reading can use Gemini or OpenAI (see [Receipts](docs/RECEIPTS.md)).
Manual receipt entry and splitting work without keys. Keep any real API key in
`backend/.env`, never in a mobile `EXPO_PUBLIC_` variable or a Git commit.

`npm run migrate` creates or upgrades the tables without clearing existing data.
Wait for the API to report that it is listening, and keep this terminal running.
Check both URLs in your browser:

- <http://localhost:3000/health> checks the API process.
- <http://localhost:3000/health/database> checks its database connection.

## 4. Start the app — terminal 2

Open a **second terminal at the Roomie root folder**:

```sh
cd mobile
cp .env.example .env
npm ci
npm run preview
```

Again, skip the copy command if `mobile/.env` already exists. Its default is:

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:3000
```

Open **<http://localhost:8081/preview.html>** for the phone-sized preview, or
<http://localhost:8081/> for the full-window app. Keep this terminal running too.
If Expo selects a different port, use the port printed in its terminal.

Dependencies are installed separately in `backend` and `mobile`; there is no
root-level `npm install` or `npm start` command.

## 5. Try the app with two roommates

The app now starts with chores: Home shows your next tasks, while Chores shows
the apartment's shared plan. See [the chore workflow guide](docs/CHORE_WORKFLOW.md)
for assignment, comments, reminders and restoring a deleted chore.

1. In the preview, choose **Add apartment** and enter your name and an apartment name.
2. Open **Apartment** and copy its invitation code.
3. Open the same preview URL in a private/incognito window or a different browser.
4. Choose **Join apartment**, enter another name and the invitation code.
5. Try adding a shopping item and checking it from the other roommate's window.

Regular windows in the same browser profile share the saved login. A private
window provides a separate session. Each teammate's local database is independent;
to join the same apartment from different devices, all devices must use the same
running backend and database.

## Run it again after first setup

Start Docker Desktop. In terminal 1, from the Roomie root:

```sh
docker compose up -d --wait
cd backend
npm run migrate
npm run dev
```

In terminal 2, from the Roomie root:

```sh
cd mobile
npm run preview
```

After pulling teammates' updates, run `npm ci` in both `backend` and `mobile`
before starting the servers, then run the backend migrations. Do not copy over
your existing `.env` files. Native dependency changes also require rebuilding
the Android/iOS app if you use a native build.

## Stop the project

Press **Ctrl+C** in each server terminal. From the Roomie root, stop the database:

```sh
docker compose stop
```

The database data stays in its Docker volume for the next run. Avoid
`docker compose down -v`: it deletes that volume and your local apartment data.

## Common setup problems

| Problem | What to do |
| --- | --- |
| Docker cannot connect to its engine | Open Docker Desktop, wait until it is ready, then retry `docker compose up -d --wait`. |
| Database is unhealthy or migrations cannot connect | From the root, run `docker compose ps` and `docker compose logs database`. Check that `DATABASE_URL` matches the credentials and port in `compose.yaml`. |
| API port 3000 is busy | Set `PORT=3001` in `backend/.env` and `EXPO_PUBLIC_API_URL=http://localhost:3001` in `mobile/.env`. Restart both servers and use port 3001 for the health URLs. Any available port works if both settings match. |
| Browser says Roomie cannot be reached | Check both health URLs, confirm the two API port settings match, and restart the app server after changing `mobile/.env`. |
| App port 8081 is busy | From `mobile`, run `npm run preview -- --port 8082`, then open `http://localhost:8082/preview.html`. |
| Database port 5433 is busy | Set `ROOMIE_DATABASE_PORT=5434` in your terminal before starting Compose and change the port in `backend/.env`'s `DATABASE_URL` to `5434`. In macOS/Linux use `export ROOMIE_DATABASE_PORT=5434`; in PowerShell use `$env:ROOMIE_DATABASE_PORT="5434"`. Keep using this setting on later Compose runs. |
| Missing tables after pulling changes | With Docker running, run `npm run migrate` from `backend`, then restart the backend. |
| npm reports an unsupported Node version | Check `node --version` against step 1. After switching Node versions, run `npm ci` in both project folders. |

The existing local configuration on the original development computer uses API
port **3001** in both `.env` files. Fresh clones use **3000** from the examples.
Keep working local settings rather than replacing them to match this guide.

## Android or physical-phone development

### Android emulator on macOS

1. Open Android Studio, go to **Tools > Device Manager**, and start your emulator.
   Wait until its Android home screen appears.
2. Start Docker Desktop, then start the database and backend using terminal 1
   in step 3 above (or the shorter commands under **Run it again after first setup**).
3. Instead of the browser-preview commands, open terminal 2 at the Roomie root
   and run:

```sh
cd mobile
export ANDROID_HOME="$HOME/Library/Android/sdk"
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export JAVA_TOOL_OPTIONS="--enable-native-access=ALL-UNNAMED"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
npm ci
adb devices
adb reverse tcp:3001 tcp:3001
adb reverse tcp:8081 tcp:8081
npm run android
```

These paths assume the default macOS Android Studio and SDK installations.
`adb devices` should list your emulator with status `device`. The API forwarding
command above matches the original development computer's **3001** configuration.
For a fresh clone using port **3000**, use `adb reverse tcp:3000 tcp:3000` instead.
Keep `PORT` in `backend/.env` and the port in `mobile/.env`'s
`EXPO_PUBLIC_API_URL=http://localhost:3001` consistent.

`npm run android` builds, installs, and opens Roomie in the emulator. The first
build may take several minutes and download missing Android build tools. Keep
Metro running in this terminal for screen updates. If Metro is already running
on port 8081, use `npm run android -- --no-bundler`. Repeat the `adb reverse`
commands after restarting the emulator. Rebuild with `npm run android` after
native dependency changes; normal screen edits use Fast Refresh.

See [the Android section in README.md](README.md#android-emulator-development)
for Gradle troubleshooting and emulator performance settings.

If Roomie opens but cannot connect, run `adb reverse --list` in the configured
terminal. With API port 3001, it must show both `tcp:3001 tcp:3001` and
`tcp:8081 tcp:8081`. If either is missing, repeat its `adb reverse` command and
reopen Roomie. Check `http://localhost:3001/health/database` on the computer too.
Use port 3000 instead when your `.env` files use the default API port.

If the emulator display is completely black, click the emulator's power button
to wake it, or run `adb shell input keyevent KEYCODE_WAKEUP`. A sleeping emulator
can keep Roomie running while showing a black screen.

### Physical phone

A physical phone must reach the computer running the API. Set
`EXPO_PUBLIC_API_URL` to `http://YOUR_COMPUTER_LAN_IP:3000` (or your chosen API
port), restart the app server, and keep both devices on the same Wi-Fi. Check the
API health URL from the phone's browser. The phone's `localhost` refers to the
phone itself. Use a native build for testing device features; the browser preview
does not verify native camera permissions or local notifications.

## Optional development checks

To enable receipt reading and chore planning, see [AI setup and feature notes](docs/FLATASTIC_COMPARISON_AND_AI.md#enable-the-real-ai-connection).
Without an AI key, automatic chore balancing/rotation, custom plans, effort points,
shopping lists/photos, Noticeboard replies, household plans, reports, private spending
and exact receipt splitting all work. Only AI reading/planning needs the key.

For a teammate-friendly feature tour and remaining gaps, see [Feature status](docs/FEATURE_STATUS.md)
and [Chore workflow](docs/CHORE_WORKFLOW.md). Run `npm run migrate` after pulling this update;
it preserves existing data and applies migrations through `011_photos_and_personal_expenses.sql`.

From `mobile`:

```sh
npm run lint
npx tsc --noEmit
npm test
```

From `backend`, with the database running and `.env` configured:

```sh
npm test
```

For deployment and standalone APK instructions, see [README.md](README.md) and
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Integrated Smart Receipt

The teammate receipt feature now runs inside this existing app. See
[Receipt workflow and AI setup](docs/RECEIPTS.md) for Gemini/OpenAI configuration,
gallery upload and Android rebuild instructions. Use `backend/` and `mobile/`;
no separate teammate API or database is needed.

## Hostinger deployment and remote-test APK

See [Hostinger and APK setup](docs/HOSTINGER_AND_APK.md) for the production upload
package and standalone APK build. Remote teammates need a deployed HTTPS backend
and PostgreSQL database; the normal local emulator APK contacts your computer.

For **free testing on an iPhone**, use [Expo Go setup](docs/FREE_IPHONE_TESTING.md)
and run `npm run preview:phone` from `mobile/`. On a Mac, double-click
`scripts/start-free-phone-preview.command` instead.

For a signed iPhone app with paid Apple membership, see [iPhone and TestFlight setup](docs/IOS_TESTING.md).
On the development Mac, open `scripts/start-ios-testflight.command` to complete
Apple signing and start the cloud build and submission.
