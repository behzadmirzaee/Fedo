// Readable colours for the Monkeytype themes.
// Their colours were made for a typing test (e.g. «sub» is the dim, not-yet-typed text), so used as
// editor colours some pairs are too faint. Every pair the app actually draws is checked here against
// WCAG contrast and, when short, only the lightness of the foreground is nudged until it passes,
// so each theme keeps its own hue and character.

type Rgb = [number, number, number];
const hexRgb = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbHex = (a: number[]): string => '#' + a.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');

const linear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
export const lum = (hex: string): number => {
  const [r, g, b] = hexRgb(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};
/** a pct% of colour a mixed into b, like CSS color-mix(in srgb, a pct%, b) */
export const mix = (a: string, pct: number, b: string): string => {
  const [ar, ag, ab] = hexRgb(a);
  const [br, bg, bb] = hexRgb(b);
  const blend = (x: number, y: number) => x * pct / 100 + y * (1 - pct / 100);
  return rgbHex([blend(ar, br), blend(ag, bg), blend(ab, bb)]);
};
export const contrast = (a: string, b: string): number => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** black or white, whichever reads better on c */
export const onColor = (c: string): string => (contrast('#141414', c) >= contrast('#ffffff', c) ? '#141414' : '#ffffff');

/**
 * fg moved the least distance towards black or white (`pole`, else whichever helps more) so that
 * it reaches `min` against every colour in `bgs`. Returned unchanged when it already passes.
 */
export function ensure(fg: string, bgs: string[], min: number, pole?: string): string {
  const worst = (c: string) => Math.min(...bgs.map((b) => contrast(c, b)));
  if (worst(fg) >= min) return fg;
  pole = pole || (worst('#000000') >= worst('#ffffff') ? '#000000' : '#ffffff');
  if (worst(pole) < min) return pole; // cannot pass: the strongest available
  let lo = 0, hi = 100;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (worst(mix(pole, mid, fg)) >= min) hi = mid; else lo = mid;
  }
  return mix(pole, hi, fg);
}

// syntax colours of the built-in light and dark themes, re-checked against each theme's code background
const HL_LIGHT = { keyword: '#cf222e', string: '#0a3069', number: '#0550ae', comment: '#6e7781', func: '#8250df', type: '#953800', prop: '#0550ae' };
const HL_DARK = { keyword: '#ff7b72', string: '#a5d6ff', number: '#79c0ff', comment: '#8b949e', func: '#d2a8ff', type: '#ffa657', prop: '#79c0ff' };

const HIGHLIGHTER = '#ffd400';
/** the darkest strong colour: it shows on a dark page and takes little from the contrast of light text */
const DEEP_BLUE = '#0050ff';
/** the least distance between two colours, of 441, at which a highlight stands out from the page */
const STANDS_OUT = 32;
const distance = (a: string, b: string): number => {
  const [ar, ag, ab] = hexRgb(a);
  const [br, bg, bb] = hexRgb(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
};
/** the yellow behind `<mark>`; where yellow does not show, or hides the text, a shade that does neither */
export function markColor(bg: string, fg: string, dark: boolean): string {
  const choices = [mix(HIGHLIGHTER, dark ? 27 : 38, bg), mix(HIGHLIGHTER, dark ? 20 : 60, bg), mix('#ffffff', 45, bg), mix(fg, 18, bg), mix(dark ? '#000000' : '#ffffff', 35, bg), mix(DEEP_BLUE, 25, bg)];
  return choices.find((color) => distance(color, bg) >= STANDS_OUT && contrast(fg, color) >= 4.5) ?? mix(fg, 14, bg);
}

/** the app's colours for one Monkeytype theme, every text/background pair readable */
const FG_MIN = 5.5; // body text: comfortably above WCAG AA (4.5)
export interface ThemeColors {
  dark?: boolean;
  bg: string;
  main: string;
  sub: string;
  subAlt: string;
  text: string;
  error: string;
}
export function themePalette(t: ThemeColors) {
  // light text on a dark page or dark text on a light one: every foreground moves the same way,
  // away from the page, so a theme with cream text keeps cream text
  let lightText = lum(t.text) >= lum(t.bg);
  let up = lightText ? '#ffffff' : '#000000';
  const down = lightText ? '#000000' : '#ffffff';
  let fg = ensure(t.text, [t.bg], FG_MIN, up);
  let bg = t.bg;
  if (contrast(fg, bg) < FG_MIN) {
    // a mid-tone page that no shade of the text reaches: the page steps away a little, but if that
    // would change it too much (a bright yellow or pastel page) the text flips side instead
    const stepped = ensure(t.bg, [fg], FG_MIN, down);
    if (contrast(stepped, t.bg) <= 1.3) bg = stepped;
    else { lightText = !lightText; up = down; }
    fg = ensure(t.text, [bg], FG_MIN, up);
  }
  const ens = (c: string, bgs: string[], min: number) => ensure(c, bgs, min, up);
  // panels and code blocks use subAlt when the text stays readable on it, else a tint of the page
  let panel = t.subAlt;
  if (contrast(fg, panel) < 4.5 || contrast(panel, bg) < 1.04) panel = mix(fg, 7, bg);
  if (contrast(fg, panel) < 4.5) panel = mix(fg, 4, bg);
  const muted = ens(ens(mix(t.sub, 70, t.text), [bg], 4.5), [panel], 3);
  let accent = ens(ens(t.main, [bg], 4.5), [panel], 3);
  // the colour of text on accent buttons; a hair of extra contrast for the few accents just short of it
  const accentFg = onColor(accent);
  if (contrast(accentFg, accent) < 4.5) accent = ensure(accent, [accentFg], 4.5);
  const link = accent;
  const danger = ens(t.error, [bg, panel], 4.5);
  const quote = ens(t.sub, [bg], 2);
  // selection tint: as strong as possible while the text on it stays readable
  let selection = mix(accent, 30, bg);
  for (const pct of [24, 18, 12, 8, 5, 3]) {
    if (contrast(fg, selection) >= 4.5) break;
    selection = mix(accent, pct, bg);
  }
  const hl = Object.fromEntries(Object.entries(lightText ? HL_DARK : HL_LIGHT).map(([k, c]) => [k, ens(c, [panel], 4.5)]));
  return {
    dark: lightText, bg, fg, muted, panel, accent, link, danger, quote, selection, hl, accentFg,
    mark: markColor(bg, fg, lightText), border: mix(fg, 14, bg), panel2: mix(fg, 8, bg), hover: mix(fg, 10, bg),
  };
}
