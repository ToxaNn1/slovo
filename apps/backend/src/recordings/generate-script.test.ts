import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../recordings/generate.py', import.meta.url));

/**
 * Runs `generate.py` for no request over stand-ins of the engine's packages,
 * which print the Stanza settings they load with and each download.
 */
function runEngine({ stanza }: { readonly stanza: boolean }) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'generate-script-')));
  onTestFinished(() => {
    rmSync(dir, { recursive: true });
  });
  const packages = join(dir, 'packages');
  const model = join(dir, 'model');
  mkdirSync(join(packages, 'ukrainian_tts'), { recursive: true });
  mkdirSync(join(model, 'stanza'), { recursive: true });
  if (stanza) writeFileSync(join(model, 'stanza', 'resources.json'), '{}');
  writeFileSync(
    join(packages, 'torch.py'),
    'set_num_threads = set_num_interop_threads = lambda threads: None\n',
  );
  const download = 'def download(name): print("downloaded", name)\n';
  writeFileSync(join(packages, 'nltk.py'), download);
  writeFileSync(
    join(packages, 'stanza.py'),
    `import os
print("stanza", os.environ["STANZA_RESOURCES_DIR"], os.environ["HF_HUB_OFFLINE"])
${download}`,
  );
  // Its import downloads, as the real one's does.
  writeFileSync(
    join(packages, 'ukrainian_tts', '__init__.py'),
    'import nltk, stanza\nstanza.download("uk")\nnltk.download("cmudict")\n',
  );
  writeFileSync(
    join(packages, 'ukrainian_tts', 'tts.py'),
    'class TTS:\n    def __init__(self, **options): pass\n',
  );
  writeFileSync(join(dir, 'requests.json'), '[]');
  const { status, stdout, stderr } = spawnSync(
    'python3',
    [SCRIPT, '--model', model, '--requests', join(dir, 'requests.json'), '--out-dir', dir],
    { encoding: 'utf8', env: { ...process.env, PYTHONPATH: packages } },
  );
  return { model, status, stdout, stderr };
}

describe('the ukrainian-tts engine of generate.py', () => {
  it('reads the Stanza model of the model folder, with downloads off', () => {
    const { model, status, stdout } = runEngine({ stanza: true });
    expect(stdout).toContain(`stanza ${join(model, 'stanza')} 1`);
    expect(stdout).not.toContain('downloaded');
    expect(status).toBe(0);
  });

  it('does not start without that model', () => {
    const { status, stdout, stderr } = runEngine({ stanza: false });
    expect(stderr).toContain('run fetch-model.sh');
    expect(stdout).not.toContain('stanza');
    expect(status).toBe(1);
  });
});
