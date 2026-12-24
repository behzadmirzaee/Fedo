// The Telegram mark on a tab has no circle behind it, so its colour is fitted to whatever the theme puts under a tab.
import { contrast, ensure, lum } from './contrast.js';
import { createEye } from './theme-eye.js';

const TELEGRAM_BLUE = '#229ed9';
const FAILED = '#d92d20';
const WAITING = '#d98200';
/** comfortably above the 3:1 WCAG asks of an icon: this one is only 16 px */
const MARK_MIN = 4;
const LOWEST = 3.2;
const DOT_MIN = 3;

/** what lies under a tab, bottom layer first: the tab in front, then the others (in the top bar and at the side, resting and hovered) */
const FRONT = [['var(--ctl-2)']];
const BEHIND = [['var(--chrome)', 'var(--ctl)'], ['var(--chrome)', 'var(--ctl)', 'var(--ctl)'], ['var(--side)'], ['var(--side)', 'var(--ctl)']];

/** `color` made to stand out on `under`: lighter where the theme's text is light and darker where it is dark, as long as that is enough */
function fit(color: string, under: string[], min: number, text: string): string {
  const withText = ensure(color, under, min, lum(text) > lum(under[0] ?? '#ffffff') ? '#ffffff' : '#000000');
  return under.every((bg) => contrast(withText, bg) >= Math.min(min, LOWEST)) ? withText : ensure(color, under, min);
}

/** call after the theme changed */
export function fitTelegramInk(): void {
  const eye = createEye();
  const text = eye.see(['var(--fg)']);
  const root = document.documentElement.style;
  for (const [place, stacks] of [['front', FRONT], ['behind', BEHIND]] as const) {
    const under = stacks.map((layers) => eye.see(layers));
    root.setProperty(`--tg-${place}`, fit(TELEGRAM_BLUE, under, MARK_MIN, text));
    root.setProperty(`--tg-${place}-failed`, fit(FAILED, under, MARK_MIN, text));
    root.setProperty(`--tg-${place}-dot`, fit(WAITING, under, DOT_MIN, text));
  }
  eye.close();
}
