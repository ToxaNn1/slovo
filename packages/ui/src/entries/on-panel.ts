import { createContext, useContext } from 'react';

const OnPanelContext = createContext(false);

/** Tells the parts of an Entry below it that they are drawn on a filled panel (`panel`). */
export const OnPanelProvider = OnPanelContext.Provider;

/**
 * Whether this part of an Entry is drawn on a filled panel, where the text takes
 * `onPanel` and the marks `panelAccent` (ADR 0247).
 */
export function useOnPanel(): boolean {
  return useContext(OnPanelContext);
}
