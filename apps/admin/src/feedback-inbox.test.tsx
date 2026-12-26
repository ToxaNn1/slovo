import { supportCodeOf } from '@slovo/contracts/admin-api';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const [UNREAD, READ] = FIXTURES.feedback.list.feedback;

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/security');
});

/** The «Побажання» block of Безпека, once it shows its Feedbacks. */
async function inbox() {
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Побажання' }));
  await block.findByText(UNREAD?.text ?? '');
  return block;
}

/** The query of every list request the backend got. */
function listRequests() {
  const queries: URLSearchParams[] = [];
  server.use(
    override('feedback.list', ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return FIXTURES.feedback.list;
    }),
  );
  return queries;
}

test('«Побажання» lists each Feedback with its kind, text, reply email, versions and Support code, and the count of the unread', async () => {
  const block = await inbox();

  expect(block.getByText('1 нове')).toBeDefined();
  const [first, second] = block.getAllByRole('article');
  const unread = within(first ?? document.body);
  expect(unread.getByText('Ідея')).toBeDefined();
  expect(unread.getByText('нове')).toBeDefined();
  expect(unread.getByRole('link', { name: 'reader@example.com' }).getAttribute('href')).toBe(
    'mailto:reader@example.com',
  );
  expect(unread.getByText(/1\.0\.1 · iPhone 15 Pro Max/)).toBeDefined();
  expect(unread.getByRole('button', { name: UNREAD?.supportCode ?? '' })).toBeDefined();
  const read = within(second ?? document.body);
  expect(read.getByText('Помилка')).toBeDefined();
  expect(read.getByText(READ?.text ?? '')).toBeDefined();
  expect(read.queryByText('нове')).toBeNull();
  expect(read.getByText('без пошти')).toBeDefined();
});

test('«Прочитано» marks a Feedback read, and «Непрочитане» marks it unread again', async () => {
  const bodies: unknown[] = [];
  server.use(
    override('feedback.markRead', async ({ request }) => {
      bodies.push({ path: new URL(request.url).pathname, body: await request.json() });
      return { readAt: null };
    }),
  );
  const user = userEvent.setup();
  const block = await inbox();
  const [first, second] = block.getAllByRole('article');

  await user.click(within(first ?? document.body).getByRole('button', { name: 'Прочитано' }));
  await user.click(within(second ?? document.body).getByRole('button', { name: 'Непрочитане' }));

  await waitFor(() => {
    expect(bodies).toEqual([
      { path: `/v1/admin/feedback/${UNREAD?.id ?? ''}/read`, body: { read: true } },
      { path: `/v1/admin/feedback/${READ?.id ?? ''}/read`, body: { read: false } },
    ]);
  });
});

test('«Лише нові» asks for the unread alone', async () => {
  const queries = listRequests();
  const user = userEvent.setup();
  const block = await inbox();

  await user.click(block.getByRole('checkbox', { name: 'Лише нові' }));

  await waitFor(() => {
    expect(queries.at(-1)?.get('unread')).toBe('true');
  });
});

test('«Побажання» says so while no reader has written', async () => {
  server.use(override('feedback.list', () => ({ feedback: [], total: 0, unread: 0 })));
  render(<Admin />);

  const block = within(await screen.findByRole('region', { name: 'Побажання' }));
  expect(await block.findByText('Побажань ще немає.')).toBeDefined();
});

test('a Feedback’s Support code finds its reader among the anonymous readers', async () => {
  const queries: URLSearchParams[] = [];
  server.use(
    override('anonymousReaders', ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return FIXTURES.anonymousReaders;
    }),
  );
  const user = userEvent.setup();
  const block = await inbox();

  await user.click(block.getByRole('button', { name: UNREAD?.supportCode ?? '' }));

  const readers = within(screen.getByRole('region', { name: 'Анонімні читачі' }));
  expect(readers.getByRole('searchbox', { name: 'Код підтримки' })).toHaveProperty(
    'value',
    UNREAD?.supportCode,
  );
  await waitFor(() => {
    expect(queries.at(-1)?.get('supportCode')).toBe(UNREAD?.supportCode);
  });
});

test('the anonymous readers are found by a Support code as typed, and shown with it', async () => {
  const queries: URLSearchParams[] = [];
  server.use(
    override('anonymousReaders', ({ request }) => {
      queries.push(new URL(request.url).searchParams);
      return FIXTURES.anonymousReaders;
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const readers = within(await screen.findByRole('region', { name: 'Анонімні читачі' }));
  const code = supportCodeOf('3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b');
  expect(await readers.findByText(code)).toBeDefined();

  await user.type(readers.getByRole('searchbox', { name: 'Код підтримки' }), '7f3k 92qd');
  await user.click(readers.getByRole('button', { name: 'Знайти' }));

  await waitFor(() => {
    expect(queries.at(-1)?.get('supportCode')).toBe('7f3k 92qd');
  });
});
