# Fair apartment chores

Roomie keeps the household plan in a table, while each repeating turn has its own
completion status, comments and history. New plans default to **Rotate fairly**,
weekly, with all currently loaded roommates selected. Automatic assignment needs
no AI key.

The compact form uses **Chores → People → Repeat**. Assignment options and checklists are optional. Workload estimates stay out of the form. Same-name profiles have distinct labels (for example Ali · 1 and Ali (you)); profiles are not merged automatically.

## Create a plan once

1. Open Chores or Home > **Add chores**. Choose kitchen, bathroom, trash, floors,
   living room, hallway, or your own task.
2. Select participating roommates. Choose **Take turns** so each repeat passes
   the job to the next roommate, or **Same person** for fixed responsibility.
3. Review the **First → next turn** preview. Initial assignments are automatically
   balanced using estimated effort load, including existing responsibilities.
4. Optionally open **Assignment options**. Choose **My order** to start
   chores with the first, second, etc. roommate in the displayed list. Use up/down
   controls to reorder participants. Automatic balancing also follows this cycle,
   but chooses the starting person from current estimated loads.
5. Give each chore 1–10 effort points if desired. Every chore starts at 1; heavier
   jobs can have more points. Previewed loads update when participants, order,
   mode or points change.
6. Choose once, daily, weekly, fortnightly or monthly, a first due date, and an
   optional checklist. Review and save the entire plan.

For example, with Alex, Sam and Lee, kitchen can go Alex → Sam → Lee → Alex.
Bathroom can start with Sam, then Lee, then Alex. Each chore reaches every
selected roommate once per full cycle. Monthly dates preserve the original day:
31 January → 28/29 February → 31 March.

Rotation follows scheduled dates, not completion order. Finishing late, reopening,
refreshing the app or skipping a deleted turn does not reshuffle other turns.
A one-time task has no subsequent turn. The next repeat is visible immediately under **Next repeats** on Home and Chores.
Its actionable turn appears when the due date arrives and the app syncs; marking a turn done does not bring its next date forward.
New plans can include all current roommates with **Select all**.

## Add and assign a chore yourself

The chore list and **Assign** share chores out automatically and rotate them by date.
**+ Add a chore yourself** on Chores is the manual alternative: you write the chore,
tap the roommates who do it, and pick its day from a month calendar.

Choose **Just once** and everyone tapped shares that single chore. Choose **Moves to
the next roommate** and the turn passes along the roommates in the order you tapped
them, shown as numbered badges. The gap between turns is 1 day, 1 week, 2 weeks or
4 weeks.

A handover turn is created **only when the current one is ticked done**, unlike the
date-based repeats above. Nothing appears for the next roommate while the current
turn is still open, so a manually assigned chore cannot pile up twice. Reopening a
finished turn takes the follow-up back, and completing it again hands it on exactly
once: a unique index on the originating turn prevents a duplicate. A turn finished
late dates the next one from the day it was actually done, never in the past.

### One chore, one day

A chore can only go on a day it is free. If "Clean kitchen" is already on 1 December
for one roommate, that day is crossed out in the calendar and the next roommate must
be given a different date. Naming a chore reveals the days it already occupies, and
the chosen day falls back to the first free one. The server enforces the same rule
and answers 409 for a taken day, so two roommates adding at once cannot collide.
Deleting a turn frees its day again. Days are only taken for the same chore name:
different chores can share a day.

A handover also skips to the first free day. With a weekly gap, if the day one week
on is already taken by that chore, the next roommate's turn moves to the first later
day that is free.

## When a roommate joins later

On Chores, the creator sees **New roommates joined** for existing recurring plans
that predate the new member. Choose one of these options:

- **Add to automatic rotation:** review the future dates, participants and order,
  then **Confirm future rotation**. Only the creator's rotating plans change.
  Existing upcoming order is preserved and new roommates are appended to that cycle.
- **Assign manually:** choose a plan, select its future participants and order,
  then **Save future assignments**, or choose **Add a new chore**. Fixed/shared
  plans require an explicit manual change before they become rotating plans.

