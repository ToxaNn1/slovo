# Handoff: ADR 0220 held Batches

**Goal** Implement ADR 0220 per the first brief (contract, backend, CLI, admin queue UI, CONTEXT.md, checks green, final empty `DONE|FAILED|STUCK` commit with English report). Branch `fix/admin-queue-inline-edit` only, no PR, never main.

**Done** (pushed, last SHA aa04376)
- Contract: write output = one object with `status: published|held` (a union breaks the /v1 check of ADR 0031; decision to report); openBatch `description`; QueueBatch `state/description/overLimit`; batchRecords `line/fields/outcome/before`; `publishBatch`, `rejectBatch`, `editDraft`; openapi regenerated; Action keys `content.batch.publish|reject` + admin texts.
- Backend: migration 0050_content_drafts (drafts table, batches.held/description); content-writes.ts: prepare/save split, holdDraft, publishBatch, rejectBatch, editDraft, lineOf. Test file `apps/backend/src/content/held-batches.test.ts` (not run yet).

**Open**
- `content-queue.ts`: batches() must read Drafts for held Batches (state, description, overLimit vs `ALERT_THRESHOLD_DEFAULTS.batchRecords`/owner threshold), batchRecords() → Drafts (line, fields, outcome, before = live fields) and old batches (outcome published, before = fieldsBefore).
- Wire procedures in `admin-procedures.ts` (+ openBatch description, editDraft REFUSED/NOT_FOUND) and `admission.ts` (PEOPLE write).
- Fix old backend tests relying on Агент publish (content-writes/queue/cli/review/patch/quote-check/recordings/collection-page/cron).
- CLI `tools/content`, admin UI + mocks, CONTEXT.md, content-wave.md, lint/typecheck/test.

**Next** 1) queue + wiring, run held-batches.test.ts. 2) old tests. 3) CLI, admin, docs, checks, DONE commit.

**Owner's permissions** Brief: "work and push ONLY there, never main, no PR"; commit conventional, push; finish with empty DONE/FAILED/STUCK commit. Report in Ukrainian to owner.

**Mode** Heavy. Postgres for tests: `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/pgslovo -o '-p 55432' start"` (user slovo, trust).
