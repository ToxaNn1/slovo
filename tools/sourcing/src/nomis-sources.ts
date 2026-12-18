/**
 * The files `source:idioms --from nomis` reads, each downloaded once into the
 * sourcing cache at run time and never kept in the repo (ADR 0196):
 *
 * - archive.org's OCR text of Номис 1864, `nomis1864_djvu.txt` (public
 *   domain), pinned by its SHA-256;
 * - the word forms of LanguageTool's `morfologik-ukrainian-lt` (LGPL 2.1 or
 *   later), the dictionary `source:lemmas` reads (ADR 0196), one lowercase
 *   form per line.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { ArchiveSource, LemmaSourceOptions } from './lemma-sources';
import { sequences } from './morfologik';
import type { Lexicon } from './nomis-ocr';
import { readZipEntry } from './zip';

export interface NomisOcrSource {
  readonly url: string;
  readonly sha256: string;
}

const NOMIS_1864_OCR: NomisOcrSource = {
  url: 'https://archive.org/download/nomis1864/nomis1864_djvu.txt',
  sha256: '1e1a92bce27d817a45b619968214c892a04c401230c71d114f1208e0fda1a4a8',
};

const MORFOLOGIK_UKRAINIAN: ArchiveSource = {
  url: 'https://repo1.maven.org/maven2/ua/net/nlp/morfologik-ukrainian-lt/6.8.6/morfologik-ukrainian-lt-6.8.6.jar',
  sha256: '4b8a06a731d12047dd91bfb3a63638f258b4477f1591e167fe0b286a4c22c645',
  entry: 'org/languagetool/resource/uk/ukrainian.dict',
};

const SEPARATOR = 0x2b; // "+"

/** The OCR text of Номис 1864, from the cache or downloaded once. */
export async function loadNomisOcr(
  options: LemmaSourceOptions,
  source: NomisOcrSource = NOMIS_1864_OCR,
): Promise<string> {
  const bytes = await cached(options, 'nomis1864_djvu.txt', () =>
    downloadVerified(options, source),
  );
  return Buffer.from(bytes).toString('utf8');
}

/** Every word form of the dictionary, lowercase, from the cache or built once. */
export async function loadWordForms(
  options: LemmaSourceOptions,
  source: ArchiveSource = MORFOLOGIK_UKRAINIAN,
): Promise<Lexicon> {
  const name = `forms-${(source.url.split('/').pop() ?? 'dict').replace(/\.[a-z]+$/u, '')}.txt`;
  const bytes = await cached(options, name, async () => {
    const archive = await downloadVerified(options, source);
    options.log('Reading the word forms out of the dictionary (once; about 30 s)');
    const decoder = new TextDecoder();
    const forms = new Set<string>();
    for (const sequence of sequences(readZipEntry(archive, source.entry))) {
      const end = sequence.indexOf(SEPARATOR);
      if (end > 0) forms.add(decoder.decode(sequence.subarray(0, end)).toLocaleLowerCase('uk'));
    }
    return Buffer.from([...forms].join('\n'), 'utf8');
  });
  return new Set(Buffer.from(bytes).toString('utf8').split('\n'));
}

async function downloadVerified(
  { download, log }: LemmaSourceOptions,
  source: NomisOcrSource,
): Promise<Uint8Array> {
  log(`Downloading ${source.url}`);
  const bytes = await download(source.url);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== source.sha256) {
    throw new Error(`${source.url} has SHA-256 ${sha256}, not the pinned ${source.sha256}`);
  }
  return bytes;
}

/** `<cache>/idioms/<name>`, built and written once, read on every later run. */
async function cached(
  { cacheDir }: LemmaSourceOptions,
  name: string,
  build: () => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const path = join(cacheDir, 'idioms', name);
  if (existsSync(path)) return readFileSync(path);
  const bytes = await build();
  mkdirSync(dirname(path), { recursive: true });
  // Written aside and renamed, so a parallel run never reads half a file.
  const partial = `${path}.${String(process.pid)}.part`;
  writeFileSync(partial, bytes);
  renameSync(partial, path);
  return bytes;
}
