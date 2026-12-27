import { CodeCells, EditionProvider } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { testStrings } from '../test-strings';

function Code({
  onCode = () => undefined,
  busy = false,
  autoFocus = false,
}: {
  onCode?: (code: string) => void;
  busy?: boolean;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState('');
  return (
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <CodeCells
        testID="code"
        label="Code from the email"
        digits={6}
        busy={busy}
        autoFocus={autoFocus}
        value={value}
        onChangeText={(code) => {
          setValue(code);
          onCode(code);
        }}
      />
    </EditionProvider>
  );
}

const cells = (): unknown[] =>
  Array.from(
    { length: 6 },
    (_, i): unknown =>
      screen.getByTestId(`code-cell-${String(i)}`, { includeHiddenElements: true }).props[
        'children'
      ],
  );

describe('CodeCells', () => {
  it('fills all six cells from one pasted code', async () => {
    const typed: string[] = [];
    await render(<Code onCode={(code) => typed.push(code)} />);

    await fireEvent.changeText(screen.getByLabelText('Code from the email'), '123 456');

    expect(typed).toEqual(['123456']);
    expect(cells()).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('keeps the one field that mail and SMS autofill fill', async () => {
    await render(<Code />);

    const field = screen.getByLabelText('Code from the email');
    expect(field).toHaveProp('textContentType', 'oneTimeCode');
    expect(field).toHaveProp('autoComplete', 'one-time-code');
  });

  it('takes no more digits than its cells', async () => {
    await render(<Code />);

    await fireEvent.changeText(screen.getByLabelText('Code from the email'), '12345678');

    expect(cells()).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  // Speed list 26.12: between the email and the code the keyboard dropped, and again while the code was checked.
  it('takes the focus as it appears when asked, so the keyboard stays up', async () => {
    await render(<Code autoFocus />);

    expect(screen.getByLabelText('Code from the email')).toHaveProp('autoFocus', true);
  });

  it('keeps the keyboard while the code is checked, and takes no typing then', async () => {
    const typed: string[] = [];
    await render(<Code busy onCode={(code) => typed.push(code)} />);
    const field = screen.getByLabelText('Code from the email');

    expect(field).not.toHaveProp('editable', false);
    expect(field).toBeBusy();
    await fireEvent.changeText(field, '123456');
    expect(typed).toEqual([]);
  });
});
