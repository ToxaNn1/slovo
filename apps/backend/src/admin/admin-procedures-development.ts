import type { Actor, DevelopmentOverview, OwnerCheck, OwnerChecks } from '@slovo/server-core';

import { actorOf } from './admission';
import { adminImplementer } from './admin-procedures-parts';

/** Who changed something, as the admin shows it. */
function actorName(who: Actor): string {
  switch (who.kind) {
    case 'admin-user':
      return who.email;
    case 'agent':
      return who.name;
    case 'command':
      return who.command;
  }
}

function ownerCheckView(check: OwnerCheck) {
  return {
    id: check.id,
    version: check.version,
    text: check.text,
    addedBy: actorName(check.addedBy),
    addedAt: check.addedAt.toISOString(),
    ticked:
      check.ticked === null
        ? null
        : { at: check.ticked.at.toISOString(), by: actorName(check.ticked.by) },
  };
}

/** Розробка: the overview of the versions' work and the Owner checks. */
export function developmentProcedures({
  development,
  ownerChecks,
}: {
  readonly development: DevelopmentOverview;
  readonly ownerChecks: OwnerChecks;
}) {
  const os = adminImplementer();
  return {
    development: os.development.handler(async () => {
      return development.overview();
    }),

    ownerChecks: os.ownerChecks.handler(async ({ input }) => {
      const checks = await ownerChecks.list(input.version);
      const open: Record<string, number> = {};
      for (const check of checks) {
        open[check.version] = (open[check.version] ?? 0) + (check.ticked === null ? 1 : 0);
      }
      return { checks: checks.map(ownerCheckView), open };
    }),

    tickOwnerCheck: os.tickOwnerCheck.handler(async ({ context, input, errors }) => {
      if ((await ownerChecks.tick(input.id, actorOf(context.caller))) === 'unknown') {
        throw errors.NOT_FOUND();
      }
      const check = (await ownerChecks.list()).find(({ id }) => id === input.id);
      if (!check) throw errors.NOT_FOUND();
      return { check: ownerCheckView(check) };
    }),

    addOwnerCheck: os.addOwnerCheck.handler(async ({ context, input }) => {
      const check = await ownerChecks.add(input.version, input.text, actorOf(context.caller));
      return { check: ownerCheckView(check) };
    }),
  };
}
