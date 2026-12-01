# Handoff: ADR 0220 held Batches

**Goal** Implement ADR 0220 per the first brief (contract, backend, CLI, admin queue UI, CONTEXT.md, checks green, final empty `DONE|FAILED|STUCK` commit with English report). Branch `fix/admin-queue-inline-edit` only, no PR, never main. Delete `.handoff/` in the last code commit.

**Done** (pushed except this file)

- Contract, openapi, migration 0050, content-writes (holdDraft/publishBatch/rejectBatch/editDraft).
- content-queue.ts: batches() state/description/overLimit (limit = owner's `batchRecords` threshold, passed from admin-procedures), batchRecords() → Drafts (line, fields, outcome, before = live fields) or old batches (outcome published, before = fields before). review/rollback refuse held batches.
- Procedures wired; admission: publish/reject/editDraft PEOPLE, `batchRecords` read(WRITERS) so the Агент can read returned Drafts (decision for report).
- Old backend tests: helper `publishedAtOnce(database, openBatch())` in test-support marks a batch as pre-0220; content-cli tests go through held + owner publish. Backend 1064/1064 green.
- CLI tools/content: held line `<id> v<n> held batch <b>: waits for the owner in the Content queue`, `--description` on add/edit/retire. 75/75 green.

**Open**

- Admin `apps/admin`: fixtures (`src/mock/fixtures.ts`: WRITTEN needs `status`, QUEUE_BATCH state/description/overLimit, batchRecords new fields, publishBatch/rejectBatch/editDraft), handlers (`src/mock/handlers.ts` queueHandlers), screen `src/components/content-queue/content-queue.tsx` per brief item 4 (held card, Batch window read view, RecordForm editing the Draft: RecordForm in `content-editor/record-form.tsx` saves via adminApi.content.*, needs a save override prop for editDraft), test `src/content-queue.test.tsx`. Old published batches keep «Переглянуто»/«Відкотити пачку».
- CONTEXT.md (Batch, Content queue, Draft), `docs/agents/content-wave.md`.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`; DONE commit; Ukrainian report to owner.

**Next** 1) admin fixtures + tests first + screen. 2) docs. 3) checks, delete .handoff, DONE commit, push.

**Mode** Heavy. Postgres: `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/pgslovo -o '-p 55432 -k /tmp' start"`; if no cluster: initdb -A trust, create user slovo superuser, db slovo.
