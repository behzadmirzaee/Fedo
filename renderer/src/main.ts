import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/500.css';
import '@fontsource/vazirmatn/600.css';
import '@fontsource/vazirmatn/700.css';
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource/noto-naskh-arabic/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@milkdown/crepe/theme/common/style.css';
import './themes.css';
import './style.css';
import './chrome.css';
import './blocks.css';
import './shelf.css';
import './recent-list.css';
import './telegram.css';
import './settings.css';
import './messages.css';
import './width.css';

import vazAr400 from '@fontsource/vazirmatn/files/vazirmatn-arabic-400-normal.woff2?url';
import vazAr700 from '@fontsource/vazirmatn/files/vazirmatn-arabic-700-normal.woff2?url';
import vazAr500 from '@fontsource/vazirmatn/files/vazirmatn-arabic-500-normal.woff2?url';
import vazAr600 from '@fontsource/vazirmatn/files/vazirmatn-arabic-600-normal.woff2?url';
import naskhAr400 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2?url';
import naskhAr700 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff2?url';
import vazLa400 from '@fontsource/vazirmatn/files/vazirmatn-latin-400-normal.woff2?url';
import vazLa500 from '@fontsource/vazirmatn/files/vazirmatn-latin-500-normal.woff2?url';
import vazLa600 from '@fontsource/vazirmatn/files/vazirmatn-latin-600-normal.woff2?url';
import vazLa700 from '@fontsource/vazirmatn/files/vazirmatn-latin-700-normal.woff2?url';

// Monospace fonts draw Persian letters disconnected. "NvArabic" covers only Persian/Arabic
// characters and sits first in the code font stack, so code stays monospace and Persian stays readable.
const AR_RANGE = 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F';
for (const [url, weight] of [[vazAr400, '400'], [vazAr700, '700']]) {
  const f = new FontFace('NvArabic', `url(${url})`, { weight, unicodeRange: AR_RANGE });
  document.fonts.add(f);
  f.load().catch(() => {});
}

// Separate Persian and English fonts: the document font stack is «Persian font limited to Persian letters»,
// then the English font, then the Persian font in full. "NvFa-<family>" is that Persian-letters-only copy;
// the bundled fonts get theirs here, Windows fonts get one on demand (faOnly in fonts.ts).
window.__nvFaFaces = new Set();
const faAlias = (family, list) => {
  for (const [url, weight] of list) {
    const f = new FontFace('NvFa-' + family, `url(${url})`, { weight, unicodeRange: AR_RANGE });
    document.fonts.add(f);
    f.load().catch(() => {});
  }
  window.__nvFaFaces.add(family);
};
faAlias('Vazirmatn', [[vazAr400, '400'], [vazAr500, '500'], [vazAr600, '600'], [vazAr700, '700']]);
faAlias('Noto Naskh Arabic', [[naskhAr400, '400'], [naskhAr700, '700']]);

// English interface: many Persian fonts (Dana, IRANYekan and other "FaNum" fonts) draw 0-9 as Persian digits.
// "NvLatinDigits" covers only 0-9 and goes first in the UI font stack in English, so numbers stay Latin.
for (const [url, weight] of [[vazLa400, '400'], [vazLa500, '500'], [vazLa600, '600'], [vazLa700, '700']]) {
  const f = new FontFace('NvLatinDigits', `url(${url})`, { weight, unicodeRange: 'U+0030-0039' });
  document.fonts.add(f);
  f.load().catch(() => {});
}

// Optional licensed fonts: any of these files placed in renderer/fonts/ is bundled and offered in the
// font picker. They are not part of the public repository, so the app must work without them.
const OPTIONAL_FONTS = { DanaVF: 'Dana', IRANSansXVF: 'IRANSansX', IRANYekanXVF: 'IRANYekanX' };
const localFonts = import.meta.glob('../fonts/*.woff2', { eager: true, query: '?url', import: 'default' });
window.__nvFonts = [];
for (const [path, url] of Object.entries(localFonts)) {
  const family = OPTIONAL_FONTS[path.split('/').pop().replace(/\.woff2$/, '')];
  if (!family) continue;
  const f = new FontFace(family, `url(${url})`, { weight: '100 900', display: 'swap' });
  document.fonts.add(f);
  f.load().catch(() => {});
  window.__nvFonts.push(family);
  faAlias(family, [[url, '100 900']]);
}

async function boot() {
  if (!window.api) {
    // running in a plain browser (development / tests): use an in-memory backend
    const { installShim } = await import('./shim.js');
    installShim();
  }
  const { start } = await import('./app.js');
  await start();
  window.__nvReady = true;
}
boot();
