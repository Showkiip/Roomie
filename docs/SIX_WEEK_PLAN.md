# Roomie: six-week delivery plan

**Scope update, 19 October 2026:** this is the original course planning baseline.
The user has since expanded the household workflow to fair recurring chores, AI,
noticeboard conversations, reference photos and private spending. See
[Feature status](FEATURE_STATUS.md) for current implementation and remaining work.
Planning window: 6 October–16 November 2026. Actual workshop dates take priority.

## Team and ownership
Course rule: three students. The supplied slides list four; obtain clarification and update slides.
Member A: mobile navigation, onboarding, Dashboard and Apartment.
Member B: API, PostgreSQL, session/membership checks and Money calculations.
Member C: Shopping, Chores, integration tests and delivery coordination.
All three review changes, document their features and attend every workshop.
Assign names together; these roles are a proposal, not recorded team decisions.

| Week | Dates | Work | Evidence needed to finish |
|---|---|---|---|
| 1 | Oct 6–12 | Install tools, shared Git repo, wireframes, schema, session design; implement create/join; platform and existing-app research | Two phones create/join the same apartment; five tabs work; first-workshop slides ready |
| 2 | Oct 13–19 | Shared Shopping and Chores; persistence; authenticated, apartment-scoped queries; loading/errors | Phone A adds milk and a chore; phone B sees updates; another apartment cannot access them |
| 3 | Oct 20–26 | Expenses, equal/custom splits, balance calculation, settlement records | Split totals and rounding verified; balances correct after settlement; integrated halfway demo |
| 4 | Oct 27–Nov 2 | Flexible contributions, events, announcements, roommates; dashboard aggregates | All five sections use real shared data; contribution totals independent from debts |
| 5 | Nov 3–9 | Sync on focus/pull refresh + lightweight polling, network failures, usability fixes; build first standalone APK | Installable APK tested on two Android devices; reconnect shows latest persisted data |
| 6 | Nov 10–16 | Feature freeze, regression checks, final APK, user guide, demo video, PDF documentation, final slides and ZIP | Fresh installation demonstrated by someone else; final archive checklist complete |

## Weekly routine
Start of week: agree small Git issues and acceptance criteria (30 minutes).
Midweek: merge small reviewed branches; demo integrated work (20 minutes).
End of week: test on two devices, record progress/screenshots and risks (45 minutes).
Keep main runnable. Every feature PR includes UI, API, database changes and documentation when needed.
Do not wait until Week 6 to start the guide or APK build.

## Scope and fallback
Core delivery: create/join, five tabs, equal expenses, Shopping, assigned Chores and member list.
Planned additions: custom splits, flexible contributions, events and announcements.
If behind: keep these additions simple forms/lists; use an event list rather than a calendar grid.
No payments, receipt scanning, AI, chat, recurring tasks or push notifications in this six-week version.

## Workshop preparation
Workshop 1: problem, target users, concrete use case, novelty hypothesis, competitor comparison,
platform choice, five-screen wireframes, architecture, roles and weekly milestones.
Compare Roomie against existing household and expense apps; do not claim the combination is novel without evidence.
Workshop 2: live integrated core flow, completed versus planned features, architecture changes, risks and remaining tasks.
Workshop 3: standalone app demonstration, results, limitations, lessons and delivery instructions.
All members attend. Upload PPTX/PDF by 09:00 on the actual workshop day.

## Final archive
TAM-prj-Roomie.zip must contain exactly one top-level directory:
TAM-prj-Roomie/
- source/mobile/ and source/backend/ (include lockfiles, exclude node_modules and secrets)
- source/compose.yaml and database initialization/migrations
- installation/Roomie.apk
- guide/USER_GUIDE.pdf
- documentation/Roomie_Documentation.pdf
- video/Roomie_Demo.mp4
- slides/ (workshop PDFs or PPTX)
- README.md (setup, tested devices and backend availability)

The supplied presentation is a Roomie slide deck, not an identifiable documentation template.
Use the official course documentation template when it is provided; do not submit these notes as the final PDF.
Host the final ZIP in a reliable cloud folder and send its download URL to the professor.
