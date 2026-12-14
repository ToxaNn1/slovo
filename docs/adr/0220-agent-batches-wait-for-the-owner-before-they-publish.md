---
summary: An Агент's Batch is held, not published: its writes are checked and kept as drafts until the owner, in the Content queue's Batch window, publishes the ticked records (each through the ordinary save, a stale or now-refused one skipped and listed) and returns the rest to the Агент, or rejects the whole Batch; the owner may edit a draft there; admin saves still publish at once; Batches published before this keep «Позначити перевіреною» and «Відкотити пачку» (supersedes the agent part of 0090).
---

# Agent Batches wait for the owner before they publish

Owner decision of 2026-12-01: «зроби усе як на дошці». The admin board (`Контент - Шовк`, Черга контенту) draws each Batch as a card tagged «понад поріг» or «готова» with «Відхилити» and «Переглянути слова», and a Batch window: every record ticked or not, a read view with the old value struck through beside the new one, «Редагувати», «Не публікувати цей запис», «Вибрати всі / Зняти всі», and a footer «Відхилити все» / «Опублікувати вибрані · N» whose confirmation says the ticked records «зʼявляться в застосунку одразу» and the others «повернуться Агенту». ADR 0090 published an Агент's writes at once and reviewed them afterwards (its round 10); the owner now wants to see them first.

**An Агент's write is a draft.** `create`, `edit` and `retire` with an Агент token run the same checks as today, against the live content with the Batch's earlier drafts applied, and keep the result as a draft of the Batch, one per record (a later write of the same record in the Batch replaces its draft). A new record gets its id at once, so later drafts can name it. Nothing reaches the app, the site or the content version; the answer says the write is held. Flags still act at once: they change no content.

**The owner publishes the ticked records.** «Опублікувати вибрані» publishes each ticked draft in the Batch's order through the ordinary save of ADR 0090 (checks, record version, content version, Action log row with the Агент as author). A draft whose record changed since it was written, or which the checks now refuse (it named a record left unticked, say), is skipped and listed. The unticked drafts go back to the Агент: the Batch is closed, and the Action log row lists what was published, skipped and returned. «Відхилити все» returns every draft. A returned draft stays readable through the admin API for the Агент to redo.

**The owner may edit a draft.** «Редагувати» in the Batch window changes the draft, checked the same way, still unpublished.

**What the window shows.** Per draft: its label, a short line (Definition, meaning, Correction or the like), new or changed, and for a changed record the live fields beside the draft's. A Batch whose drafts exceed the alert limit of ADR 0090 (200) is «понад поріг» and fires the alert; any other is «готова».

**Admin saves still publish at once**, as does everything outside an Агент token (editor, imports, the quote check).

**Batches published before this change** keep their ADR 0090 actions, «Позначити перевіреною» and «Відкотити пачку», until reviewed; the queue shows them as before.

**Testing.** Backend through the admin API: an Агент write leaves the content version and the live record unchanged; publishing ticked drafts publishes only those, skips a stale or refused one and returns the rest; rejecting returns all; editing a draft re-checks it; an admin save still publishes. CLI through its seam: a held write is reported as held. Admin through the screen with the mock API.

## Consequences

- CONTEXT.md: Batch and Content queue are rewritten; Draft is added.
- A content wave's records reach readers only after the owner's pick, a second look after the «БУЛО / СТАЛО» yes of ADR 0146, which still holds.

## Considered Options

- **Keep publishing at once and roll the unticked records back**: rejected by the owner (01.12). Records the owner has not looked at would be live in the meantime.
- **Hold the whole Batch and publish or reject it whole**: rejected; the board picks record by record.
