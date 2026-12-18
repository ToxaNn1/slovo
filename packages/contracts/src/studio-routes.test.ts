import { describe, expect, it } from 'vitest';

import { hasParams, matchStudioPath, POST_ROUTES, studioPath } from './studio-index';

describe("a Studio route's path", () => {
  it('is filled in under /api, its params encoded', () => {
    expect(studioPath(POST_ROUTES.group.path, { id: 'a b/c' })).toBe('/api/posts/a%20b%2Fc/group');
    expect(studioPath(POST_ROUTES.list.path, {})).toBe('/api/posts');
  });

  it('gives back the params of a request it fits, and nothing for one it does not', () => {
    const path = studioPath(POST_ROUTES.word.path, { wordId: 'слово 1' });
    expect(matchStudioPath(POST_ROUTES.word.path, path)).toEqual({ wordId: 'слово 1' });
    expect(matchStudioPath(POST_ROUTES.list.path, path)).toBeUndefined();
    expect(matchStudioPath(POST_ROUTES.group.path, '/api/posts/1/group/more')).toBeUndefined();
  });

  it('knows whether a request holds every param of the path', () => {
    expect(hasParams(POST_ROUTES.group.path, { id: '1' })).toBe(true);
    expect(hasParams(POST_ROUTES.group.path, {})).toBe(false);
    expect(hasParams(POST_ROUTES.list.path, {})).toBe(true);
  });
});
