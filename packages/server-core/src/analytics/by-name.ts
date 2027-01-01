/** The names of a record, each answered by `of` at once: every answer under its own name. */
export async function allByName<Answers extends object>(
  names: { readonly [Name in keyof Answers]: unknown },
  of: <Name extends keyof Answers>(name: Name) => Promise<Answers[Name]>,
): Promise<Answers> {
  const answers: Partial<Answers> = {};
  const asking: Promise<void>[] = [];
  for (const name in names) {
    asking.push(
      of(name).then((answer) => {
        answers[name] = answer;
      }),
    );
  }
  await Promise.all(asking);
  // Each name's answer is set by now, which the compiler can't see of a loop.
  return answers as Answers;
}

/** The promises of a record awaited together, every value under its own name. */
export const resolved = <Values extends object>(promises: {
  readonly [Name in keyof Values]: Promise<Values[Name]>;
}): Promise<Values> => allByName<Values>(promises, (name) => promises[name]);
