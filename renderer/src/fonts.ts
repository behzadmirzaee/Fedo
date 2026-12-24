import { t as tr } from './i18n.js';

export const FONTS = [
  { id: '', get name() { return tr('font.themeDefault'); } },
  { id: 'Vazirmatn', get name() { return tr('font.vazirmatn'); } },
  { id: 'Dana', get name() { return tr('font.dana'); }, optional: true },
  { id: 'IRANSansX', get name() { return tr('font.iransans'); }, optional: true },
  { id: 'IRANYekanX', get name() { return tr('font.iranyekan'); }, optional: true },
  { id: 'Noto Naskh Arabic', get name() { return tr('font.naskh'); } },
].filter((f) => !f.optional || (window.__nvFonts || []).includes(f.id));

let systemFonts: Promise<string[]> | null = null;
/**
 * The Windows font list; asked once and shared, since the first query can take a while.
 * Chromium only answers it during a click or key press, so a refused (empty) answer is not kept:
 * the next call, from a click, asks again.
 */
export function loadSystemFonts(): Promise<string[]> {
  if (!systemFonts) {
    const p = (async () => {
      try {
        const list = await window.queryLocalFonts();
        return [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
      } catch { return []; }
    })();
    systemFonts = p;
    void p.then((list) => { if (!list.length && systemFonts === p) systemFonts = null; });
  }
  return systemFonts;
}
export const fontStack = (id: string, fallback: string): string => `'${id.replace(/'/g, '')}', ${fallback}`;
export const DEFAULT_EN_FONT = 'Inter';
const quoted = (family: string): string => `'${family.replace(/'/g, '')}'`;
/** a document's font: Persian letters in the first one, everything else (Latin, digits) in the second */
export const docFontStack = (persian: string, english: string): string => `${quoted(faOnly(persian))}, ${quoted(english)}, ${quoted(persian)}, 'Segoe UI', system-ui, sans-serif`;
/** a copy of a Persian font limited to Persian letters ("NvFa-…"), so an English font with its own Persian
 *  letters (Segoe UI, Arial…) never draws the Persian text; bundled fonts have one already (main.js) */
export function faOnly(family: string): string {
  const faces = window.__nvFaFaces || new Set();
  if (!faces.has(family)) {
    try {
      const f = new FontFace('NvFa-' + family, `local('${family.replace(/'/g, '')}')`, { unicodeRange: 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F' });
      document.fonts.add(f);
      f.load().catch(() => {});
    } catch {}
    faces.add(family);
    window.__nvFaFaces = faces;
  }
  return 'NvFa-' + family;
}
