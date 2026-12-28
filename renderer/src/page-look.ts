// How the page looks: the theme, the fonts and sizes, and the colours of the native title bar.
import { fitCodeBlocks, redrawDiagrams } from './code-block.js';
import { DEFAULT_EN_FONT, docFontStack, fontStack } from './fonts.js';
import { getLang } from './i18n.js';
import { fitLatinLabels } from './label-ink.js';
import { fitMessageInk } from './message-ink.js';
import type { FontChoice, SettingsHost } from './settings-host.js';
import { remeasureTables } from './table-columns.js';
import { pageWidthNow, textSize } from './smart-width.js';
import { fitTelegramInk } from './telegram-ink.js';
import { MORE_THEMES, THEMES, moreThemeCss } from './theme-catalog.js';
import type { Settings, Tab } from './types.js';
import { el } from './ui.js';
import { setSmartLook } from './wide-blocks.js';

const api = window.api;

export interface PageLookHost {
  settings: Settings;
  tabs: () => readonly Tab[];
  renderTabs: () => void;
  /** a narrow page gets smaller margins */
  checkNarrow: () => void;
  /** the settings window, if it is open, takes the colours of the theme */
  fitSettingsColors: () => void;
}

export interface PageLook extends Pick<SettingsHost, 'customThemes' | 'reloadThemes' | 'docFonts'> {
  applyTheme(): void;
  loadCustomThemes(): Promise<void>;
}

const toHex = (css: string): string => {
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = '#000'; c.fillStyle = css;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
};
/** the native caption buttons (− □ ✕) are drawn by Windows over the top bar: keep their colours in step with the theme */
function syncTitleBar(): void {
  if (!api.setTitleBar) return;
  requestAnimationFrame(() => {
    try {
      const cs = getComputedStyle(document.body);
      api.setTitleBar({ color: toHex(cs.backgroundColor), symbolColor: toHex(cs.color) });
    } catch { /* cosmetic only */ }
  });
}

export function createPageLook(host: PageLookHost): PageLook {
  const { settings } = host;
  let customThemes: Awaited<ReturnType<typeof api.customThemes>> = [];
  /** the fonts the theme itself asks for */
  let themeFonts = { text: 'Vazirmatn', head: 'Vazirmatn' };
  /** the document's fonts, with `choice` tried on; headings follow the text unless they have fonts of their own */
  function docFonts(choice: FontChoice = {}): { text: string; head: string } {
    const { textFont, textFontEn, headFont, headFontEn } = { ...settings, ...choice };
    const english = textFontEn || DEFAULT_EN_FONT;
    return { text: docFontStack(textFont || themeFonts.text, english), head: docFontStack(headFont || textFont || themeFonts.head, headFontEn || english) };
  }
  function applyTheme(): void {
    const id = settings.theme;
    let style = document.querySelector<HTMLElement>('#custom-theme');
    const custom = customThemes.find((x) => x.id === id);
    const more = !custom && String(id).startsWith('mt:') ? MORE_THEMES.find((x) => x.id === id) : null;
    if (custom || more) {
      if (!style) { style = el('style', { id: 'custom-theme' }); document.head.append(style); }
      style.textContent = custom ? custom.css : moreThemeCss(more);
      document.documentElement.dataset.theme = more && more.dark ? 'dark' : 'light';
      document.documentElement.dataset.custom = '1';
    } else {
      if (style) style.remove();
      delete document.documentElement.dataset.custom;
      document.documentElement.dataset.theme = THEMES.find((x) => x.id === id) ? id : 'light';
    }
    if (host.tabs().length) host.renderTabs(); // group names take readable colours for the theme
    fitTelegramInk();
    fitMessageInk();
    const root = document.documentElement.style;
    root.setProperty('--text-size', textSize(settings) + 'px');
    root.setProperty('--page-width', pageWidthNow(settings) + 'px');
    setSmartLook(settings.smartWidth ? { size: textSize(settings), letters: settings.lineLetters } : null);
    root.setProperty('--line-height', String(settings.lineHeight));
    root.setProperty('--zoom', String(settings.zoom || 1));
    host.checkNarrow();
    const SANS = "'Vazirmatn', 'Segoe UI', system-ui, sans-serif";
    for (const v of ['--font-text', '--font-head', '--font-ui']) root.removeProperty(v);
    const cs = getComputedStyle(document.documentElement);
    const firstFamily = (stack: string): string => (String(stack).split(',')[0] || '').replace(/["']/g, '').trim();
    const themeText = firstFamily(cs.getPropertyValue('--font-text')) || 'Vazirmatn';
    themeFonts = { text: themeText, head: firstFamily(cs.getPropertyValue('--font-head')) || themeText };
    const { text, head } = docFonts();
    root.setProperty('--font-text', text);
    root.setProperty('--font-head', head);
    // the interface: the chosen font, else by the interface language (Inter in English, Vazirmatn in Persian)
    if (settings.uiFont) root.setProperty('--font-ui', (getLang() === 'en' ? "'NvLatinDigits', " : '') + fontStack(settings.uiFont, SANS));
    else if (getLang() === 'en') root.setProperty('--font-ui', "'Inter', 'Vazirmatn', 'Segoe UI', system-ui, sans-serif");
    void fitLatinLabels();
    syncTitleBar();
    host.fitSettingsColors();
    fitCodeBlocks();
    redrawDiagrams();
    remeasureTables();
  }
  async function loadCustomThemes(): Promise<void> { customThemes = await api.customThemes(); }
  function reloadThemes(changed: () => void): void {
    api.customThemes().then((list) => {
      if (JSON.stringify(list) === JSON.stringify(customThemes)) return;
      customThemes = list;
      changed();
    }).catch(() => {});
  }
  return { applyTheme, docFonts, customThemes: () => customThemes, loadCustomThemes, reloadThemes };
}
