// The colours of the settings window and the dialogs, fitted to whatever theme is on: some themes have so little contrast
// that a tinted button or a quiet note would be hard to read on the usual mixes.
import { contrast, ensure, lum, mix, onColor } from './contrast.js';
import { createEye } from './theme-eye.js';

const TEXT_MIN = 4.5;
const SHAPE_MIN = 3;
/** the chosen part of a segmented control against the rest of it */
const APART_MIN = 1.2;
const SUNK = 20;

/** tinted surfaces that carry text, and the plainer one under each: they move towards it until the text reads well */
const SURFACES = [
  ['--nav', '--pane'], ['--fill', '--card'], ['--track', '--pane'], ['--raised', '--card'],
  ['--chosen', '--card'], ['--tint', '--card'], ['--note', '--card'], ['--here', '--nav'],
] as const;
/** a dialog is lifted off the page, so its own surfaces can be too close to the text as well */
const LIFTED = [['--pane', '--bg'], ['--card', '--pane']] as const;

interface Ink {
  color: string;
  on: readonly string[];
  min: number;
}
const INKS: Readonly<Record<string, Ink>> = {
  '--ink-muted': { color: 'var(--muted)', on: ['--nav', '--pane', '--card', '--fill'], min: TEXT_MIN },
  '--ink-soft': { color: 'color-mix(in srgb, var(--fg) 84%, var(--track))', on: ['--track'], min: TEXT_MIN },
  '--ink-accent': { color: 'var(--accent)', on: ['--card', '--pane', '--fill'], min: TEXT_MIN },
  '--ink-danger': { color: 'var(--danger)', on: ['--card', '--pane'], min: TEXT_MIN },
  '--danger-fill': { color: 'var(--danger)', on: ['--pane'], min: SHAPE_MIN },
  '--ink-ok': { color: 'var(--ok)', on: ['--card'], min: TEXT_MIN },
  '--ink-warn': { color: '#8a5300', on: ['--card', '--note'], min: TEXT_MIN },
  '--ink-ring': { color: 'color-mix(in srgb, var(--fg) 52%, var(--bg))', on: ['--card'], min: SHAPE_MIN },
};

/** as much of `surface` over `base` as still lets `text` read well */
function soften(surface: string, base: string, text: string): string {
  if (contrast(text, surface) >= TEXT_MIN) return surface;
  let low = 0;
  let high = 100;
  for (let i = 0; i < 12; i++) {
    const share = (low + high) / 2;
    if (contrast(text, mix(surface, share, base)) >= TEXT_MIN) low = share; else high = share;
  }
  return mix(surface, low, base);
}

/** call when the window opens and after the theme changed */
export function fitSettingsInk(box: HTMLElement): void {
  const isDialog = box.classList.contains('dialog');
  const surfaces = isDialog ? [...LIFTED, ...SURFACES] : SURFACES;
  for (const [name] of surfaces) box.style.removeProperty(name);
  const eye = createEye(box);
  const see = (name: string): string => eye.see([`var(${name})`]);
  const text = see('--fg');
  const lightText = lum(text) > lum(see('--bg'));
  // light text on a dark page: the cards get lighter instead of whiter
  box.classList.toggle('dark', lightText);
  for (const [name, base] of surfaces) box.style.setProperty(name, soften(see(name), see(base), text));
  // no room left above the card for a lighter part: the rest of the control sinks instead
  // (in a dialog it is the buttons that would disappear into the window)
  if (lightText && contrast(see(isDialog ? '--pane' : '--raised'), see('--track')) < APART_MIN) box.style.setProperty('--track', mix('#000000', SUNK, see('--card')));
  if (isDialog) box.classList.toggle('faint', contrast(see('--pane'), see('--track')) < APART_MIN);
  const pole = lightText ? '#ffffff' : '#000000';
  for (const [name, { color, on, min }] of Object.entries(INKS)) box.style.setProperty(name, ensure(eye.see([color]), on.map(see), min, pole));
  box.style.setProperty('--on-danger', onColor(see('--danger-fill')));
  eye.close();
}
