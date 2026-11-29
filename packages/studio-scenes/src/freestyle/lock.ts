/**
 * Locks the way out of a free-style module (#2256) that no static check can
 * see: every function reaches `Function` through its prototype chain, and a
 * key built at run time (`f[key]`) names `constructor` without the word in
 * the source. Each prototype's `constructor` becomes a function of the same
 * name that only throws, and stays so: a module can no longer make code
 * from text, and so never reaches the global object.
 */
export function lockConstructors(prototypes: readonly object[]): void {
  for (const prototype of prototypes) {
    const current = Object.getOwnPropertyDescriptor(prototype, 'constructor');
    // Locked already: by an earlier compile in this page.
    if (current?.configurable === false) continue;
    const given: unknown = current?.value;
    const refuse = (): never => {
      throw new Error('a free-style module may not make code from text');
    };
    Object.defineProperty(refuse, 'name', {
      value: typeof given === 'function' ? given.name : 'Function',
    });
    Object.defineProperty(prototype, 'constructor', {
      value: refuse,
      writable: false,
      enumerable: false,
      configurable: false,
    });
  }
}

/** The prototypes of this page's functions: plain, async, generator and async generator. */
export function functionPrototypes(): readonly object[] {
  return [
    Function.prototype,
    Object.getPrototypeOf(async function () {
      await Promise.resolve();
    }) as object,
    Object.getPrototypeOf(function* () {
      yield 0;
    }) as object,
    Object.getPrototypeOf(async function* () {
      yield await Promise.resolve(0);
    }) as object,
  ];
}
