import { ScreenStack } from '@/entries/screen-stack';

/** A link to a Category of «Мікс» opens it over «Мій Мікс», its way back. */
export const unstable_settings = { anchor: 'index' };

/** The tab «Мікс»'s own stack: «Мій Мікс» as its root (CONTEXT.md, Mix), and the Category screens it opens. */
export default function MixLayout() {
  return <ScreenStack />;
}
