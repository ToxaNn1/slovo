import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { BarList } from './components/bar-list';
import { Meter, Segments, Stack } from './components/charts';

test('a Stack shows each part in the dark tooltip on hover, and hides it when the pointer leaves', async () => {
  const user = userEvent.setup();
  const { container } = render(
    <Stack
      label="Позначки читачів"
      parts={[
        { label: 'Знаю', value: 1200, gradient: 'mint' },
        { label: 'Не знаю', value: 3, gradient: 'peach' },
      ]}
    />,
  );
  expect(screen.queryByRole('tooltip')).toBeNull();

  const bar = container.firstElementChild;
  if (!(bar instanceof HTMLElement)) throw new Error('no bar');
  await user.hover(bar);
  const tip = screen.getByRole('tooltip');
  expect(tip.textContent).toBe('Позначки читачівЗнаю: 1\u00a0200Не знаю: 3');

  await user.unhover(bar);
  expect(screen.queryByRole('tooltip')).toBeNull();
});

test('a Meter and Segments show their tooltip on keyboard focus, and Escape hides it', async () => {
  const user = userEvent.setup();
  render(
    <>
      <Meter percent={42.4} label="core" />
      <Segments on={12} of={16} />
    </>,
  );

  await user.tab();
  expect(screen.getByRole('tooltip').textContent).toBe('core42 %');
  expect(document.activeElement?.getAttribute('aria-describedby')).toBe(
    screen.getByRole('tooltip').id,
  );
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('tooltip')).toBeNull();

  await user.tab();
  expect(screen.getByRole('tooltip').textContent).toBe('12 з 16');
});

test('a BarList bar names its row and count in the tooltip', async () => {
  const user = userEvent.setup();
  render(
    <BarList
      label="Екрани"
      rows={[{ key: 'home', count: 1500 }]}
      keyLabel={(key) => (key === 'home' ? 'Головна' : undefined)}
    />,
  );

  await user.tab();
  expect(screen.getByRole('tooltip').textContent).toBe('Головна1\u00a0500');
});
