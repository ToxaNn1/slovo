import { createContext } from 'react';

/** How a sheet that can close follows a drag down (`follow`) and takes it once let go (`release`); both run on the UI thread. */
export interface SheetPull {
  readonly follow: (translationY: number) => void;
  readonly release: (translationY: number, velocityY: number) => void;
}

/** The pull of the sheet around a `SheetScrollView`, when that sheet can close. */
export const SheetPullContext = createContext<SheetPull | undefined>(undefined);
