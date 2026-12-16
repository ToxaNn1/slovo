/**
 * A value as JSON to inline in a `<script>`: a JSON-LD data block or a
 * script that reads it as a literal. Every `<` is written as `<`,
 * which JSON and JavaScript read back the same, so no text can close the
 * script element or open a comment in it. The one way the site inlines JSON.
 */
export function inlineJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
