import { describe, expect, it } from 'vitest';

import { createAppIcons, type AppIconNativeModule } from './app-icons';

const list = { default: 'red', icons: [{ id: 'red' }, { id: 'dark' }, { id: 'rupor' }] };

/** The native module over iOS's alternate icon name, as the app icon module keeps it. */
function nativeIcons(name: string | null = null, refuses = false) {
  const native: AppIconNativeModule & { name: string | null } = {
    name,
    current: () => Promise.resolve(native.name),
    choose: (next) => {
      if (refuses) return Promise.reject(new Error('refused'));
      native.name = next;
      return Promise.resolve();
    },
  };
  return native;
}

describe('the app icons', () => {
  it('are none without the native module, as on Android or an older build', () => {
    expect(createAppIcons(undefined, list)).toBeUndefined();
  });

  it('read the default icon while iOS shows no alternate one', async () => {
    expect(await createAppIcons(nativeIcons(), list)?.current()).toBe('red');
  });

  it('read the alternate icon iOS shows by its asset name', async () => {
    expect(await createAppIcons(nativeIcons('AppIcon-rupor'), list)?.current()).toBe('rupor');
  });

  it('read an icon this build no longer has as the default one', async () => {
    expect(await createAppIcons(nativeIcons('AppIcon-gone'), list)?.current()).toBe('red');
  });

  it('put an alternate icon by its asset name, and the default one back as none', async () => {
    const native = nativeIcons();
    const icons = createAppIcons(native, list);
    expect(await icons?.choose('dark')).toBe(true);
    expect(native.name).toBe('AppIcon-dark');
    expect(await icons?.choose('red')).toBe(true);
    expect(native.name).toBeNull();
  });

  it('tell when iOS refuses the change', async () => {
    expect(await createAppIcons(nativeIcons(null, true), list)?.choose('dark')).toBe(false);
  });
});
