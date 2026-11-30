import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Opens the silk select of this name and picks the option of that name. */
export async function pick(user: UserEvent, select: HTMLElement, option: string | RegExp) {
  await user.click(select);
  await user.click(await screen.findByRole('option', { name: option }));
}
