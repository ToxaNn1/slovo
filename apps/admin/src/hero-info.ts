import { createContext, useContext, useEffect } from 'react';

/** What a page adds to its hero: the time of its data and a note after the subtitle. */
export interface HeroInfo {
  readonly status?: string;
  readonly note?: string;
}

export const HeroInfoContext = createContext<(info: HeroInfo) => void>(() => undefined);

/** Shows the page's status line and note in the hero while the page is open. */
export function useHeroInfo(info: HeroInfo) {
  const set = useContext(HeroInfoContext);
  const { status, note } = info;
  useEffect(() => {
    set({ ...(status === undefined ? {} : { status }), ...(note === undefined ? {} : { note }) });
    return () => {
      set({});
    };
  }, [set, status, note]);
}
