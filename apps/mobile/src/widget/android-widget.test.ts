import { describe, expect, it } from 'vitest';

import { createAndroidWidget, type AndroidWidgetModule } from './android-widget';

/** The native module, its folder in memory and each redraw counted. */
function fakeModule() {
  const files = new Map<string, string>();
  const redraws: string[] = [];
  const module: AndroidWidgetModule = {
    async write(name, text) {
      await Promise.resolve();
      files.set(name, text);
    },
    async replace(from, to) {
      await Promise.resolve();
      const text = files.get(from);
      if (text === undefined) throw new Error(`no file ${from}`);
      files.delete(from);
      files.set(to, text);
    },
    read: (name) => Promise.resolve(files.get(name) ?? null),
    async remove(name) {
      await Promise.resolve();
      files.delete(name);
    },
    reload: () => {
      redraws.push([...files.values()].join());
    },
  };
  return { module, redraws };
}

describe("Android's widget", () => {
  it('keeps its files in the native folder, a missing one read as nothing', async () => {
    const { container } = createAndroidWidget(fakeModule().module);

    await container.write('staged', 'слово');
    await container.replace('staged', 'snapshot');

    expect(await container.read('snapshot')).toBe('слово');
    expect(await container.read('staged')).toBeUndefined();
    await container.remove('snapshot');
    expect(await container.read('snapshot')).toBeUndefined();
  });

  it('is drawn again on a reload', async () => {
    const { module, redraws } = fakeModule();
    const widget = createAndroidWidget(module);

    await widget.container.write('snapshot', 'слово');
    widget.reloadTimelines();

    expect(redraws).toEqual(['слово']);
  });
});
