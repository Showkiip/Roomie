# Shopping together

1. Open **Shopping > Add an item**. Enter a name and, optionally, a quantity.
2. Choose **High** (buy first), **Normal** (for this trip), or **Low** (can wait).
   Normal is selected by default. Save the item so everyone in the apartment can see it.
3. At the shop, open **To buy**. Items are grouped high priority first, then normal and low.
4. Tap **Bought** after picking up an item. It leaves To buy and appears in **Bought**,
   showing who confirmed it and when. Confirmation is shared with the apartment.
5. Tap **Buy again** on a bought item to put it back on To buy with the same priority.

The edit icon changes an item's priority, name or quantity. **Add extra details**
reveals optional notes and list selection. The camera icon manages reference photos.
**Search, filter & sort** can show only one priority or switch to alphabetical,
newest or custom order. **Clear filters** shows the whole selected list again.

Use the refresh icon or pull down to check for updates. Active screens also refresh
every ten seconds. Failed saves show an error and are not marked bought locally.
If another roommate changed the item first, refresh before trying again.

After shopping, **Open smart receipts** lets you share the grocery cost.
Confirming a purchase does not create an expense or transfer money.

Run `npm run migrate` in backend after pulling. Migration 012 preserves existing
items and bought states, gives existing items normal priority, and leaves historical
buyer/time empty when those details were never recorded.
