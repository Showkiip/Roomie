# Roomie

A shared-apartment app for TAM: chores, shopping and smart receipt splitting for roommates.
Built with Expo / React Native (`mobile/`) and a Node.js + Express API (`backend/`).

## Quick start (no Docker)

Needs only **Node.js 22.13+** and **Git**.

```sh
git clone https://github.com/Showkiip/Roomie.git
cd Roomie
npm run setup     # install backend + mobile dependencies
npm start         # API + built-in database + app preview
```

Open <http://localhost:8081/preview.html>. The backend ships its own PostgreSQL engine
(PGlite), stored in `backend/.data/`, so there is nothing else to install.
Full guide and troubleshooting: **[SETUP.md](SETUP.md)**.

## Smart AI receipt

Take or upload a receipt photo, choose who joined and who paid, and Roomie reads the
items and splits the cost. Turn it on with one server-side key in `backend/.env`:

```dotenv
GEMINI_API_KEY=...   # free tier: https://aistudio.google.com/apikey
# or OPENAI_API_KEY=...
```

Restart with `npm start`. Without a key, manual entry and splitting still work.
Photos are not stored. Details: [docs/RECEIPTS.md](docs/RECEIPTS.md).

## Features

- **Four main tabs:** Home, Chores, Shopping and Money. Join with a code or create an apartment with just your name.
- **Home:** roommates, invite code, your next chore, your balance and the shopping count.
- **Money:** balances with Pay / Got it, bill splitting by amount or scanned receipt, a Party food
  collection jar, and EUR, CZK or USD (changing it relabels amounts without converting them).
- **Live updates:** the main tabs refresh every 5 seconds and announce what roommates changed.
- **More tools:** tap the code on Home for the calendar, repeating chores, shopping lists, receipts,
  payment history, notifications, reminders and recovery.
- **Reminders:** use More tools > Reminders or the Calendar bell to choose 8 am or 6 pm. Chore alerts
  cover the day before, due day and overdue follow-ups, and open the relevant calendar date.
  More tools > Notifications opens your inbox. Phone alerts use the mobile app;
  supported browsers can show alerts while Roomie stays open. Use **Test notification** to check permission and delivery.
- **Add a chore yourself:** pick the roommates, pick the day from a calendar, and choose
  Just once or Moves to the next roommate. A handover turn appears only when the current one
  is ticked done, and one chore can only sit on a day it is free.
- **Chores:** recurring plans with fair rotation or fixed owners, effort points, sick/away cover,
  comments, nudges and a 30-day scorecard. Optional AI chore-plan drafts (OpenAI key).
  See [docs/CHORE_WORKFLOW.md](docs/CHORE_WORKFLOW.md).
- **Shopping:** shared lists with priorities, quantities, "Bought" confirmation and Buy again.
  See [docs/SHOPPING.md](docs/SHOPPING.md).
- **Receipts:** smart AI split, item-by-item claiming, balances and recorded payments.
- **Apartment:** invite code and QR join, roommates, reminder settings and a private recovery key.

Sessions are saved per device. Updates use polling, not push.
Money writes use retry identifiers, so a retried request is never recorded twice.

## Project layout

| Path | What |
| --- | --- |
| `backend/src` | Express API; `database.js` picks `DATABASE_URL` or the built-in database |
| `backend/sql` | Migrations, applied automatically on start |
| `mobile/src` | Expo Router screens, components and API client |
| `scripts/` | `npm start` launcher and Hostinger packaging |
| `docs/` | Feature, API and deployment notes |

## Team workflow

1. Pull: `git pull && npm run setup && npm start`.
2. Work on a branch, then open a pull request to `main`.
3. Before pushing, run `npm test` from the root (no database setup needed).
4. Never commit `.env` files or API keys.

## Phones, APK and hosting

- Same-Wi-Fi phone or emulator: [SETUP.md](SETUP.md#physical-phone-or-android-emulator).
- Free iPhone/Android test with Expo Go against the hosted backend: [docs/FREE_IPHONE_TESTING.md](docs/FREE_IPHONE_TESTING.md).
- Hostinger deployment and standalone APK: [docs/HOSTINGER_AND_APK.md](docs/HOSTINGER_AND_APK.md).
- Free Render hosting with an external PostgreSQL database: [docs/FREE_HOSTING.md](docs/FREE_HOSTING.md).
- iOS / TestFlight: [docs/IOS_TESTING.md](docs/IOS_TESTING.md).

## More docs

[API and data](docs/API_AND_DATA.md) · [Feature status](docs/FEATURE_STATUS.md) ·
[AI notes](docs/FLATASTIC_COMPARISON_AND_AI.md) · [Validation log](docs/VALIDATION.md) ·
[Six-week plan](docs/SIX_WEEK_PLAN.md)
