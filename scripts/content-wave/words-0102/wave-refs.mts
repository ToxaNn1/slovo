/**
 * 23.12: a СУМ-11 article that only says «Те саме, що X.» or «Див. X.» gets X's own Definition from СУМ-11 in
 * place of the reference, so the conveyor can write the card from it. X's sense number is kept; one more
 * reference on the way is followed; a target with no plain Definition leaves the article as it was.
 * Diminutives, «Дія за знач.», «Прикм. до» and the like stay references: a clear derivative is no Word.
 */
const R = new URL('../../../tools/sourcing/src/', import.meta.url).href;
const { sumCrossReference } = await import(R + 'index.ts');
const { parseSumDumpArticles } = await import(R + 'sum-dump.ts');
const { isCrossReference } = await import(R + 'word-filters.ts');
const { unstressed } = await import(R + 'text.ts');
export type Article = (lemma: string) => string | undefined;
const REF = /(?:Те саме,? що|Див\.)(?:\s|<\/?(?:i|b|span|font|sup)[^>]*>)+([\p{L}\p{M}'’ʼ-]+)((?:\s|<\/?(?:i|b|span|font|sup)[^>]*>)*\d+)?[^.<]*\.?/iu;
/** The Lemma pointed at, its Definition and the article with it, or undefined. */
export function followed(sum: Article, lemma: string): { target: string; text: string; html: string } | undefined {
  if (sumCrossReference(sum, lemma) === undefined) return undefined;
  const html = sum(lemma)!;
  const first = REF.exec(html);
  // Only the article's own first Definition: a reference deeper in the article explains another sense.
  const own = parseSumDumpArticles(html, lemma)[0]?.definitions[0]?.text ?? '';
  if (first === null || !/^(?:[\p{L}-]+\.,?\s*)*?(?:Те саме,? що|Див\.)/iu.test(own)) return undefined;
  // The article's first reference must be that Definition's own, not one of a set phrase further on.
  if (unstressed(REF.exec(own)?.[1] ?? '') !== unstressed(first[1]!)) return undefined;
  let target = unstressed(first[1]!).normalize('NFC'), sense = Number(/\d+/.exec(first[2] ?? '')?.[0] ?? 1);
  for (let step = 0; step < 2; step++) {
    if (target === lemma) return undefined;
    const page = sum(target); if (page === undefined) return undefined;
    const articles = parseSumDumpArticles(page, target);
    // Two homonyms: the reference does not always say which one, so it is no safe text.
    if (articles.length !== 1) return undefined;
    const text = (articles[0].definitions[sense - 1] ?? articles[0].definitions[0])?.text;
    if (text === undefined) return undefined;
    if (!isCrossReference(text)) {
      // The reference's own full stop may stand behind a closing tag: one stop is enough.
      const at = REF.exec(html)!, tail = html.slice(at.index + at[0].length).replace(/^((?:<[^>]*>|\s)*)\./, '$1');
      return { target, text, html: html.slice(0, at.index) + text.replace(/[<>&]/g, '').replace(/[.\s]*$/, '.') + tail };
    }
    const next = REF.exec(text); if (next === null) return undefined;
    target = unstressed(next[1]!).normalize('NFC'); sense = Number(next[2] ?? 1);
  }
  return undefined;
}
export const withRefs = (sum: Article): Article => (lemma) => followed(sum, lemma)?.html ?? sum(lemma);
