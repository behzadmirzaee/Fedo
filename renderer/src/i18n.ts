// UI language: Persian (default, source of truth) and English.
//
// - Keys are dot-namespaced by area: menu.file.newTab, settings.ai.provider, toast.saved
// - A key missing from the active language falls back to Persian, then to the key itself
// - Placeholders are named, never concatenated: t('ai.working.rewrite', { name })
// - Keyboard shortcuts never go inside strings (they are drawn as key chips)
// - English terms follow docs/i18n-glossary.md
import fa from './i18n/fa.js';
import en from './i18n/en.js';
import { markedText } from './marked-text.js';

export const DEFAULT_LANG = 'fa';
/** UI languages; `name` is the language's own name (shown as-is in the language selector) */
interface UiLanguage {
  name: string;
  dir: 'rtl' | 'ltr';
  locale: string;
  dict: Readonly<Record<string, string | undefined>>;
}
const BUILT_IN: { fa: UiLanguage; en: UiLanguage } = Object.freeze({
  fa: Object.freeze<UiLanguage>({ name: 'فارسی', dir: 'rtl', locale: 'fa-IR', dict: Object.freeze(fa) }),
  en: Object.freeze<UiLanguage>({ name: 'English', dir: 'ltr', locale: 'en-US', dict: Object.freeze(en) }),
});
export const UI_LANGS: typeof BUILT_IN & Readonly<Record<string, UiLanguage | undefined>> = BUILT_IN;

let current: string = DEFAULT_LANG;
const warned = new Set<string>();
const language = (id: string): UiLanguage => UI_LANGS[id] || BUILT_IN.fa;
// missing when the module runs outside Vite
const isDev = (env: ImportMetaEnv | undefined): boolean => !!env?.DEV;
const DEV = isDev(import.meta.env);

export const getLang = () => current;
export const langDir = (lang = current) => language(lang).dir;
export const langLocale = (lang = current) => language(lang).locale;

/** Set the UI language and mirror it on <html lang dir>. Unknown values fall back to Persian. */
export function setLang(lang: string): string {
  current = Object.hasOwn(UI_LANGS, lang) ? lang : DEFAULT_LANG;
  const root = typeof document === 'undefined' ? undefined : document.documentElement;
  if (root) {
    root.lang = current;
    root.dir = language(current).dir;
  }
  return current;
}

/**
 * The UI string for `key` in the current language, with {placeholders} filled from `vars`. For display: a name in
 * the other language gets invisible marks, so it keeps its order inside the sentence.
 */
export function t(key: string, vars?: Record<string, string | number | null | undefined>): string {
  const own = language(current).dict;
  const str = Object.hasOwn(own, key) ? own[key] : Object.hasOwn(BUILT_IN.fa.dict, key) ? BUILT_IN.fa.dict[key] : undefined;
  if (str === undefined) {
    if (DEV && !warned.has(key)) { warned.add(key); console.warn(`[i18n] missing key: ${key}`); }
    return key;
  }
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (m: string, k: string) => (Object.hasOwn(vars, k) && vars[k] != null ? markedText(String(vars[k]), langDir()) : m));
}
