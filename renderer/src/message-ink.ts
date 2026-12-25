// The colours of toasts, the save card and the notes in the page, fitted to whatever theme is on.
// A message is the page turned inside out (dark on a light page, light on a dark one), so it is seen at once over text.
import { contrast, ensure, lum, mix } from './contrast.js';
import { createEye } from './theme-eye.js';

const TEXT_MIN = 4.5;
const SHAPE_MIN = 3;
/** a button against the surface it sits on: enough to look pressable, not enough to look like the main action */
const BUTTON_APART = 1.25;
const APART_ON_LIGHT = 1.28;
const APART_ON_DARK = 1.4;
/** a message against the page: far enough to stand out in every theme */
const SURFACE_APART = 5.2;
const SURFACE_TEXT_MIN = 7;
const SURFACE_MUTED_MIN = 5;
const CARD_APART = 1.06;
const MOST_TINT = 40;
const KINDS = { info: '#2F7BEA', warn: '#C47600', err: '#D23B2C', ok: '#1F9D48' } as const;
const NOTE_TINT = 11;

export interface MessagePalette {
  bg: string;
  fg: string;
  accent: string;
}
interface ButtonInk {
  rest: string;
  hover: string;
  press: string;
  key: string;
  ink: string;
}
interface Poles {
  light: boolean;
  /** where the text gets stronger */
  toward: string;
  away: string;
}
const polesOf = (bg: string, fg: string): Poles => (lum(fg) > lum(bg)
  ? { light: true, toward: '#ffffff', away: '#000000' }
  : { light: false, toward: '#000000', away: '#ffffff' });

interface ButtonPlace {
  surface: string;
  /** the text colour on that surface */
  fg: string;
  /** the least share of the tint */
  start: number;
  apart?: number;
  poles: Poles;
}
function tinted(tint: string, { surface, fg, start, apart = BUTTON_APART, poles }: ButtonPlace): ButtonInk & { reads: boolean } {
  let share = start;
  while (share < MOST_TINT && contrast(mix(tint, share, surface), surface) < apart) share++;
  const rest = mix(tint, share, surface);
  const hover = mix(tint, share + 5, surface);
  const press = mix(tint, share + 10, surface);
  const key = mix(fg, 7, rest);
  const under = [rest, hover, press, key];
  const ink = ensure(fg, under, TEXT_MIN, poles.toward);
  return { rest, hover, press, key, ink, reads: under.every((bg) => contrast(ink, bg) >= TEXT_MIN) };
}
/** a button on a surface; where the theme is so mid-toned that its label would not read, the button goes the other way */
function buttonOn(place: ButtonPlace): ButtonInk {
  const usual = tinted(place.fg, place);
  return usual.reads ? usual : tinted(place.poles.away, place);
}

/** every colour of the messages, by the name of its CSS variable */
export function messageColors(palette: MessagePalette): Record<string, string> {
  const { bg, fg, accent } = palette;
  const poles = polesOf(bg, fg);
  const { light, toward, away } = poles;
  const surface = ensure(mix(fg, light ? 95 : 90, bg), [bg], SURFACE_APART, toward);
  const text = ensure(bg, [surface], SURFACE_TEXT_MIN, away);
  const quiet = ensure(mix(text, 80, surface), [surface], SURFACE_MUTED_MIN, away);
  const button = buttonOn({ surface, fg: text, start: light ? 12 : 16, apart: light ? APART_ON_LIGHT : APART_ON_DARK, poles: polesOf(surface, text) });
  // the card inside the save card is lighter than it
  let lift = light ? 55 : 9;
  while (lift > 0 && contrast(text, mix('#ffffff', lift, surface)) < TEXT_MIN) lift--;
  // a message that is nearly white itself leaves no room for that: there the card is a shade darker
  const lifted = mix('#ffffff', lift, surface);
  const sunk = mix(text, 5, surface);
  const inset = contrast(lifted, surface) < CARD_APART && contrast(text, sunk) >= TEXT_MIN ? sunk : lifted;
  const done = mix(KINDS.ok, 16, surface);
  const colors: Record<string, string> = {
    '--msg-bg': surface, '--msg-fg': text, '--msg-muted': quiet, '--msg-accent': ensure(accent, [surface], SHAPE_MIN, away),
    '--msg-btn': button.rest, '--msg-hover': button.hover, '--msg-press': button.press, '--msg-key': button.key, '--msg-ink': button.ink,
    '--msg-inset': inset, '--msg-inset-ink': ensure(text, [inset], SURFACE_TEXT_MIN, away), '--msg-inset-muted': ensure(quiet, [inset], TEXT_MIN, away),
    '--msg-done': done, '--msg-done-ink': ensure(KINDS.ok, [done], TEXT_MIN, away),
    '--msg-shadow': light ? '0 0 0 0.5px rgba(0, 0, 0, 0.4), 0 14px 36px rgba(0, 0, 0, 0.5)' : '0 0 0 0.5px rgba(0, 0, 0, 0.3), 0 14px 36px rgba(0, 0, 0, 0.28)',
    '--note-shadow': light ? '0 0 0 0.5px rgba(255, 255, 255, 0.14), 0 12px 34px rgba(0, 0, 0, 0.55)' : '0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 10px 30px rgba(0, 0, 0, 0.16)',
  };
  const card = light ? mix(fg, 5, bg) : mix('#ffffff', 56, bg);
  for (const [kind, color] of Object.entries(KINDS)) {
    const note = mix(color, NOTE_TINT, card);
    const noteButton = buttonOn({ surface: note, fg, start: 12, poles });
    colors[`--note-${kind}`] = note;
    colors[`--note-${kind}-btn`] = noteButton.rest;
    colors[`--note-${kind}-hover`] = noteButton.hover;
    colors[`--note-${kind}-btn-ink`] = noteButton.ink;
    const ink = ensure(fg, [note], TEXT_MIN, toward);
    colors[`--note-${kind}-ink`] = ink;
    colors[`--note-${kind}-soft`] = ensure(mix(ink, 84, note), [note], TEXT_MIN, toward);
  }
  return colors;
}

/** call after the theme changed */
export function fitMessageInk(): void {
  const eye = createEye();
  const see = (name: string): string => eye.see([`var(${name})`]);
  const colors = messageColors({ bg: see('--bg'), fg: see('--fg'), accent: see('--accent') });
  eye.close();
  const root = document.documentElement.style;
  for (const [name, color] of Object.entries(colors)) root.setProperty(name, color);
}