Both paths keep current, overdue and completed turns assigned as before. Changes
begin strictly after today and the last already-created occurrence, so a first turn
scheduled in the future also stays assigned. Monthly schedules keep their original
day, including end-of-month handling. Current temporary covers remain unchanged.
Only the creator can change their plans; other creators manage their own plans.
The automatic preview expires if a roommate, plan or relevant date changes. Retry
confirmation safely if a connection drops; the same update is applied only once.

## How automatic balancing and points work

Initial assignments go to the selected roommate with the lowest estimated effort
load, then fewer responsibilities, then selection order. Each active series counts
once, regardless of how many overdue turns have been generated. Its effort points
are divided among its participating roommates for this estimate. Open, nondeleted
one-time chores use regular owners. New tasks add their points to the proposed
first owner. Temporary cover does not rewrite the regular estimate.

This is a starting-load heuristic, not measured time, a frequency-normalized weekly
score, or a guarantee of identical effort every week. A full rotation shares each
job across its participants. Different participant subsets, frequencies, points
and temporary covers can still produce unequal work in a particular period.

**More options > Everyone’s contribution** shows completed turns and effort points during the
last 30 calendar days. Credit is shared between that turn’s actual assignees,
including substitutes; an unassigned turn credits its recorded completer. Reopening
or deleting removes its current credit. Completed history retains its recorded
points when the regular plan changes. Legacy completions without a recorded time
are not invented in the scorecard.

If the workload changes after preview, saving returns a conflict and adds nothing.
Tap **Refresh assignments**, review the latest plan, then save. Interrupted plan
saves can be confirmed safely without creating duplicates. Closing an unsaved form
keeps its draft; **Discard this draft** clears it.

## Chore calendar

Open the calendar from Home’s calendar button or Chores > **Open calendar**.
Dates show roommate names: red for overdue, amber for today, blue for upcoming,
and green for done. Tap a date to see its chores and full names. Open an existing
chore to finish it or view its details. Future recurring turns show the saved
rotation without creating tasks early. **My chores** filters the calendar to you.

## Finish your chores

Chores opens on **My chores**, showing unfinished turns assigned to you and any unassigned chores. Tap **Mark [chore] done** directly from a card, or open it for cover, editing, comments and completion history. Each recurring card and its details show the next scheduled roommate and date. Completion keeps the recurring schedule unchanged. **All chores** opens the saved household schedules.

## View saved schedules

**All chores** shows one row per recurring chore or one-time task, including done
work, grouped under Daily, Weekly, Every 2 weeks, Monthly, One time and Stopped.
Each row shows the chore, current assignees, status/date and next scheduled date.
Temporary cover identifies the original roommate. Tap a row for its details or
the creator's **Change** action to edit its saved schedule directly.

When multiple turns remain unfinished, the earliest is shown with their count.
Finishing it reveals the next unfinished turn. **My chores**, **Done**, and
**View every turn & unfinished history** provide personal and historical views.
The next-turn preview follows the saved regular schedule; temporary cover already
arranged on another occurrence is visible by opening that actual occurrence.

The header **Refresh chores** icon reloads chores and roommates without changing
the selected view, assignments or completion. **Recently deleted chores** is a
separate labeled button at the bottom of the board. That view has a **Back to
household chores** button; opening it does not delete anything.

## Change participants, order or assignment rule

The creator opens **All chores > Change**, or a chore > **Change schedule or roommates**. Fixed, rotating and together
plans can be changed. Choose the rule, participating roommates, order, title,
checklist and effort points. **Include all roommates** helps add newly joined people.

