// The four colours a theme's tile shows in the settings: the page, its text, the sidebar and the accent.
import { mix } from './contrast.js';
import { MORE_THEMES } from './theme-catalog.js';

export interface ThemeSwatch {
  page: string;
  text: string;
  side: string;
  accent: string;
}

const BUILT_IN: Readonly<Record<string, ThemeSwatch>> = {
  light: { page: '#ffffff', text: '#1d1d1f', side: '#ededf1', accent: '#0066dd' },
  dark: { page: '#1e1f22', text: '#dcdde1', side: '#141517', accent: '#6ea8fe' },
  sepia: { page: '#f7f1e3', text: '#3b2f22', side: '#e6dcc6', accent: '#9a5b13' },
  nord: { page: '#2e3440', text: '#e5e9f0', side: '#242932', accent: '#88c0d0' },
  garden: { page: '#fbfdf9', text: '#1d2a20', side: '#e2ebdf', accent: '#2f7d4f' },
};

const HEX = '(#[0-9a-f]{6})\\b';
const cssColor = (css: string, name: string): string | null => new RegExp(`--${name}\\s*:\\s*${HEX}`, 'i').exec(css)?.[1] ?? null;
const sideOf = (page: string, text: string): string => mix(text, 9, page);

/** null when a theme file does not name its colours as plain hex values */
export function customSwatch(css: string): ThemeSwatch | null {
  const page = cssColor(css, 'bg');
  const text = cssColor(css, 'fg');
  if (!page || !text) return null;
  return { page, text, side: sideOf(page, text), accent: cssColor(css, 'accent') ?? text };
}

export function swatchOf(themeId: string): ThemeSwatch | null {
  const builtIn = BUILT_IN[themeId];
  if (builtIn) return builtIn;
  const more = MORE_THEMES.find((theme) => theme.id === themeId);
  return more ? { page: more.bg, text: more.text, side: sideOf(more.bg, more.text), accent: more.main } : null;
}
