import { EditionProvider, FeedbackSheet } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const strings = testStrings({
  feedback: {
    title: 'Feedback',
    intro: 'Tell us what is missing.',
    about: 'About',
    kinds: { idea: 'Idea', bug: 'Bug', other: 'Other' },
    text: 'Your feedback',
    textCount: '{count} of {max} characters',
    email: 'Email for a reply',
    emailPlaceholder: 'Optional',
    emailInvalid: 'Check the address.',
    attached: 'We add the app version and the phone model.',
    send: 'Send',
  },
});

async function renderSheet(onSend = jest.fn(), onClose = jest.fn()) {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <FeedbackSheet visible onSend={onSend} onClose={onClose} />
      </EditionProvider>
    </SafeAreaProvider>,
  );
  return { onSend, onClose };
}

const send = () => screen.getByRole('button', { name: 'Send' });
const text = () => screen.getByLabelText('Your feedback');
const email = () => screen.getByLabelText('Email for a reply');

describe('FeedbackSheet', () => {
  it('shows its title, what it adds, «Idea» chosen and «Send» off until the text says something', async () => {
    await renderSheet();

    expect(screen.getByRole('header', { name: 'Feedback' })).toBeOnTheScreen();
    expect(screen.getByText('We add the app version and the phone model.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'About: Idea' })).toBeSelected();
    expect(send()).toBeDisabled();

    await fireEvent.changeText(text(), '   ');
    expect(send()).toBeDisabled();
    await fireEvent.changeText(text(), 'A dark widget, please');
    expect(send()).toBeEnabled();
  });

  it('hands the kind, the text and the reply email to onSend, then starts afresh', async () => {
    const { onSend } = await renderSheet();

    await fireEvent.press(screen.getByRole('button', { name: 'About: Bug' }));
    await fireEvent.changeText(text(), 'The reminder comes late');
    await fireEvent.changeText(email(), ' reader@example.com ');
    await fireEvent.press(send());

    expect(onSend).toHaveBeenCalledWith({
      kind: 'bug',
      text: 'The reminder comes late',
      replyEmail: ' reader@example.com ',
    });
    expect(text()).toHaveDisplayValue('');
    expect(email()).toHaveDisplayValue('');
    expect(screen.getByRole('button', { name: 'About: Idea' })).toBeSelected();
  });

  it('says a reply email that is no address is wrong, and keeps «Send» off until it is right or empty', async () => {
    await renderSheet();
    await fireEvent.changeText(text(), 'An idea');

    await fireEvent.changeText(email(), 'reader@');
    expect(screen.getByText('Check the address.')).toBeOnTheScreen();
    expect(send()).toBeDisabled();

    await fireEvent.changeText(email(), '');
    expect(screen.queryByText('Check the address.')).toBeNull();
    expect(send()).toBeEnabled();
  });

  it('counts the text up to 2000 characters, as VoiceOver reads it', async () => {
    await renderSheet();

    await fireEvent.changeText(text(), 'Hello');

    expect(screen.getByLabelText('5 of 2000 characters')).toBeOnTheScreen();
    expect(text().props['maxLength']).toBe(2000);
  });

  it('keeps what was written when it is closed', async () => {
    const { onClose, onSend } = await renderSheet();
    await fireEvent.changeText(text(), 'Kept');

    await fireEvent.press(screen.getByTestId('feedback-sheet-scrim'));

    expect(onClose).toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(text()).toHaveDisplayValue('Kept');
  });
});
