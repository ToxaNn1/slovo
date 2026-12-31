import { z } from 'zod';

import { ADMIN_ERRORS } from '../admin-errors';
import { ReasonSchema } from '../reason';

/** A role of an Admin user: Власник (`owner`) or Адмін (`admin`). */
export const AdminRoleSchema = z.enum(['owner', 'admin']);

/** The signed-in Admin user. */
export const SignedInAdminSchema = z.object({ email: z.string(), role: AdminRoleSchema });

/** The data of a wrong sign-in code: the attempts left. */
export const WrongCodeSchema = z.object({ attemptsLeft: z.number().int().min(0) });

/** The data of a blocked sign-in email: how long it stays blocked. */
export const SignInBlockedSchema = z.object({ retryAfterSeconds: z.number().int().positive() });

/**
 * What a sign-in step may refuse with: a wrong code with the attempts left,
 * the email blocked, or a TOTP that is on but that this Deployment's
 * `AUTH_SECRET` does not open, which only `pnpm admin totp reset` sets up again.
 */
export const SIGN_IN_ERRORS = {
  NOT_FOUND: ADMIN_ERRORS.NOT_FOUND,
  FORBIDDEN: ADMIN_ERRORS.FORBIDDEN,
  UNAUTHORIZED: { message: 'The code is wrong or has expired', data: WrongCodeSchema },
  TOO_MANY_REQUESTS: {
    message: 'Too many failed attempts: the email is blocked for a while',
    data: SignInBlockedSchema,
  },
  CONFLICT: { message: 'The TOTP cannot be read here: a server command resets it' },
} as const;

export const EmailSchema = z.string().trim().max(320).pipe(z.email());

export const CodeSchema = z.string().trim().min(1).max(20);

/** A role given to a person. */
export const PersonRoleSchema = z.strictObject({
  email: EmailSchema,
  role: AdminRoleSchema,
  /** A fresh TOTP of the caller, which the role Власник takes. */
  totp: CodeSchema.optional(),
  reason: ReasonSchema,
});

/** Why the backend refuses a write of people or Агент tokens, by name. */
export const AccessRefusalSchema = z.object({
  refusal: z.enum(['taken', 'self', 'unknown', 'name-taken']),
});

/** The errors of a Безпека write: a refusal by name answers 409. */
export const ACCESS_WRITE_ERRORS = {
  ...ADMIN_ERRORS,
  CONFLICT: { message: 'The write is refused', data: AccessRefusalSchema },
} as const;

/**
 * The errors of a change of a person's role or access: those of every
 * Безпека write, and the one active Власник left, whom no one demotes or removes.
 */
export const OWNER_WRITE_ERRORS = {
  ...ACCESS_WRITE_ERRORS,
  PRECONDITION_FAILED: { message: 'The last active Власник keeps their role and access' },
} as const;

/** What giving the role Власник may refuse with: it takes a fresh TOTP of the caller. */
export const OWNER_GRANT_ERRORS = {
  TOTP_REQUIRED: { status: 400, message: 'The role Власник is given with a fresh TOTP' },
  WRONG_CODE: {
    status: 400,
    message: 'The TOTP code is wrong or already used',
    data: WrongCodeSchema,
  },
  TOO_MANY_REQUESTS: {
    message: 'Too many wrong codes: the TOTP is blocked for a while',
    data: SignInBlockedSchema,
  },
} as const;

/** An Агент's name: lower-case letters, digits and hyphens. */
export const AgentNameSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,40}$/);

/** How many rows of the Action log Безпека lists on one page. */
export const ACTION_PAGE_SIZE = 50;
