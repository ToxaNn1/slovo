import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test } from 'vitest';

import { SilkSelect } from './components/ui/silk-select';

const OPTIONS = [
  { value: 'game', label: 'Гра', hint: 'game' },
  { value: 'corrections', label: 'Виправлення', hint: 'corrections' },
  { value: 'synonymRows', label: 'Синонімічні ряди', hint: 'synonymRows' },
  { value: 'synonyms', label: 'Синоніми', hint: 'synonyms' },
] as const;

function Picker() {
  const [value, setValue] = useState<(typeof OPTIONS)[number]['value']>();
  return (
    <>
      <SilkSelect
        label="Світч"
        value={value}
        placeholder="Оберіть світч"
        options={OPTIONS}
        onChange={setValue}
      />
      <output>{value ?? 'нічого'}</output>
    </>
  );
}

const field = () => screen.getByRole('combobox', { name: 'Світч' });
const chosen = () => screen.getByRole('status').textContent;

test('the closed field shows the placeholder, and the open list names each option with its key and no empty row', async () => {
  const user = userEvent.setup();
  render(<Picker />);
  expect(field().textContent).toBe('Оберіть світч');
  expect(field().getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('listbox')).toBeNull();

  await user.click(field());
  expect(field().getAttribute('aria-expanded')).toBe('true');
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Граgame',
    'Виправленняcorrections',
    'Синонімічні рядиsynonymRows',
    'Синонімиsynonyms',
  ]);

  await user.click(screen.getByRole('option', { name: /Виправлення/ }));
  expect(chosen()).toBe('corrections');
  expect(field().textContent).toBe('Виправлення');
  expect(screen.queryByRole('listbox')).toBeNull();
});

test('the arrows move through the list, Enter picks and Esc closes without a change', async () => {
  const user = userEvent.setup();
  render(<Picker />);
  field().focus();

  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('listbox')).toBeDefined();
  await user.keyboard('{ArrowDown}{ArrowDown}');
  expect(field().getAttribute('aria-activedescendant')).toBe(
    screen.getByRole('option', { name: /Синонімічні/ }).id,
  );
  await user.keyboard('{Enter}');
  expect(chosen()).toBe('synonymRows');

  await user.keyboard('{ArrowDown}{End}{Escape}');
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(chosen()).toBe('synonymRows');
  expect(
    screen.getByRole('option', { name: /Синонімічні/, hidden: true }).getAttribute('aria-selected'),
  ).toBe('true');
});

test('typing jumps to the first name that starts with the letters', async () => {
  const user = userEvent.setup();
  render(<Picker />);
  field().focus();

  await user.keyboard('{Enter}син');
  await user.keyboard('{Enter}');
  expect(chosen()).toBe('synonymRows');

  await user.keyboard('в');
  expect(chosen()).toBe('corrections');
});
