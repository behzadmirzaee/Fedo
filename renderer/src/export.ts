// Export the current document as standalone HTML or PDF
import katex from 'katex';
import katexCSS from 'katex/dist/katex.min.css?inline';
import { dirOfPlainLine, dirOfText } from './text-direction.js';
import { defaultTableDir } from './table-direction.js';
import { autoWidths, readableWidth, refitWidths } from './column-widths.js';
import { renderMermaid, sheetColors } from './mermaid-render.js';
import { ISOLATE_CSS, isolateAll, isolatePhrases, orderCodeLine, orderFormulas } from './ltr-isolate.js';
import { LINE_GAP_CSS, addLineGaps } from './line-gap.js';
import { captionImages } from './export-images.js';
import { EXPORT_THEMES } from './export-options.js';
import { isPlainLang } from './code-block-kinds.js';
import type { Room } from './block-room.js';
import { codeNeed, WIDE_STEPS } from './smart-width.js';
import { smartTextSize, smartTextWidth, setStep, widen, widenPicture } from './wide-blocks.js';
import type { TableSizing } from './table-columns.js';

const AUTO = 'p,h1,h2,h3,h4,h5,h6,li,ul,ol,blockquote,table,td,th,figcaption';

async function fontFaces() {
  // embed only the fonts this document actually uses, so the file looks the same anywhere
  const cs = getComputedStyle(document.documentElement);
  const used = (cs.getPropertyValue('--font-text') + ',' + cs.getPropertyValue('--font-head')).toLowerCase();
  const out = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const fam = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim().toLowerCase();
      if (!used.includes(fam)) continue;
      const w = r.style.getPropertyValue('font-weight').trim();
      if (!/^(400|700|normal|bold)$/.test(w) && !/\s/.test(w)) continue;
      const m = /url\(["']?([^"')]+\.woff2)["']?\)/.exec(r.style.getPropertyValue('src'));
      if (!m) continue;
      try {
        const url = new URL(m[1], sheet.href || location.href).href;
        const buf = await (await fetch(url)).arrayBuffer();
        let bin = '';
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        const css = r.cssText.replace(/url\([^)]*\)\s*format\(["']?woff2["']?\)|url\([^)]*\)/, `url(data:font/woff2;base64,${btoa(bin)}) format("woff2")`);
        out.push(css.replace(/,\s*url\([^)]*\.woff[^2][^)]*\)[^;,]*/g, ''));
      } catch {}
    }
  }
  return out.join('\n');
}

/**
 * Export colours. «light» (the default) is a plain white sheet with standard dark text, whatever theme the
 * app is in; «dark» is Fedo's own dark palette; «fedo» copies the theme the app shows right now.
 * Fonts, text size, line height and page width always come from the app.
 */
