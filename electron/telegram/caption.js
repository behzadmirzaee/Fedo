// The text under a document in Telegram: its title, the first lines without Markdown marks, word count and time.
// Pure text work: no Electron, no files.

/** Telegram's own limit for a caption, counted after the HTML tags are read */
const CAPTION_MAX = 1024;
const TITLE_MAX = 120;
const PREVIEW_MAX = 420;
const PREVIEW_LINES = 4;
const RLM = '\u200F';
const RTL_LETTER = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
const FIRST_LETTER = /\p{L}/u;

/** a tag Fedo shows for what it means (simple-tags.ts); its name is not a word */
const SIMPLE_TAG = /(?<!\\)<(kbd|sup|sub|mark|u|b|i)>(?=\S)([^<]*[^<\s])<\/\1>/g;

/** @param {string} text */
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Telegram takes a line's direction from its first strong letter; in Fedo any Persian letter makes a line
 * right-to-left. A line that starts with an English word gets an invisible mark so both agree.
 * @param {string} line
 */
function withDirection(line) {
  if (!RTL_LETTER.test(line)) return line;
  const first = line.match(FIRST_LETTER);
  return first && RTL_LETTER.test(first[0]) ? line : RLM + line;
}

/**
 * @param {string} text
 * @param {number} max
 */
function shorten(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  // never end on half of an emoji
  return (space > max * 0.6 ? cut.slice(0, space) : cut.replace(/[\uD800-\uDBFF]$/, '')).trimEnd() + '…';
}

/** @param {string} md */
const withoutFrontMatter = (md) => md.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');

/**
 * One line of Markdown as plain text.
 * @param {string} line
 */
function plainLine(line) {
  return line
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:>\s?)+/, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '• ')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/(\*\*|__|~~|`+)(.*?)\1/g, '$2')
    .replace(/(?<![\\~])~([\p{L}\p{N}](?:[^\s~\\]*[\p{L}\p{N}])?)~(?!~)/gu, '$1')
    .replace(/(^|[\s(«"])[*_]([^*_]+)[*_](?=$|[\s).,،؛:!?؟»"])/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!~|>$])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The document's readable lines, its first heading apart: code, tables, rules and pictures are left out.
 * @param {string} md
 */
function readableLines(md) {
  const body = withoutFrontMatter(md)
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm, '')
    .replace(/^\$\$[\s\S]*?^\$\$[ \t]*$/gm, '');
  let title = '';
  const lines = [];
  for (const raw of body.split(/\r?\n/)) {
    if (/^\s*\|/.test(raw) || /^\s*(?:[-*_]\s*){3,}$/.test(raw)) continue;
    const text = plainLine(raw);
    if (!text || text === '•') continue;
    if (!title && /^\s*#{1,6}\s/.test(raw)) { title = text; continue; }
    lines.push(text);
  }
  return { title, lines };
}

/**
 * Counted the same way as the number in Fedo's status bar.
 * @param {string} md
 */
function wordCount(md) {
  const text = withoutFrontMatter(md).replace(SIMPLE_TAG, '$2').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\]\([^)]*\)/g, ' ').replace(/[#>*_`~|[\]-]/g, ' ');
  return (text.match(/[\p{L}\p{N}\u200C'’]+/gu) || []).length;
}

/**
 * @param {number} words
 * @param {number} images
 * @param {Date} when
 * @param {boolean} persian
 */
function footer(words, images, when, persian) {
  const locale = persian ? 'fa-IR' : 'en-US';
  const count = new Intl.NumberFormat(locale).format(words);
  const pictures = new Intl.NumberFormat(locale).format(images);
  const day = new Intl.DateTimeFormat(locale, persian ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' }).format(when);
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(when);
  const parts = persian
    ? [`${count} کلمه`, images ? `${pictures} عکس` : '', `ذخیره: ${day}، ${time}`]
    : [`${count} ${words === 1 ? 'word' : 'words'}`, images ? `${pictures} ${images === 1 ? 'image' : 'images'}` : '', `Saved: ${day}, ${time}`];
  return parts.filter(Boolean).join(' · ');
}

/**
 * @param {{ md: string, fileName: string, savedAt: Date, images?: number }} doc `images` that travel with it
 * @returns {string} HTML for Telegram, within its limit
 */
function buildCaption({ md, fileName, savedAt, images = 0 }) {
  const { title, lines } = readableLines(md);
  const name = shorten(title || fileName.replace(/\.[^.]+$/, ''), TITLE_MAX);
  const foot = footer(wordCount(md), images, savedAt, RTL_LETTER.test(name + lines.slice(0, PREVIEW_LINES).join(' ')));
  const room = Math.min(PREVIEW_MAX, CAPTION_MAX - name.length - foot.length - 16);
  const shown = shorten(lines.slice(0, PREVIEW_LINES).join('\n'), room);
  const more = lines.length > PREVIEW_LINES && !shown.endsWith('…') ? '…' : '';
  const head = `<b>${escapeHtml(withDirection('📄 ' + name))}</b>`;
  const preview = shown ? (shown + more).split('\n').map((line) => escapeHtml(withDirection(line))) : [];
  return [head, ...preview, escapeHtml(foot)].join('\n');
}

module.exports = { buildCaption, CAPTION_MAX };
