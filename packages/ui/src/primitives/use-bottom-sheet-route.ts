'use no memo';
// Part of BottomSheet, which the React Compiler skips.
/* eslint-disable react-hooks/refs -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import { useEffect, useRef, useState } from 'react';

import { useRouteOnScreen } from '../providers/RouteProvider';

/**
 * Whether a sheet asked to be `visible` is shown: it belongs to the route it
 * opened on (`RouteProvider`), so while another route is on screen it is not,
 * and it asks `onClose` once.
 */
export function useBottomSheetRoute(visible: boolean, onClose: (() => void) | undefined): boolean {
  const route = useRouteOnScreen();
  /** The route the sheet opened on, while it is open. */
  const [openedOn, setOpenedOn] = useState<{ route: string | undefined }>();
  if (visible && openedOn === undefined) setOpenedOn({ route });
  if (!visible && openedOn !== undefined) setOpenedOn(undefined);
  const away = visible && openedOn !== undefined && openedOn.route !== route;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (away) onCloseRef.current?.();
  }, [away]);
  return visible && !away;
}