const PALETTES = {
  light: { '--bg': '#ffffff', '--fg': '#1d1d1f', '--muted': '#5f5f68', '--border': '#e6e6ea', '--panel': '#f4f4f7', '--code-bg': '#f3f4f6', '--quote': '#d0d7de', '--link': '#0066dd', '--accent': '#0066dd', '--mark': '#ffef9e' },
  dark: { '--bg': '#1e1f22', '--fg': '#dcdde1', '--muted': '#8b8f98', '--border': '#33353a', '--panel': '#252629', '--code-bg': '#2a2b2f', '--quote': '#4a4d55', '--link': '#79b8ff', '--accent': '#6ea8fe', '--mark': '#5b5019' },
};
const COLOR_VARS = ['--bg', '--fg', '--muted', '--border', '--panel', '--code-bg', '--quote', '--link', '--accent', '--mark'];
const LAYOUT_VARS = ['--font-text', '--font-head', '--font-code', '--text-size', '--line-height', '--page-width'];
/** is the sheet dark? (decides the mermaid theme and the dark twins of the text-colour palette) */
function isDarkSheet(theme) {
  if (theme === 'dark') return true;
  if (theme !== 'fedo') return false;
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = '#fff'; c.fillStyle = bg || '#fff';
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c.fillStyle);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}
/** the page of an HTML file; with the smart width its text is as wide as in the editor, though its margins are smaller */
function webPageWidth(): number {
  const text = smartTextWidth();
  if (text !== null) return text + PAGE_PADDING;
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--page-width')) || WEB_WIDTH;
}
function themeVars(theme) {
  const cs = getComputedStyle(document.documentElement);
  const pal = PALETTES[theme];
  const colors = COLOR_VARS.map((n) => `${n}: ${pal ? pal[n] : cs.getPropertyValue(n).trim()};`);
  const rest = LAYOUT_VARS.map((n) => `${n}: ${n === '--page-width' ? `${String(webPageWidth())}px` : cs.getPropertyValue(n).trim()};`);
  return [...colors, ...rest, `color-scheme: ${isDarkSheet(theme) ? 'dark' : 'light'};`].join(' ');
}
/** on a dark sheet each text-colour palette entry uses its dark twin, as the editor shows it */
const DARK_TWINS_CSS = `
.nv-color.has-bg { color: #1d1d1f; }
.nv-color.has-bg:is([data-bg="#FFF3B0" i], [data-bg="#FFE6CC" i], [data-bg="#D6F5DF" i], [data-bg="#DCEBFF" i], [data-bg="#FDE1EC" i], [data-bg="#ECECF0" i]) { color: inherit; }
.nv-color[data-bg="#FFF3B0" i] { background-color: #5C4B12 !important; }
.nv-color[data-bg="#FFE6CC" i] { background-color: #5E3A17 !important; }
.nv-color[data-bg="#D6F5DF" i] { background-color: #1E4A2E !important; }
.nv-color[data-bg="#DCEBFF" i] { background-color: #1B3A63 !important; }
.nv-color[data-bg="#FDE1EC" i] { background-color: #5A2440 !important; }
.nv-color[data-bg="#ECECF0" i] { background-color: #3A3A42 !important; }
.nv-color[data-c="#D93A3A" i] { color: #FF7B72 !important; }
.nv-color[data-c="#D9730D" i] { color: #FFA657 !important; }
.nv-color[data-c="#B7791F" i] { color: #D9A55B !important; }
.nv-color[data-c="#2F9E5A" i] { color: #56D37E !important; }
.nv-color[data-c="#2F6FDD" i] { color: #6CB0FF !important; }
.nv-color[data-c="#8E5BD9" i] { color: #C39BFF !important; }
.nv-color[data-c="#D6407F" i] { color: #FF7EB6 !important; }
.nv-color[data-c="#6E6E78" i] { color: #A3A3AE !important; }
`;

const BASE_CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: var(--font-text); font-size: var(--text-size); line-height: var(--line-height); }
article { max-width: var(--page-width); margin: 0 auto; padding: 48px 40px; }
:where([dir]:not(svg *, figcaption)) { text-align: start; }
:is(td, th)[dir='rtl']:not([style*='text-align']) > p { text-align: right; }
:is(td, th)[style*='text-align'] > p { text-align: inherit; }
h1, h2, h3, h4, h5, h6 { font-family: var(--font-head); line-height: 1.5; margin: 1.4em 0 0.5em; }
h1 { font-size: 2em; } h2 { font-size: 1.55em; } h3 { font-size: 1.3em; }
a { color: var(--link); }
sub { font-size: 0.72em; line-height: 0; vertical-align: -0.3em; }
sup { font-size: 0.72em; line-height: 0; vertical-align: 0.45em; }
mark[data-nv-tag] { color: inherit; background: var(--mark); border-radius: 0.2em; padding: 0.08em 0.16em; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
kbd[data-nv-tag] { font-family: 'Segoe UI', var(--font-text), system-ui, sans-serif; font-size: 0.78em; font-weight: 500; line-height: 1; vertical-align: 0.06em; margin-inline: 0.1em; padding: 0.16em 0.48em; border-radius: 0.36em;
  background: color-mix(in srgb, var(--fg) 6%, var(--bg)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fg) 13%, transparent), 0 0.12em 0 color-mix(in srgb, var(--fg) 24%, var(--bg));
  -webkit-box-decoration-break: clone; box-decoration-break: clone; }
