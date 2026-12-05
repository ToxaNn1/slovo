import type { StudioAdmin } from '../studio/admin/studio-admin';
import { adminImplementer } from './admin-procedures-parts';

/** The «Студія» block of the Studio; not found while the studio is off. */
export function studioProcedures({ studio }: { readonly studio: StudioAdmin | undefined }) {
  const os = adminImplementer();
  return {
    studio: os.studio.handler(async ({ errors }) => {
      if (studio === undefined) throw errors.NOT_FOUND();
      return { studio: await studio.state() };
    }),

    studioAction: os.studioAction.handler(async ({ errors, input }) => {
      if (studio === undefined) throw errors.NOT_FOUND();
      await studio.act(input);
      return { studio: await studio.state() };
    }),

    setStudioMonthlyLimit: os.setStudioMonthlyLimit.handler(async ({ errors, input }) => {
      if (studio === undefined) throw errors.NOT_FOUND();
      await studio.setMonthlyLimit(input.monthlyUsd);
      return { studio: await studio.state() };
    }),
  };
}
