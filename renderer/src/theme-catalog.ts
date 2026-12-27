import { themePalette } from './contrast.js';
import { t as tr } from './i18n.js';
import MT_THEMES_RAW from './mt-themes.json';

export const THEMES = [
  { id: 'light', get name() { return tr('theme.light'); } },
  { id: 'dark', get name() { return tr('theme.dark'); }, dark: true },
  { id: 'sepia', get name() { return tr('theme.sepia'); } },
  { id: 'nord', get name() { return tr('theme.nord'); }, dark: true },
  { id: 'garden', get name() { return tr('theme.garden'); } },
];
// 187 extra themes (from Monkeytype), offered behind «تم‌های بیشتر»; their id in settings is «mt:<id>»
// each theme's readable colours are worked out the first time they are needed, not at start-up;
// the gallery and settings preview show the colours the theme will really use
export const MORE_THEMES = MT_THEMES_RAW.map((row) => {
  // [id, name, dark (0/1), then six colours]
  const [id = '', name = '', , bg = '', main = '', sub = '', subAlt = '', text = '', error = ''] = row.map(String);
  let pal: ReturnType<typeof themePalette> | null = null;
  const P = () => (pal ||= themePalette({ dark: !!row[2], bg, main, sub, subAlt, text, error }));
  return {
    id: 'mt:' + id, name,
    get pal() { return P(); }, get dark() { return P().dark; }, get bg() { return P().bg; }, get main() { return P().accent; },
    get sub() { return P().muted; }, get subAlt() { return P().panel; }, get text() { return P().fg; }, get error() { return P().danger; },
  };
});
/** the app's colour variables from a theme's Monkeytype colours, every pair checked for contrast (contrast.ts) */
export function moreThemeCss(t: { pal: ReturnType<typeof themePalette> }): string {
  const p = t.pal;
  const hl = Object.entries(p.hl).map(([k, c]) => `--hl-${k}: ${c};`).join(' ');
  return `:root {
  --bg: ${p.bg}; --fg: ${p.fg}; --muted: ${p.muted};
  --border: ${p.border}; --panel: ${p.panel}; --panel-2: ${p.panel2}; --hover: ${p.hover};
  --accent: ${p.accent}; --accent-fg: ${p.accentFg}; --link: ${p.link};
  --selection: ${p.selection}; --code-bg: ${p.panel}; --quote: ${p.quote}; --danger: ${p.danger}; --mark: ${p.mark};
  ${hl}
  color-scheme: ${p.dark ? 'dark' : 'light'};
}`;
}