img { max-width: 100%; }
@media screen { article > [data-wide] { margin-inline: min(0px, calc((100% - min(var(--wide), 100vw - 80px)) / 2)); } }
[data-wide='mid'] { --wide: 150%; }
[data-wide='large'] { --wide: 225%; }
[data-wide='picture'] { --wide: calc(var(--text-size) * 51); }
[data-wide='full'] { --wide: 100vw; }
figure { margin: 1.2em 0; text-align: center; break-inside: avoid; }
figure img { display: block; margin: 0 auto; }
figcaption { margin-top: 0.5em; color: var(--muted); font-size: 0.92em; text-align: center; }
blockquote { margin: 1em 0; padding-inline-start: 20px; border-inline-start: 4px solid var(--quote); color: var(--muted); }
code { font-family: var(--font-code); background: var(--code-bg); padding: 0.1em 0.35em; border-radius: 4px; font-size: 0.9em; unicode-bidi: isolate; direction: ltr; }
code[dir='rtl'] { direction: rtl; }
pre { direction: ltr; text-align: left; background: var(--code-bg); padding: 14px 16px; border-radius: 8px; overflow: auto; }
pre code { background: none; padding: 0; }
pre .tl { display: block; text-align: start; }
pre .tl:empty::before { content: '\\200b'; }
pre.nv-text, pre.nv-wrap { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; overflow: visible; }
pre.nv-num { padding-inline-start: 0; }
pre.nv-num code { display: block; counter-reset: ln; }
pre.nv-num .ln { display: block; position: relative; padding-left: 3.4em; }
pre.nv-num .ln::before { counter-increment: ln; content: counter(ln); position: absolute; left: 0; width: 2.4em; text-align: right; color: var(--muted); opacity: 0.75; user-select: none; }
@media print { pre { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; overflow: visible; } }
table { border-collapse: separate; border-spacing: 0; margin: 1.2em 0; background: var(--panel); border-radius: 12px; padding: 0 4px 4px; break-inside: auto; }
table.nv-cols { width: 100%; table-layout: fixed; }
.nv-cols :is(td, th) { overflow-wrap: anywhere; }
.nv-scroll { overflow-x: auto; }
table.nv-tight { table-layout: auto; }
.nv-tight :is(td, th) { overflow-wrap: break-word; padding: 0.45em 0.6em; }
.nv-tight.nv-break :is(td, th) { overflow-wrap: anywhere; }
td, th { border: 0; padding: 6px 12px; }
th { color: var(--muted); font-weight: 500; font-size: 0.94em; position: relative; }
th + th::before { content: ''; position: absolute; inset-inline-start: 0; top: 50%; width: 1px; height: 14px; margin-top: -7px; background: var(--border); }
td { background: var(--bg); border-top: 1px solid var(--border); }
tr:first-child + tr > td { border-top: 0; }
tr:first-child + tr > td:first-child { border-start-start-radius: 9px; }
tr:first-child + tr > td:last-child { border-start-end-radius: 9px; }
tr:last-child > td:first-child { border-end-start-radius: 9px; }
tr:last-child > td:last-child { border-end-end-radius: 9px; }
hr { border: 0; border-top: 1px solid var(--border); margin: 2em 0; }
.nv-color.has-bg { border-radius: 3px; padding-block: 1px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
li[data-checked] { list-style-type: '☐  '; }
li[data-checked='true'] { list-style-type: '☑  '; }
.katex { direction: ltr; unicode-bidi: isolate; }
.katex-display { direction: ltr; }
.math-block { margin: 1.2em 0; text-align: center; overflow-x: auto; overflow-y: hidden; }
@media print { .math-block { overflow: visible; } }
.mermaid { margin: 1.4em 0; text-align: center; break-inside: avoid; }
h1, h2, h3, h4, h5, h6 { break-after: avoid; }
.mermaid { break-inside: avoid; }
.mermaid svg { max-width: 100%; height: auto; direction: ltr; text-align: left; white-space: normal; line-height: normal; letter-spacing: normal; word-spacing: normal; }
.mermaid svg foreignObject { overflow: visible; }
.mermaid svg :is(p, span, div) { line-height: 1.5; margin: 0; }
.mermaid svg foreignObject p:not([dir]) { unicode-bidi: plaintext; }
html { background: var(--bg); }
@page { margin: 0; }
@media print { article { max-width: none; padding: 18mm 16mm; -webkit-box-decoration-break: clone; box-decoration-break: clone; } html.continuous article { padding: 40px 48px; } html.continuous body { margin: 0; } }
html.continuous article { max-width: none; padding: 40px 48px; }
html.continuous { overflow: hidden; }
`;

/** the colours of the exported sheet, for diagrams */
function exportColors(theme: string) {
  const app = getComputedStyle(document.documentElement);
  const palette: Record<string, string> | undefined = PALETTES[theme];
  return sheetColors((name) => palette?.[name] ?? app.getPropertyValue(name), isDarkSheet(theme));
}

async function renderMermaidBlocks(doc: Document, theme: string) {
  const blocks = [...doc.querySelectorAll('pre[data-language="mermaid" i], pre code.language-mermaid')].map((n) => n.closest('pre'));
  if (!blocks.length) return;
  const colors = exportColors(theme);
  // the sheet has no grey block behind a diagram: it sits on the page itself
  colors.panel = colors.bg;
  for (const pre of blocks) {
    try {
      // same font and sizing as the editor's picture
      const svg = await renderMermaid(pre.textContent ?? '', colors);
      const div = doc.createElement('div');
      div.className = 'mermaid';
      div.innerHTML = svg;
      pre.replaceWith(div);
    } catch { /* a broken diagram stays as its code */ }
  }
}

/** A4 minus the page's side padding, in CSS pixels */
const PAPER_WIDTH = 672;
/** how much a formula wider than the paper must shrink to fit on it whole */
function fitScale(markup: string): number {
  const probe = document.createElement('div');
  probe.className = 'nv-mmd-measure';
  probe.style.cssText = 'width: max-content; font-size: var(--text-size)';
  probe.innerHTML = markup;
  document.body.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width > PAPER_WIDTH ? PAPER_WIDTH / width : 1;
}

function renderMath(doc: Document, onPaper: boolean) {
  const draw = (n: Element, tex: string, block: boolean) => {
    const wrap = doc.createElement(block ? 'div' : 'span');
    try {
      wrap.innerHTML = katex.renderToString(tex, { displayMode: block, throwOnError: true });
      if (block) {
        wrap.className = 'math-block';
        const scale = onPaper ? fitScale(wrap.innerHTML) : 1;
        if (scale < 1) wrap.style.fontSize = `${String(Math.floor(scale * 100))}%`;
      }
    } catch {
      // a formula that can't be drawn is printed as its source, without error colours
      wrap.append(Object.assign(doc.createElement('code'), { textContent: tex }));
    }
    n.replaceWith(wrap);
  };
  doc.querySelectorAll('[data-type="math_inline"], [data-type="math_block"], span.math, div.math').forEach((n) => {
    draw(n, n.getAttribute('data-value') || n.textContent || '', n.getAttribute('data-type') === 'math_block' || n.tagName === 'DIV');
  });
  // block formulas are stored as code blocks in Crepe
  doc.querySelectorAll('pre[data-language="latex" i]').forEach((pre) => { draw(pre, pre.textContent ?? '', true); });
}

/** the width of a web page when the document doesn't say, in CSS pixels */
const WEB_WIDTH = 860;
const PAGE_PADDING = 80;
/** the smallest text of a table that is too wide for paper, where nothing scrolls */
const MIN_TABLE_TEXT = 0.6;
const TRAY = 8;
/** tables keep the columns they have on screen; one too wide for the page scrolls on the web and gets smaller text on paper */
function sizeTables(doc: Document, sizings: TableSizing[], onPaper: boolean) {
  const tables = [...doc.querySelectorAll('table')];
  if (tables.length !== sizings.length) return;
  const page = webPageWidth();
  tables.forEach((table, i) => {
    const { needs = [], hand = null, step: shown = null } = sizings[i] ?? {};
    if (!needs.length || needs.length !== table.rows[0]?.cells.length) return;
    // a table inside a list or a quote stays there: only the editor knows how far it stands from the text
    const step = onPaper || table.parentElement?.tagName !== 'ARTICLE' ? null : shown;
    const wide = (page - PAGE_PADDING) * (step ? Math.min(WIDE_STEPS[step], WIDE_STEPS.large) : 1);
    const room = (onPaper ? PAPER_WIDTH : wide) - TRAY;
    const least = needs.map(readableWidth);
    const widths = hand ? refitWidths(hand, least, Math.max(room, sum(least))) : autoWidths(needs, room);
    const total = sum(widths);
    table.classList.add('nv-cols');
    if (onPaper && total > room + 1) {
      const scale = Math.max(MIN_TABLE_TEXT, room / total);
      // the browser finds the best split here; words break only when even the longest ones don't fit side by side
      table.classList.add('nv-tight');
      if (sum(needs.map((n) => n.word)) * scale > room) table.classList.add('nv-break');
      table.style.fontSize = `${String(Math.round(scale * 100))}%`;
      return;
    }
    const cols = doc.createElement('colgroup');
    cols.append(...widths.map((w) => { const col = doc.createElement('col'); col.style.width = `${(w / total * 100).toFixed(2)}%`; return col; }));
    table.prepend(cols);
    if (onPaper) return;
    const box = doc.createElement('div');
    box.className = 'nv-scroll';
    if (step) box.dataset.wide = step;
    // a sideways-scrolling table starts at its own first column
    box.dir = table.dir;
    table.style.minWidth = `${String(Math.max(sum(least), total > room + 1 ? total : 0) + TRAY)}px`;
    table.replaceWith(box);
    box.append(table);
  });
}
/** a web page with the smart width: its pictures, diagrams and code get the room they have in the editor (tables: sizeTables) */
function widenForWeb(doc: Document, size: number, rooms: readonly (Room | null)[]) {
  const blocks = [...doc.querySelectorAll<HTMLElement>('article > *')];
  const chosen = blocks.length === rooms.length ? rooms : [];
  blocks.forEach((block, i) => {
    const room = chosen[i];
    if (room) setStep(block, room === 'wide' ? 'full' : null);
    else if (block.tagName === 'FIGURE') widenPicture(block, parseFloat(block.querySelector('img')?.style.width ?? '') || 0);
    else if (block.className === 'mermaid') widen(block, parseFloat(block.querySelector('svg')?.style.maxWidth ?? '') || 0);
    else if (block.matches('pre.nv-num')) widen(block, codeNeed([...block.querySelectorAll('.ln')].map((line) => line.textContent).join('\n'), size));
  });
}
const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);

/** numbers beside the lines of real code; a long line wraps and keeps its number on its first row */
function numberLines(pre: HTMLElement) {
  const doc = pre.ownerDocument;
  const lines = (pre.textContent ?? '').replace(/\n$/, '').split('\n');
  const code = doc.createElement('code');
  code.append(...lines.map((line) => Object.assign(doc.createElement('span'), { className: 'ln', textContent: line || '\u200b' })));
  code.querySelectorAll('.ln').forEach(orderCodeLine);
  pre.replaceChildren(code);
  pre.classList.add('nv-num');
}

/** a text block: every line follows its own words, a line without letters follows the block */
function orderLines(pre: HTMLElement) {
  const doc = pre.ownerDocument;
  const text = (pre.textContent ?? '').replace(/\n$/, '');
  const block = dirOfText(text) ?? 'ltr';
  const code = doc.createElement('code');
  code.append(...text.split('\n').map((line) => {
    const row = Object.assign(doc.createElement('span'), { className: 'tl', dir: dirOfPlainLine(line) ?? block, textContent: line });
    if (row.dir === 'rtl') isolatePhrases(row);
    else orderCodeLine(row);
    return row;
  }));
  pre.replaceChildren(code);
}

/** a tab with a forced direction: every block starts on that side, words keep their own order */
const FORCED_CSS = (side) => `
p:not(:where(svg *)), h1, h2, h3, h4, h5, h6, li, td, th { text-align: ${side === 'rtl' ? 'right' : 'left'}; }
pre.nv-text .tl { text-align: ${side === 'rtl' ? 'right' : 'left'}; }
`;
/** the soft image frame (#82): rounded corners everywhere; the shadow only on screen, since it prints as a grey smudge */
const IMG_FRAME_CSS = (shadow: boolean) => `
img { border-radius: 8px; ${shadow ? 'box-shadow: 0 0 0 1px color-mix(in srgb, var(--fg) 7%, transparent), 0 1px 2px rgba(0, 0, 0, 0.07), 0 6px 18px rgba(0, 0, 0, 0.1);' : ''} }
`;
interface ExportJob {
  kind: string;
  layout: string;
  html: string;
  title: string;
  baseDir: string;
  align?: string;
  docPath?: string | null;
  directPath?: string;
  theme?: string;
  imgFrame?: boolean;
  /** each table's columns, in document order */
  tables?: TableSizing[];
  /** the width chosen for each block of the page, in document order */
  rooms?: (Room | null)[];
  /** how wide each image block is on screen, in document order; 0 when it isn't known */
  imageWidths?: number[];
  /** the whole address of a picture; the document and the PDF may be in different folders */
  pictureAt?: (src: string) => string;
  /** gives an HTML file's pictures their place beside it, and the page with their addresses */
  picturesBeside?: (page: string) => Promise<string>;
}
export async function exportDocument({ kind, layout, html, title, baseDir, align = 'auto', docPath, directPath, theme = 'light', imgFrame = false, tables = [], rooms = [], imageWidths = [], pictureAt, picturesBeside }: ExportJob) {
  if (!EXPORT_THEMES.some((x) => x === theme)) theme = 'light';
  const dark = isDarkSheet(theme);
  const force = align === 'rtl' || align === 'ltr' ? align : null;
  const doc = new DOMParser().parseFromString(`<article>${html}</article>`, 'text/html');
  captionImages(doc, imageWidths);
  if (pictureAt && kind === 'pdf') doc.querySelectorAll('img').forEach((image) => { image.setAttribute('src', pictureAt(image.getAttribute('src') ?? '')); });
  doc.querySelectorAll(AUTO).forEach((n) => {
    const c = doc.importNode(n, true);
    c.querySelectorAll('code, pre').forEach((x) => x.remove());
    // forced: lists, quotes and tables start on that side; lines keep their own direction and only align there
    const box = /^(UL|OL|BLOCKQUOTE|TABLE)$/.test(n.nodeName) || (/^(LI|TD|TH)$/.test(n.nodeName) && n.querySelector(':scope > p'));
    const side = force ?? (/^(TABLE|TD|TH)$/.test(n.nodeName) ? defaultTableDir() : null);
    const d = side && box ? side : dirOfText(c.textContent);
    if (d) n.setAttribute('dir', d);
  });
  isolateAll(doc);
  addLineGaps(doc);
  sizeTables(doc, tables, kind === 'pdf');
  renderMath(doc, kind === 'pdf');
  orderFormulas(doc);
  await renderMermaidBlocks(doc, theme);
  // code blocks: real code stays LTR; plain-text blocks follow their text. Nothing scrolls on paper.
  doc.querySelectorAll('pre').forEach((n) => {
    const plain = isPlainLang(n.getAttribute('data-language') || '');
    n.setAttribute('dir', plain && force ? force : 'ltr');
    if (plain) { n.classList.add('nv-text'); orderLines(n); } else numberLines(n);
    if (kind === 'pdf') n.classList.add('nv-wrap');
  });
  const size = smartTextSize();
  if (kind === 'html' && size !== null) widenForWeb(doc, size, rooms);
  const fonts = await fontFaces();
  const plainText = doc.body.textContent || '';
  const docLang = /[A-Za-z]/.test(plainText) && !/[\u0600-\u06FF]/.test(plainText) ? 'en' : 'fa';
  const page = `<!doctype html>
<html lang="${docLang}" dir="${baseDir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title.replace(/</g, '&lt;')}</title>
<style>${fonts}</style>
<style>${katexCSS.replace(/url\([^)]*\)\s*format\(["']?(woff|truetype)["']?\),?/g, '')}</style>
<style>:root { ${themeVars(theme)} } ${BASE_CSS}${ISOLATE_CSS}${LINE_GAP_CSS}${dark ? DARK_TWINS_CSS : ''}${force ? FORCED_CSS(force) : ''}${imgFrame ? IMG_FRAME_CSS(kind === 'html') : ''}</style>
</head>
<body>${doc.body.innerHTML}</body>
</html>`;
  const dir = docPath ? docPath.replace(/[\\/][^\\/]*$/, '') : null;
  if (kind === 'html') return window.api.exportHTML(await picturesBeside?.(page) ?? page, (dir ? dir + '/' : '') + title + '.html', directPath);
  return window.api.exportPDF(page, (dir ? dir + '/' : '') + title + '.pdf', dir, layout, directPath);
}
