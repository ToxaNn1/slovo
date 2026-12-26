import { DayToggles, EditionProvider } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { testStrings } from '../test-strings';

const labels = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function Week() {
  const [on, setOn] = useState([true, true, true, true, true, false, false]);
  return (
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <DayToggles
        testID="days"
        labels={labels}
        names={names}
        on={on}
        onPress={(index) => {
          setOn((days) => days.map((day, place) => (place === index ? !day : day)));
        }}
      />
    </EditionProvider>
  );
}

describe('DayToggles', () => {
  it('shows each day by its short label and reads it by its name, selected while on', async () => {
    await render(<Week />);

    expect(screen.getByTestId('days-0')).toHaveTextContent('Mo');
    expect(screen.getByRole('button', { name: 'Monday' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Sunday' })).not.toBeSelected();
  });

  it('tells which day was tapped', async () => {
    await render(<Week />);

    await fireEvent.press(screen.getByRole('button', { name: 'Sunday' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Monday' }));

    expect(screen.getByRole('button', { name: 'Sunday' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Monday' })).not.toBeSelected();
  });
});
