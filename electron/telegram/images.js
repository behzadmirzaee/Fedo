// The pictures a Markdown text points at: finding them, and pointing the text somewhere else.
// Pure text work apart from resolving a path; nothing here opens a file.

const path = require('path');
const { fileURLToPath } = require('url');

/** only pictures ever leave with a document, whatever else its text points at */
const PICTURE = /\.(?:png|jpe?g|jfif|gif|webp|svg|bmp|avif)$/i;
/** a folder on another computer: even asking for a file there would sign in to it */
const SHARED = /^[\\/]{2}/;
const FENCED = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm;
const INLINE_CODE = /(?<!`)(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g;
const MARKDOWN_IMAGE = /!\[(?:[^\]\\]|\\.)*\]\(\s*(<[^>\n]+>|(?:[^()\s\\]|\\.|\([^()\s]*\))+)/dg;
const HTML_IMAGE = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/dgi;

/** @typedef {{ start: number, end: number, raw: string }} ImageRef where an address stands in the text, and the address */

/**
 * Every image address in the text, first to last; code only shows Markdown, so it is left out.
 * @param {string} md
 * @returns {ImageRef[]}
 */
function imageRefs(md) {
  /** @param {string} code */
  const blank = (code) => ' '.repeat(code.length);
  const text = md.replace(FENCED, blank).replace(INLINE_CODE, blank);
  const refs = [];
  for (const pattern of [MARKDOWN_IMAGE, HTML_IMAGE]) {
    for (const match of text.matchAll(pattern)) {
      const span = match.indices?.[1] ?? match.indices?.[2];
      if (span) refs.push({ start: span[0], end: span[1], raw: md.slice(span[0], span[1]) });
    }
  }
  return refs.sort((a, b) => a.start - b.start);
}

/** @param {string} text */
function decoded(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

/**
 * The picture file an address stands for; null for anything on the web, on another computer or not a picture.
 * @param {string} raw
 * @param {string | null} folder the document's own folder, when it has one
 */
function imagePath(raw, folder) {
  const url = raw.replace(/^<|>$/g, '').replace(/\\([!-/:-@[-`{-~])/g, '$1');
  if (SHARED.test(decoded(url))) return null;
  let file;
  if (/^file:/i.test(url)) {
    try { file = fileURLToPath(url); } catch { return null; }
  } else if (/^[a-z]:[\\/]/i.test(url) || url.startsWith('/')) file = decoded(url);
  else if (/^[a-z][a-z\d+.-]*:/i.test(url) || !folder) return null;
  else file = path.resolve(folder, decoded(url));
  return SHARED.test(file) || !PICTURE.test(file) ? null : path.normalize(file);
}

/**
 * @param {string} md
 * @param {(ref: ImageRef) => string | null} addressFor null leaves an address as it is
 */
function pointImages(md, addressFor) {
  let out = '';
  let at = 0;
  for (const ref of imageRefs(md)) {
    const next = addressFor(ref);
    if (next === null) continue;
    out += md.slice(at, ref.start) + next;
    at = ref.end;
  }
  return out + md.slice(at);
}

module.exports = { imageRefs, imagePath, pointImages };
