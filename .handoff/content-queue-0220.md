# Handoff: ADR 0220 held Batches

**Goal** ADR 0220 per the first brief. Branch `fix/admin-queue-inline-edit`, last SHA see `git log -1`.

**Done** (pushed) Contract+openapi; migration 0050; content-writes hold/publish/reject/editDraft; content-queue reads Drafts (state, description, overLimit by owner threshold, line, fields, outcome, before); procedures wired; `batchRecords` read(WRITERS) so the Агент reads returned Drafts (report it). Old tests use `publishedAtOnce` (test-support). CLI held line + `--description`. Backend 1064/1064, tools/content 75/75 green.

**Open**
- Admin: `src/mock/fixtures.ts` (WRITTEN `status`, QUEUE_BATCH state/description/overLimit, batchRecords fields, publishBatch/rejectBatch/editDraft), `src/mock/handlers.ts` queueHandlers, `src/components/content-queue/content-queue.tsx` per brief item 4; RecordForm (`content-editor/record-form.tsx`) needs a save override for editDraft. Test `src/content-queue.test.tsx` first. Old batches keep «Переглянуто»/«Відкотити пачку».
- CONTEXT.md (Batch, Content queue, Draft); `docs/agents/content-wave.md`.

**Next** 1) admin tests + screen. 2) docs. 3) lint/typecheck/test, delete `.handoff/`, empty DONE commit (English report), push; Ukrainian report.

**Owner's permissions** "work and push ONLY there, never main, no PR" (commit+push on this branch); "Finish with an empty commit whose subject starts DONE, FAILED or STUCK".

**Mode** Heavy. Postgres: `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/pgslovo -o '-p 55432 -k /tmp' start"` (else initdb -A trust, user+db slovo).