For rotation, the first displayed roommate owns the selected turn; the editor
starts the order from that turn’s regular owner so a title-only edit does not reset
its cycle. The server reanchors future rotation even when the participant count
changes. Changes apply to unfinished turns from the selected date onward and
future turns. Completed history and existing temporary covers stay intact.
To change recurrence, choose Daily, Weekly, Every 2 weeks or Monthly and the
**Next schedule date**. Save changes to update the schedule, Calendar and reminders.
The date must be after today and all existing turns, within one year. Existing
turns keep their dates, assignments, cover and completion. New turns start on the
chosen date with the first selected roommate, then follow the saved rule. Monthly
plans keep the new day-of-month anchor through short months and leap years.
Changing only participants or title leaves recurrence unchanged. Stopped plans
can still have individual turns edited; stopping itself remains in chore options.
Version checks reject stale edits instead of overwriting another saved change.

## Cover a sick or absent roommate

The creator opens an unfinished turn > **Cover this turn · sick or away**.
Untick the unavailable roommate, select substitutes and give a short reason.
Sick/away shortcuts are provided. Everyone sees the actual assignment and reason.
Only that occurrence changes. The next turn keeps its place in the saved cycle;
a cover does not make the regular next person lose their turn. **Return to regular
roommate** ends cover early for the chosen occurrence.

## Complete, discuss and recover

Assigned roommates and the creator can mark done or reopen. Completion notes are
optional. Any roommate in the same apartment can comment, including after completion,
or remind another assignee about unfinished work. For example, “The kitchen sink
still needs a wipe.” Completion author/time and activity remain visible.

Only creators edit, delete, restore or stop repeating. Deleted turns move to
**Recently deleted**, retaining comments and completion history. Other turns keep
running. Stopping repeats also hides already-generated future unfinished turns;
restoring a deleted turn does not restart the schedule.

Apartment > **Manage my recovery key** preserves the same profile and creator
permissions across devices. Joining again with an apartment invitation creates a
new identity and does not transfer ownership.

## Reminders and sync

Manual nudges appear in activity and the assignees’ notification inbox, at most once per chore
per 24 hours. Automatic reminders are opt-in under **Home > Set reminders**, the Calendar bell,
or **Notifications > Reminder settings**. Choose 8 am or
6 pm for alerts the day before, on the due date, and three daily overdue follow-ups,
extended on later foreground syncs. Alerts use
the actual assignment and saved future cycle. Tapping a chore notification opens
that due date in Calendar. Completed, reassigned and deleted chores leave your
reminder plan on the next sync.

Native notifications are local, not server push. Opening the app is needed to learn
new roommate updates or cancel stale scheduled alerts. Active screens refresh on
focus, pull-to-refresh and every 10 seconds. No background server-push service is
configured. Supported desktop browsers can display opt-in notification alerts while
Roomie remains open, including a background tab; browser timers may be delayed by
the browser. Closing the tab stops browser scheduling. The notification inbox and
reminder preview remain usable without notification permission. The mobile app
schedules phone notifications after permission is granted. Changing time or
disabling reminders does not require a new permission prompt.

The Home bell opens **Notifications**: overdue, today and tomorrow chores,
roommate nudges and receipt selections that need your attention. Opening a chore
reminder goes to that date in Calendar; receipt reminders open Receipts. Completed
chores and finalized receipts disappear after refresh. The Home badge counts these
pending reminders, rather than unread message history.

Use **Test notification** in reminder settings to check device/browser permission.
Phone tests are scheduled five seconds later; browser tests display immediately.
Tapping an alert closes an open sheet before showing the destination, deferring
the sheet close if a save is still running. Physical-phone delivery should be
checked with this button on the target device; automated checks cover planning,
scheduling/cancellation, permission failures, click routing and the inbox.

## Upgrade and checks

Run `npm run migrate` in backend with PostgreSQL running. Migrations 008 and 009
preserve existing plans, add original-owner snapshots, fixed mode, rotation offsets
and effort points. Previously saved fixed plans stay fixed; the creator can convert
them to rotation. No new native dependency is required.

Integration checks cover full cycles, custom order, changed roster sizes, fixed-to-
rotating conversion, points, covers, completion, apartment isolation, creator controls,
concurrent saves and recovery. Mobile checks cover table grouping, cover detection,
editing later turns and notification planning. Run lint and TypeScript before merging.
