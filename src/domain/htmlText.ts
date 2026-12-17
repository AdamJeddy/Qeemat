/**
 * Small HTML-to-text utilities for parser input. They are not HTML
 * sanitizers: output is only used as plain text for matching or displayed
 * through text components, never injected as markup.
 *
 * These helpers walk the markup instead of applying regex-based tag
 * stripping so malformed or nested-looking tags cannot reconstruct markup.
 */

const DEFAULT_BLOCK_TAGS = ['script', 'style', 'template'] as const;
type BlockTag = (typeof DEFAULT_BLOCK_TAGS)[number];

function isTagBoundary(value: string | undefined): boolean {
  return value === undefined || value === '>' || value === '/' || /\s/.test(value);
}

function skipBlock(html: string, lower: string, openStart: number, tag: string): number {
  const openEnd = html.indexOf('>', openStart + 1);
  if (openEnd < 0) {
    return html.length;
  }
  if (html[openEnd - 1] === '/') {
    return openEnd + 1;
  }
  let searchFrom = openEnd + 1;
  while (searchFrom < lower.length) {
    const closeStart = lower.indexOf(`</${tag}`, searchFrom);
    if (closeStart < 0) {
      return html.length;
    }
    if (isTagBoundary(lower.charAt(closeStart + 2 + tag.length))) {
      const closeEnd = html.indexOf('>', closeStart + 1);
      return closeEnd < 0 ? html.length : closeEnd + 1;
    }
    searchFrom = closeStart + 2;
  }
  return html.length;
}

function matchingBlockTag(lower: string, start: number, tags: readonly BlockTag[]): BlockTag | undefined {
  for (const tag of tags) {
    if (lower.startsWith(`<${tag}`, start) && isTagBoundary(lower.charAt(start + tag.length + 1))) {
      return tag;
    }
  }
  return undefined;
}

/** Remove complete script/style/template blocks while keeping other markup. */
export function stripHtmlBlocks(html: string, tags: readonly BlockTag[] = DEFAULT_BLOCK_TAGS): string {
  const lower = html.toLowerCase();
  let output = '';
  let index = 0;
  while (index < html.length) {
    const start = html.indexOf('<', index);
    if (start < 0) {
      output += html.slice(index);
      break;
    }
    output += html.slice(index, start);
    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4);
      if (end < 0) {
        output += html.slice(start);
        break;
      }
      output += html.slice(start, end + 3);
      index = end + 3;
      continue;
    }
    const block = matchingBlockTag(lower, start, tags);
    if (block) {
      index = skipBlock(html, lower, start, block);
      output += ' ';
      continue;
    }
    const end = html.indexOf('>', start + 1);
    if (end < 0) {
      output += html.slice(start);
      break;
    }
    output += html.slice(start, end + 1);
    index = end + 1;
  }
  return output;
}

/**
 * Convert an HTML fragment to plain text: comments and script/style/template
 * blocks are dropped, remaining tags become spaces, and text is preserved.
 */
export function htmlToText(html: string, tags: readonly BlockTag[] = DEFAULT_BLOCK_TAGS): string {
  const lower = html.toLowerCase();
  let output = '';
  let index = 0;
  while (index < html.length) {
    const start = html.indexOf('<', index);
    if (start < 0) {
      output += html.slice(index);
      break;
    }
    output += html.slice(index, start);
    if (html.startsWith('<!--', start)) {
      const end = html.indexOf('-->', start + 4);
      if (end < 0) {
        break;
      }
      output += ' ';
      index = end + 3;
      continue;
    }
    const block = matchingBlockTag(lower, start, tags);
    if (block) {
      index = skipBlock(html, lower, start, block);
      output += ' ';
      continue;
    }
    const end = html.indexOf('>', start + 1);
    if (end < 0) {
      output += html.slice(start);
      break;
    }
    output += ' ';
    index = end + 1;
  }
  return output;
}
