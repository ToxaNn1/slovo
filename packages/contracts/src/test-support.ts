import { existsSync, readFileSync } from 'node:fs';

// A helper for this package's tests: no app and no package imports it.

/**
 * The JSON file at `path` from the repo root, such as an Edition's own file,
 * found upwards from here: Stryker runs a copy of the package deeper down.
 */
export function repoJson(path: string): Record<string, unknown> {
  for (
    let folder = new URL('.', import.meta.url);
    folder.pathname !== '/';
    folder = new URL('..', folder)
  ) {
    const file = new URL(path, folder);
    if (!existsSync(file)) continue;
    const json: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof json !== 'object' || json === null || Array.isArray(json))
      throw new Error(`${path} holds no JSON object`);
    return { ...json };
  }
  throw new Error(`no ${path} above the tests`);
}

/** Where a parse fails, and why, as `path: message`; none when it parses. */
export function issuesOf(
  schema: {
    safeParse: (input: unknown) => {
      error?: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
    };
  },
  input: unknown,
): string[] {
  return (
    schema
      .safeParse(input)
      .error?.issues.map(({ path, message }) => `${path.map(String).join('.')}: ${message}`) ?? []
  );
}
