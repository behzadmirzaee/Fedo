// The colours of toasts, the save card and the notes in the page, fitted to whatever theme is on.
// A fixed tint of the text colour is unreadable or invisible in about a third of the themes.
import { contrast, ensure, lum, mix } from './contrast.js';
import { createEye } from './theme-eye.js';

const TEXT_MIN = 4.5;
/** a button against the surface it sits on: enough to look pressable, not enough to look like the main action */
const BUTTON_APART = 1.25;
const MOST_TINT = 40;
const KINDS = { info: '#2F7BEA', warn: '#C47600', err: '#D23B2C', ok: '#1F9D48' } as const;
const NOTE_TINT = 11;

export interface MessagePalette {
  bg: string;
  fg: string;
  muted: string;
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
const polesOf = ({ bg, fg }: MessagePalette): Poles => (lum(fg) > lum(bg)
  ? { light: true, toward: '#ffffff', away: '#000000' }
  : { light: false, toward: '#000000', away: '#ffffff' });

function tinted(tint: string, start: number, surface: string, fg: string, toward: string): ButtonInk & { reads: boolean } {
  let share = start;
  while (share < MOST_TINT && contrast(mix(tint, share, surface), surface) < BUTTON_APART) share++;
  const rest = mix(tint, share, surface);
  const hover = mix(tint, share + 5, surface);
  const press = mix(tint, share + 10, surface);
  const key = mix(fg, 7, rest);
  const under = [rest, hover, press, key];
  const ink = ensure(fg, under, TEXT_MIN, toward);
  return { rest, hover, press, key, ink, reads: under.every((bg) => contrast(ink, bg) >= TEXT_MIN) };
}
/** a button on `surface`; where the theme is so mid-toned that its label would not read, the button goes the other way */
function buttonOn(surface: string, start: number, { fg }: MessagePalette, poles: Poles): ButtonInk {
  const usual = tinted(fg, start, surface, fg, poles.toward);
  return usual.reads ? usual : tinted(poles.away, start, surface, fg, poles.toward);
}

/** every colour of the messages, by the name of its CSS variable */
export function messageColors(palette: MessagePalette): Record<string, string> {
  const { bg, fg, muted } = palette;
  const poles = polesOf(palette);
  const { light, toward } = poles;
  let tint = light ? 11 : 6;
  while (tint > 1 && contrast(fg, mix(fg, tint, bg)) < TEXT_MIN + 0.1) tint--;
  const surface = mix(fg, tint, bg);
  const button = buttonOn(surface, 11, palette, poles);
  // the card inside the save card: lighter than it on a light theme, sunk into it on a dark one
  const inset = light ? mix('#000000', 26, surface) : mix('#ffffff', 72, bg);
  const done = mix(KINDS.ok, 16, surface);
  const colors: Record<string, string> = {
    '--msg-bg': surface, '--msg-muted': ensure(muted, [surface], TEXT_MIN, toward),
    '--msg-btn': button.rest, '--msg-hover': button.hover, '--msg-press': button.press, '--msg-key': button.key, '--msg-ink': button.ink,
    '--msg-inset': inset, '--msg-inset-ink': ensure(fg, [inset], TEXT_MIN, toward), '--msg-inset-muted': ensure(muted, [inset], TEXT_MIN, toward),
    '--msg-done': done, '--msg-done-ink': ensure(KINDS.ok, [done], TEXT_MIN, toward),
    '--msg-shadow': light ? '0 0 0 0.5px rgba(255, 255, 255, 0.14), 0 12px 34px rgba(0, 0, 0, 0.55)' : '0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 10px 30px rgba(0, 0, 0, 0.16)',
  };
  const card = light ? mix(fg, 5, bg) : mix('#ffffff', 56, bg);
  for (const [kind, color] of Object.entries(KINDS)) {
    const note = mix(color, NOTE_TINT, card);
    const noteButton = buttonOn(note, 12, palette, poles);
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
  const colors = messageColors({ bg: see('--bg'), fg: see('--fg'), muted: see('--muted') });
  eye.close();
  const root = document.documentElement.style;
  for (const [name, color] of Object.entries(colors)) root.setProperty(name, color);
}
