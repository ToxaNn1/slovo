import type {
  EditionRegistry,
  EditionSwitches,
  SwitchRefusal,
  SwitchRefused,
} from '@slovo/server-core';

import { actorOf } from './admission';
import { adminImplementer } from './admin-procedures-parts';

/** The answer of a switch write, or the refusal by name the contract lists. */
function answered(
  result: EditionSwitches | SwitchRefused,
  errors: {
    BAD_REQUEST: (options: { data: { refusal: SwitchRefusal; feature: string } }) => Error;
  },
) {
  if (!result.ok) {
    throw errors.BAD_REQUEST({ data: { refusal: result.reason, feature: result.feature } });
  }
  return { states: result.states, rules: [...result.rules], minimums: result.minimums };
}

/** Свічі: an Edition's Feature Switches, its minimum versions and the Kill switch. */
export function switchesProcedures({ editions }: { readonly editions: EditionRegistry }) {
  const os = adminImplementer();
  return {
    switches: os.switches.handler(async ({ input, errors }) => {
      const switches = await editions.switches(input.editionId);
      if (!switches.ok) throw errors.NOT_FOUND();
      return { states: switches.states, rules: [...switches.rules], minimums: switches.minimums };
    }),

    setRules: os.setRules.handler(async ({ context, input, errors }) => {
      const result = await editions.setRules(input.editionId, input.feature, input.rules, {
        who: actorOf(context.caller),
        reason: input.reason,
      });
      return answered(result, errors);
    }),

    setMinimum: os.setMinimum.handler(async ({ context, input, errors }) => {
      const result = await editions.setMinimum(input.editionId, input.platform, input.minimum, {
        who: actorOf(context.caller),
        reason: input.reason,
      });
      return answered(result, errors);
    }),

    kill: os.kill.handler(async ({ context, input, errors }) => {
      const result = await editions.kill(input.feature, input.editionId, {
        who: actorOf(context.caller),
        reason: input.reason,
      });
      if (!result.ok) {
        throw errors.BAD_REQUEST({ data: { refusal: result.reason, feature: result.feature } });
      }
      return { editionIds: [...result.editionIds] };
    }),
  };
}
