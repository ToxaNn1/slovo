import { adminApiContract } from '@slovo/contracts/admin-api';
import { expect, test } from 'vitest';

import { adminApi } from './api';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { refusalOf, refusalText } from './refusal';

const addOtherVoices = adminApiContract.content.addOtherVoices;
const deleteAccount = adminApiContract.deleteAccount;

/** The error the admin's client throws when `addOtherVoices` answers `status` with `body`. */
async function refusedVoices(status: number, body: Record<string, unknown>): Promise<unknown> {
  server.use(override('content.addOtherVoices', () => refusal(status, body)));
  return adminApi.content.addOtherVoices({ editionId: 'uk', id: 'word-1' }).then(
    () => {
      throw new Error('The call was answered');
    },
    (error: unknown) => error,
  );
}

const notAddable = (data: unknown) => ({
  defined: true,
  code: 'NOT_ADDABLE',
  status: 409,
  message: 'The Word is not live',
  data,
});

test('a refusal the procedure declares reads as its code and its typed data', async () => {
  const error = await refusedVoices(409, notAddable({ reason: 'listed' }));

  expect(refusalOf(addOtherVoices, error)).toEqual({
    code: 'NOT_ADDABLE',
    data: { reason: 'listed' },
  });
});

test('a declared refusal without data reads as its code alone', async () => {
  const error = await refusedVoices(403, {
    defined: true,
    code: 'FORBIDDEN',
    status: 403,
    message: 'Forbidden',
  });

  expect(refusalOf(addOtherVoices, error)).toEqual({ code: 'FORBIDDEN', data: undefined });
});

test('a code the procedure does not declare, or data off its schema, is no refusal', async () => {
  const undeclared = await refusedVoices(409, {
    defined: false,
    code: 'CONFLICT',
    status: 409,
    message: 'Conflict',
  });
  const offSchema = await refusedVoices(409, notAddable({ reason: 'gone' }));

  expect(refusalOf(addOtherVoices, undeclared)).toBeUndefined();
  expect(refusalOf(addOtherVoices, offSchema)).toBeUndefined();
  expect(refusalOf(addOtherVoices, new Error('offline'))).toBeUndefined();
});

test("the owner's text of a refusal is its code's text, given its data, or the fallback", async () => {
  const texts = {
    NOT_ADDABLE: ({ reason }: { readonly reason: 'not-live' | 'listed' }) =>
      reason === 'listed' ? 'Вже чекає' : 'Виведене',
    FORBIDDEN: 'Лише Власник',
  };
  const listed = await refusedVoices(409, notAddable({ reason: 'listed' }));
  const forbidden = await refusedVoices(403, {
    defined: true,
    code: 'FORBIDDEN',
    status: 403,
    message: 'Forbidden',
  });
  const unnamed = await refusedVoices(404, {
    defined: true,
    code: 'NOT_FOUND',
    status: 404,
    message: 'Not found',
  });

  expect(refusalText(addOtherVoices, listed, texts)).toBe('Вже чекає');
  expect(refusalText(addOtherVoices, forbidden, texts)).toBe('Лише Власник');
  expect(refusalText(addOtherVoices, unnamed, texts)).toBe('Не вдалося. Спробуйте ще раз.');
  expect(refusalText(addOtherVoices, unnamed, texts, 'Не додано')).toBe('Не додано');
});

test('a refusal is read against its own procedure', async () => {
  server.use(
    override('deleteAccount', () =>
      refusal(409, {
        defined: true,
        code: 'CONFLICT',
        status: 409,
        message: 'The write is refused',
        data: { refusal: 'unknown' },
      }),
    ),
  );
  const error = await adminApi
    .deleteAccount({ email: 'reader@example.com', reason: 'тест' })
    .catch((thrown: unknown) => thrown);

  expect(refusalOf(deleteAccount, error)).toEqual({
    code: 'CONFLICT',
    data: { refusal: 'unknown' },
  });
  expect(refusalOf(addOtherVoices, error)).toBeUndefined();
});
