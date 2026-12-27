// The colours of tab groups.
import { ensure, mix } from './contrast.js';
import { t as tr } from './i18n.js';
import { MORE_THEMES } from './theme-catalog.js';
import type { TabGroup } from './types.js';

const gColor = (id: string, key: string, c: string) => ({ id, get name(): string { return tr(key); }, c });
export const GROUP_COLORS = [
  gColor('blue', 'color.blue', '#0066DD'), gColor('green', 'color.green', '#1F9D48'),
  gColor('orange', 'color.orange', '#E8830C'), gColor('red', 'color.red', '#D93A3A'),
  gColor('purple', 'color.purple', '#8E5BD9'), gColor('pink', 'color.pink', '#E0457B'),
  gColor('cyan', 'color.cyan', '#0E9F8E'), gColor('yellow', 'color.yellow', '#B7791F'),
  gColor('grey', 'color.gray', '#6E6E78'),
] as const;

type Colored = Pick<TabGroup, 'color'>;

/** the hex colour of a group */
export const colorOf = (g: Colored): string => (GROUP_COLORS.find((c) => c.id === g.color) ?? GROUP_COLORS[0]).c;

/** a group's name colour, made readable on the bar of the extra themes (the built-in ones are already) */
export function groupText(g: Colored, theme: string): string {
  const c = colorOf(g);
  const th = theme.startsWith('mt:') ? MORE_THEMES.find((x) => x.id === theme) : null;
  if (!th) return c;
  const { bg, fg } = th.pal;
  return ensure(c, [bg, mix(fg, 8, bg), mix(fg, 13, bg), mix('#000000', 22, bg)], 4.5);
}

/** the id of the first colour no group has yet */
export function nextColor(groups: readonly Colored[]): string {
  const used = new Set(groups.map((g) => g.color));
  return (GROUP_COLORS.find((c) => !used.has(c.id)) ?? GROUP_COLORS[groups.length % GROUP_COLORS.length] ?? GROUP_COLORS[0]).id;
}
