import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, test } from 'vitest';

import {
  ClearDraft,
  type DraftStorage,
  DraftScope,
  draftStore,
  type Drafts,
  oneOf,
  text,
  useDraftState,
} from './drafts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** localStorage's surface over a Map, so a test sees and breaks what the page keeps. */
function memoryStorage(): DraftStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    get length() {
      return entries.size;
    },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
    removeItem: (key) => {
      entries.delete(key);
    },
  };
}

function clock(start = Date.parse('2026-12-03T10:00:00.000Z')) {
  let at = start;
  return {
    now: () => at,
    pass: (ms: number) => {
      at += ms;
    },
  };
}

function ids(...list: string[]) {
  let next = 0;
  return () => list[next++] ?? `id${String(next)}`;
}

function Form() {
  const [prompt, setPrompt] = useDraftState('new', 'prompt', '', text);
  const [size, setSize] = useDraftState('new', 'size', '9:16', oneOf(['9:16', '1:1'] as const));
  return (
    <form>
      <textarea
        aria-label="Що на відео"
        value={prompt}
        onChange={(event) => {
          setPrompt(event.target.value);
        }}
      />
      <button
        type="button"
        aria-pressed={size === '1:1'}
        onClick={() => {
          setSize('1:1');
        }}
      >
        1:1
      </button>
      <ClearDraft form="new" />
    </form>
  );
}

/** The page in its scope; the URL's draft id lives in this harness's state. */
function Page({ drafts, url }: { drafts: Drafts; url?: string }) {
  const [id, setId] = useState(url);
  return (
    <>
      <output aria-label="URL">{id ?? ''}</output>
      <DraftScope drafts={drafts} page="freestyle" id={id} onId={setId}>
        <Form />
      </DraftScope>
    </>
  );
}

const field = () => screen.getByLabelText<HTMLTextAreaElement>('Що на відео');
const url = () => screen.getByLabelText('URL').textContent;

describe('a studio form draft', () => {
  test('a page without a draft id starts a new draft and puts its id in the URL', () => {
    const drafts = draftStore({ storage: () => memoryStorage(), newId: ids('k3f9a') });
    render(<Page drafts={drafts} />);
    expect(url()).toBe('k3f9a');
    expect(field().value).toBe('');
  });

  test('every change is kept, and the page opened again restores it', async () => {
    const storage = memoryStorage();
    const time = clock();
    const drafts = draftStore({ storage: () => storage, now: time.now, newId: ids('a1') });
    const user = userEvent.setup();
    const first = render(<Page drafts={drafts} />);
    await user.type(field(), 'Людина йде');
    await user.click(screen.getByRole('button', { name: '1:1' }));
    first.unmount();

    render(<Page drafts={drafts} url="a1" />);
    expect(field().value).toBe('Людина йде');
    expect(screen.getByRole('button', { name: '1:1' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('a page opened without a draft id restores its latest draft and shows its id', async () => {
    const storage = memoryStorage();
    const time = clock();
    const drafts = draftStore({ storage: () => storage, now: time.now, newId: ids('old', 'new') });
    const user = userEvent.setup();
    const older = render(<Page drafts={drafts} />);
    await user.type(field(), 'старе');
    older.unmount();
    time.pass(1000);
    const newer = render(<Page drafts={drafts} url="new" />);
    await user.type(field(), 'нове');
    newer.unmount();

    render(<Page drafts={drafts} />);
    expect(url()).toBe('new');
    expect(field().value).toBe('нове');
  });

  test('another page’s draft is not restored', async () => {
    const storage = memoryStorage();
    const drafts = draftStore({ storage: () => storage, newId: ids('a1', 'b2') });
    const user = userEvent.setup();
    const freestyle = render(<Page drafts={drafts} />);
    await user.type(field(), 'відео');
    freestyle.unmount();

    render(
      <DraftScope drafts={drafts} page="overlay" id={undefined} onId={() => undefined}>
        <Form />
      </DraftScope>,
    );
    expect(field().value).toBe('');
  });

  test('«Очистити» resets the form’s fields and forgets its draft', async () => {
    const storage = memoryStorage();
    const drafts = draftStore({ storage: () => storage, newId: ids('a1') });
    const user = userEvent.setup();
    const page = render(<Page drafts={drafts} />);
    await user.type(field(), 'Людина');
    await user.click(screen.getByRole('button', { name: '1:1' }));
    await user.click(screen.getByRole('button', { name: 'Очистити' }));
    expect(field().value).toBe('');
    expect(screen.getByRole('button', { name: '1:1' }).getAttribute('aria-pressed')).toBe('false');
    expect(storage.entries.size).toBe(0);

    await user.type(field(), 'знову');
    page.unmount();
    render(<Page drafts={drafts} url="a1" />);
    expect(field().value).toBe('знову');
  });

  test('a stored value of the wrong shape falls back to the field’s start', () => {
    const storage = memoryStorage();
    storage.setItem(
      'studio-draft:freestyle:a1',
      JSON.stringify({ savedAt: Date.now(), fields: { 'new/prompt': 7, 'new/size': '4:3' } }),
    );
    const drafts = draftStore({ storage: () => storage });
    render(<Page drafts={drafts} url="a1" />);
    expect(field().value).toBe('');
    expect(screen.getByRole('button', { name: '1:1' }).getAttribute('aria-pressed')).toBe('false');
  });

  test('drafts older than 30 days are pruned when a page opens', async () => {
    const storage = memoryStorage();
    const time = clock();
    const drafts = draftStore({
      storage: () => storage,
      now: time.now,
      newId: ids('old', 'fresh'),
    });
    const user = userEvent.setup();
    const page = render(<Page drafts={drafts} />);
    await user.type(field(), 'давнє');
    page.unmount();
    storage.setItem('studio-draft:overlay:broken', '{not json');
    storage.setItem('someone-else', 'kept');

    time.pass(30 * DAY_MS + 1);
    render(<Page drafts={drafts} />);
    expect(url()).toBe('fresh');
    expect(field().value).toBe('');
    expect([...storage.entries.keys()]).toEqual(['someone-else']);
  });

  test('a draft just under 30 days old is kept', async () => {
    const storage = memoryStorage();
    const time = clock();
    const drafts = draftStore({ storage: () => storage, now: time.now, newId: ids('a1') });
    const user = userEvent.setup();
    const page = render(<Page drafts={drafts} />);
    await user.type(field(), 'свіже');
    page.unmount();

    time.pass(30 * DAY_MS - 1);
    render(<Page drafts={drafts} />);
    expect(field().value).toBe('свіже');
  });

  test('the form works when the browser refuses storage', async () => {
    const refusing: DraftStorage = {
      length: 0,
      key: () => {
        throw new Error('SecurityError');
      },
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const user = userEvent.setup();
    render(<Page drafts={draftStore({ storage: () => refusing, newId: ids('a1') })} />);
    await user.type(field(), 'без сховища');
    expect(field().value).toBe('без сховища');
    await user.click(screen.getByRole('button', { name: 'Очистити' }));
    expect(field().value).toBe('');
  });

  test('the form works when there is no storage at all', async () => {
    const throwing = () => {
      throw new Error('SecurityError');
    };
    const user = userEvent.setup();
    render(<Page drafts={draftStore({ storage: throwing, newId: ids('a1') })} />);
    await user.type(field(), 'текст');
    expect(field().value).toBe('текст');
  });

  test('a form outside a draft scope is an ordinary form with no «Очистити»', async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.type(field(), 'текст');
    expect(field().value).toBe('текст');
    expect(screen.queryByRole('button', { name: 'Очистити' })).toBeNull();
  });
});
