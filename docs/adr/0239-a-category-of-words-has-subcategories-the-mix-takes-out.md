---
summary: Accepted 25.12.2026. A Category of Words may have Subcategories, an ordered list in the Edition config; a Word names at most one of its own Category's in `subcategoryId`. The Mix keeps only the Subcategories taken out, as records beside the Categories', so an app or a sync before them reads the Mix as ever. A Patch carries Categories without their Subcategories.
---

# A Category of Words has Subcategories, and the Mix keeps those taken out

Status: **accepted** by the owner on 25.12.2026 (two levels, tiles that open a screen of their own).

**Why.** Some Categories of Words hold hundreds of Words, too many for one list, and a reader who wants only a part of one could only take all of it or none.

## Decision

**Content.**

- A Category of Words in the Edition config has optional `subcategories`, each an id and a display name, in the order the app shows them. Like the Categories they are config, not content records (ADR 0090). Categories of Corrections have none.
- A Word has an optional `subcategoryId`. The content rule `subcategory` refuses an id that is not of the Word's own Category; no id is valid, so Words are sorted one by one.
- Two levels only: a Subcategory has no Subcategories.

**The Mix.**

- The records of the Categories stay as they are. A Subcategory taken out of a Category in the Mix is one more record, `mix.subcategories.<Category id>.<Subcategory id>`: `false`, and none once it is back in. So a new Subcategory is in wherever its Category is.
- A Word is out when its Subcategory is. A Word without one follows its Category.
- A Subcategory put in a Category outside the Mix brings the Category in with its others out. The last one taken out takes the Category out, and is refused when that Category is the last in the Mix. The Category's own button, or «Усі», takes in or out all of it and clears its records.
- The Feed, notifications, widgets and Games read this through the Core's one rule of Eligible Entries; no screen filters by itself.
- The Feature Switch `subcategories` off gives the screens and the Mix of before; the records stay for when it is on again.

## Older apps, the backend and sync

- **An app before Subcategories** reads a Word with the new field, in a snapshot and in a Patch, and drops it (outputs are open to later fields, ADR 0031); checked with the contracts of app 1.0.1. A Patch's Categories are strict, so the backend sends them without their Subcategories, which the app has from its own config.
- **A backend before Subcategories** refuses a saved Word with the field. Deploy the backend before any Word gets a `subcategoryId`.
- **A Language Pack before them** has no `subcategory_id` column: the app does not open it and takes its bundled pack, as with every new column.
- **Sync** carries the records as it does any other (ADR 0041). An older app keeps them unread and shows the whole Category in.
- Two devices that between them take out every Subcategory of a Category leave it in the Mix with none in, a state no tap makes. It is read as the whole Category in, so the Mix is never empty by a merge.

## Considered

- **A record per Subcategory in the Mix**, the Category in when any is: an older app would lose the Categories the reader chose, and each new Subcategory would need a record.
- **Subcategories as Categories of their own**: it would break the Category ids kept in every reader's Mix and the «last Category» rule, and the grid would grow threefold.
- **Several Subcategories per Word**: a Word would be both in and out of the Mix.
