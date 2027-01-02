// Pure text helpers for Markdown: no DOM, no app state.
import { splitFrontMatter } from './front-matter.js';
import { outsideCode, replaceLineTags } from './line-tags.js';
import { withoutSimpleTags } from './simple-tags.js';

/**
 * Words and visible characters of a document; code blocks, images and link targets are not counted.
 */
export function countWords(md: string): { words: number; chars: number } {
  const text = withoutSimpleTags(replaceLineTags(splitFrontMatter(md).body, ' ')).replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\]\([^)]*\)/g, ' ').replace(/[#>*_`~|[\]-]/g, ' ');
  const words = (text.match(/[\p{L}\p{N}‌'’]+/gu) || []).length;
  const chars = text.replace(/\s/g, '').length;
  return { words, chars };
}

const NAMED_FROM = 3;
/** whether there is enough to read for naming the document: `<br />`, tags and addresses are not words */
export function hasTextToName(md: string): boolean {
  const text = md.replace(/!?\[([^\]]*)\]\([^)]*\)/g, ' $1 ').replace(/<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/gi, ' ');
  return (text.match(/[\p{L}\p{N}\u200c'’]+/gu) ?? []).length >= NAMED_FROM;
}

/**
 * Markdown keeps an empty line typed with Enter as «<br />». That is right inside a .md file, but
 * pasted into Telegram or any chat it shows up as literal text: the copied plain text gets real line breaks.
 */
export function plainForClipboard(md: unknown): string {
  // code blocks are copied exactly; everything else loses Markdown's escapes
  return String(md).split(/(^```[^\n]*\n[\s\S]*?^```[ \t]*$)/m).map((part, i) => (i % 2 ? part : plainText(part))).join('');
}
function plainText(md: string): string {
  const BR = /^[ \t]*<br\s*\/?>[ \t]*$/i;
  const parts = md.split(/(\n{2,})/); // blocks, with the blank lines between them kept as they are
  let out = '';
  let sep = '';
  let extra = 0; // empty paragraphs between two blocks: one more blank line each
  for (let i = 0; i < parts.length; i++) {
    const block = parts[i] ?? '';
    if (i % 2) { sep = block; continue; }
    if (BR.test(block) || /^[ \t]*\\[ \t]*$/.test(block)) { extra++; continue; }
    if (out) out += sep + '\n'.repeat(extra);
    extra = 0;
    out += outsideCode(replaceLineTags(block, '\n'), (text) => text
      // a line break inside a paragraph is written «\» at the end of the line (or alone on a line)
      .replace(/(^|[^\\])\\[ \t]*$/gm, '$1')
      // escaped punctuation: «\*» → «*», «\\» → «\»
      .replace(/\\([\\`*_{}[\]()#+\-.!|<>~"'=:;,?@$%&^/])/g, '$1'));
  }
  return out;
}
/**
 * An empty paragraph (an extra Enter) is copied as «<p></p>», which Telegram and many other apps drop:
 * give it a line break so the blank line survives the paste.
 */
export function htmlForClipboard(html: unknown): string {
  return String(html).replace(/<p(\s[^>]*)?>\s*<\/p>/gi, (_m: string, attrs: string | undefined) => `<p${attrs || ''}><br></p>`);
}
