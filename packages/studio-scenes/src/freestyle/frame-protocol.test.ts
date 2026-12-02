import { describe, expect, it } from 'vitest';

import { FREESTYLE_FRAME_CSP, readFrameMessage, readPageMessage } from './frame-protocol';

const video = {
  module: 'function Video() { return null; }',
  seconds: 6,
  size: '9:16',
  screenshots: [],
  endCard: true,
  look: 'clean',
} as const;

describe('the sandboxed Player frame', () => {
  it('reaches no network: no connect, no frames, no forms, no base', () => {
    const rules = new Map(
      FREESTYLE_FRAME_CSP.split(';').map((rule) => {
        const [name = '', ...values] = rule.trim().split(/\s+/);
        return [name, values.join(' ')];
      }),
    );
    expect(rules.get('default-src')).toBe("'none'");
    expect(rules.get('connect-src')).toBe("'none'");
    expect(rules.get('frame-src')).toBe("'none'");
    expect(rules.get('form-action')).toBe("'none'");
    expect(rules.get('base-uri')).toBe("'none'");
    expect(rules.get('frame-ancestors')).toBe("'self'");
    // The runner makes the module code with `new Function`; scripts come from the studio alone.
    expect(rules.get('script-src')).toBe("'self' 'unsafe-eval'");
  });

  it('plays our sounds: the bed and cues come from the studio or the bundle, never the network', () => {
    const media = FREESTYLE_FRAME_CSP.split(';')
      .map((rule) => rule.trim())
      .find((rule) => rule.startsWith('media-src '));
    expect(media).toBe("media-src 'self' data: blob:");
  });

  it('takes only a whole video from the page', () => {
    expect(readPageMessage({ kind: 'show', video })).toEqual({ kind: 'show', video });
    expect(readPageMessage({ kind: 'show', video: { ...video, module: '' } })).toBeUndefined();
    expect(readPageMessage({ kind: 'run', code: 'x' })).toBeUndefined();
    expect(readPageMessage('show')).toBeUndefined();
  });

  it('tells the page that it is ready and what error the module met', () => {
    expect(readFrameMessage({ kind: 'ready' })).toEqual({ kind: 'ready' });
    expect(readFrameMessage({ kind: 'error', error: 'x is not defined' })).toEqual({
      kind: 'error',
      error: 'x is not defined',
    });
    expect(readFrameMessage({ kind: 'error', error: 'x'.repeat(5000) })).toEqual({
      kind: 'error',
      error: 'x'.repeat(2000),
    });
    expect(readFrameMessage({ kind: 'navigate', to: '/' })).toBeUndefined();
  });
});
