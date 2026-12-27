import { describe, expect, it } from 'vitest';

import { scrubbed, SHOWN_TEXT_LENGTH } from './error-text';

describe('a scrubbed text', () => {
  it.each([
    ['anna@mail.com', '[email]'],
    ['<anna@mail.com>, "ivan+x@mail.co.uk"', '<[email]>, "[email]"'],
    [`${'long.name'.repeat(30)}@mail.com wrote`, '[email] wrote'],
    ['?e=anna%40mail.com&f=1', '?e=[email]&f=1'],
    ['a%40b.com ivan+x%40mail.com', '[email] [email]'],
    // Emails a `+` joins, as a form body may.
    ['anna%40mail.com+ivan%40mail.com+olha', '[email]+olha'],
    ['a@b@c', '[email]@c'],
    ['token abcdefghij.klmnopqrst-uvwxyz', 'token [token]'],
    ['from 192.168.10.20 and 2001:db8::ff00:42:8329', 'from [ip] and [ip]'],
    ['code 123456, status 500', 'code [code], status 500'],
  ])('of %s takes out what is personal', (text, expected) => {
    expect(scrubbed(text)).toBe(expected);
  });

  it('is cut at its longest, with no part of an email at the cut left', () => {
    const text = `${'x '.repeat(SHOWN_TEXT_LENGTH / 2 - 3)}anna@mail.com`;

    expect(scrubbed(text)).not.toContain('anna');
    expect(scrubbed('x '.repeat(SHOWN_TEXT_LENGTH))).toHaveLength(SHOWN_TEXT_LENGTH + 1);
  });

  // Reading each run again from every character would take minutes here, not
  // milliseconds, so the bound is wide enough for any machine.
  it.each([
    ['letters', 'a'],
    ['pluses', '+'],
    ['percent signs', 'a%4'],
    ['encoded emails', 'a%40b+'],
    ['colons', 'a:'],
    ['digits and dots', '1.'],
  ])('of a million characters of %s takes no longer than its length asks', (_name, part) => {
    const text = part.repeat(1_000_000 / part.length);
    const began = performance.now();

    scrubbed(text);

    expect(performance.now() - began).toBeLessThan(5000);
  });
});
