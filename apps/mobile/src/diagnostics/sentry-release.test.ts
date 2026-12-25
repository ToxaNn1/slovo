import { describe, expect, it } from 'vitest';

import { sentryRelease } from './sentry-release';

const build = { applicationId: 'app.slovo.uk', version: '1.0.1', build: '45' };

describe('sentryRelease', () => {
  it("keeps iOS on Sentry's own name, so the releases of the App Store builds go on as before", () => {
    expect(sentryRelease('ios', build)).toEqual({ release: 'app.slovo.uk@1.0.1+45', dist: '45' });
  });

  it('names an Android build by its own package, so its crashes never fall into an iOS release', () => {
    expect(sentryRelease('android', build)).toEqual({
      release: 'app.slovo.uk.android@1.0.1+45',
      dist: '45',
    });
  });

  it('gives the two platforms of one version and build two releases', () => {
    expect(sentryRelease('android', build).release).not.toBe(sentryRelease('ios', build).release);
  });
});
