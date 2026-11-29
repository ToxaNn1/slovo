import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';

import { hashStudioPassword } from './studio-password';

/**
 * `pnpm --filter backend studio:hash`: asks for the studio's shared password
 * and prints its hash for `STUDIO_PASSWORD_HASH`. The password is read from
 * the terminal (or a pipe), never from the command line, so no shell history keeps it.
 */
const lines = createInterface({ input: stdin, output: stdout, terminal: false });
stdout.write('Studio password: ');
const password = (await lines.question('')).trim();
lines.close();
if (password.length < 12) {
  process.stderr.write('The studio password needs at least 12 characters.\n');
  process.exit(1);
}
stdout.write(`${hashStudioPassword(password)}\n`);
