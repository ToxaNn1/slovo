/** A sentence that ends early in the room is dropped for the words after it, so the meaning keeps most of the room. */
const SENTENCE_FLOOR = 0.4;

/**
 * A text of at most about `room` characters for a wallpaper, where a long
 * meaning has no room to scroll: the whole text when it fits, else up to the
 * last sentence that ends within the room, else up to the last whole word
 * with «…». A word is never broken, so a first word longer than the room
 * stays whole, with «…» after it.
 */
export function shortenAtBoundary(text: string, room: number): string {
  const whole = text.trim().replace(/\s+/g, ' ');
  if (whole.length <= room) return whole;
  const head = whole.slice(0, room + 1);
  const sentenceEnd = Math.max(...[...head.matchAll(/[.!?…](?=\s)/gu)].map(({ index }) => index));
  if (sentenceEnd >= room * SENTENCE_FLOOR) return whole.slice(0, sentenceEnd + 1);
  const space = head.lastIndexOf(' ');
  const words = space > 0 ? whole.slice(0, space) : (whole.split(' ')[0] ?? whole);
  return `${words.replace(/[\s,;:—–-]+$/u, '')}…`;
}
