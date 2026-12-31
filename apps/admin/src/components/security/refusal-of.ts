import { AccessRefusalSchema, adminApiContract } from '@slovo/contracts/admin-api';
import type { z } from 'zod';

import { refusalText } from '../../refusal';

type AccessRefusal = z.infer<typeof AccessRefusalSchema>;

const REFUSALS: Readonly<Record<AccessRefusal['refusal'], string>> = {
  taken: 'Ця пошта вже має доступ.',
  self: 'Свою роль і свій доступ змінює інший Власник.',
  unknown: 'Цього вже немає: оновіть сторінку.',
  'name-taken': 'Цю назву вже видано; оберіть іншу.',
};

/** What the Власник reads of a refused write. */
export const refusalOf = (error: unknown): string =>
  // `setRole` declares the most: every other Безпека write declares these or fewer.
  refusalText(adminApiContract.setRole, error, {
    PRECONDITION_FAILED: 'Це останній Власник: спершу зробіть Власником когось іншого.',
    CONFLICT: ({ refusal }) => REFUSALS[refusal],
    TOTP_REQUIRED: 'Введіть свіжий код із застосунку.',
    WRONG_CODE: ({ attemptsLeft }) =>
      `Код неправильний або вже використаний. Спроб лишилося: ${String(attemptsLeft)}.`,
    TOO_MANY_REQUESTS: ({ retryAfterSeconds }) =>
      `Забагато неправильних кодів. Спробуйте за ${String(Math.ceil(retryAfterSeconds / 60))} хв.`,
  });
