/// <reference types="node" />

import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { lockConstructors } from './lock';

/*
 * The lock runs in a realm of its own here, so this test process keeps its
 * own `Function`. The code below is the test's, not a module's.
 */
function lockedRealm() {
  const context = {};
  const prototypes = runInNewContext(
    `[Function.prototype, Object.getPrototypeOf(async function () {}),
      Object.getPrototypeOf(function* () {}), Object.getPrototypeOf(async function* () {})]`,
    context,
  ) as object[];
  lockConstructors(prototypes);
  return (code: string): unknown => runInNewContext(code, context);
}

describe('the lock of a free-style module page', () => {
  it.each([
    ['a key built at run time', "const k = 'con' + 'structor'; (() => 0)[k]('return this')()"],
    ['an async function', "(async () => 0)['constructor']('return 1')"],
    ['a generator', "(function* () {})['constructor']('return 1')"],
    ['an object', "({})['constructor']['constructor']('return this')()"],
  ])('makes no code from text through %s', (_, code) => {
    const run = lockedRealm();

    expect(() => run(code)).toThrow('may not make code from text');
  });

  it('keeps the names of the constructors and stays locked', () => {
    const run = lockedRealm();

    expect(run('(() => 0).constructor.name')).toBe('Function');
    expect(run('(async () => 0).constructor.name')).toBe('AsyncFunction');
    expect(() => run("'use strict'; (() => 0).__proto__.constructor = Function; 0")).toThrow();
  });
});
