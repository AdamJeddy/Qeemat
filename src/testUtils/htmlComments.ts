/**
 * Test helper: remove HTML comments with a small scanner so fixture tests do
 * not depend on a regex tag-stripping pass.
 */
export function withoutComments(html: string): string {
  let output = '';
  let cursor = 0;
  while (cursor < html.length) {
    const start = html.indexOf('<!--', cursor);
    if (start === -1) {
      output += html.slice(cursor);
      break;
    }
    output += html.slice(cursor, start);
    const end = html.indexOf('-->', start + 4);
    if (end === -1) {
      break;
    }
    cursor = end + 3;
  }
  return output;
}
