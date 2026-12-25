// Questions in the middle of the window: a title, what it is about, and the buttons to answer with.
import { keepFocus } from './focus-back.js';
import { langDir } from './i18n.js';
import { fitSettingsInk } from './settings-ink.js';
import { el } from './ui.js';
import type { ElementChild } from './ui.js';

export interface DialogButton<V> {
  label: string;
  value?: V;
  primary?: boolean;
  /** what it does cannot be taken back */
  danger?: boolean;
  /** apart from the others, at the start of the row, as plain text */
  aside?: boolean;
  disabled?: boolean;
}
export interface DialogInput {
  label?: string;
  value: string;
  placeholder?: string;
  dir?: 'ltr' | 'auto';
}
export interface DialogOptions<V> {
  title: string;
  text?: ElementChild | ElementChild[];
  body?: Node | Node[];
  input?: DialogInput;
  /** a quiet text at the start of the buttons */
  note?: string;
  buttons: DialogButton<V>[];
  wide?: boolean;
  /** gets the main button, for a body that switches it on and off */
  onOpen?: (primary: HTMLButtonElement | undefined) => void;
}

const CONTROLS = 'button, input, textarea, select';
let dialogs = 0;

function field({ label, value, placeholder, dir = 'auto' }: DialogInput): { box: HTMLElement; input: HTMLInputElement } {
  const id = `dialog-field-${++dialogs}`;
  const input = el('input', { type: 'text', class: 'dialog-input', id, value, placeholder, dir, spellcheck: 'false' });
  return { box: el('div', { class: 'dialog-field' }, label ? el('label', { for: id }, label) : null, input), input };
}
const classOf = (button: DialogButton<unknown>): string => ['btn', button.primary && 'primary', button.danger && 'danger', button.aside && 'aside'].filter(Boolean).join(' ');

/** the frame every dialog shares; `role` says whether it only asks or also holds something to fill in */
export function dialogFrame(title: ElementChild, text: ElementChild | ElementChild[], body: Node[], foot: ElementChild[], { wide = false, role = 'dialog' } = {}): { box: HTMLElement; overlay: HTMLElement } {
  const heading = `dialog-title-${++dialogs}`;
  const box = el('div', { class: 'dialog' + (wide ? ' wide' : ''), dir: langDir(), role, 'aria-modal': 'true', 'aria-labelledby': heading },
    el('div', { class: 'dialog-body' }, el('div', { class: 'dialog-head' }, el('h3', { id: heading }, title), text ? el('p', {}, text) : null), body),
    el('div', { class: 'dialog-foot' }, foot));
  return { box, overlay: el('div', { class: 'overlay' }, box) };
}
export function openFrame({ box, overlay }: { box: HTMLElement; overlay: HTMLElement }): void {
  document.body.append(overlay);
  fitSettingsInk(box);
}

/** resolves with the value of the button that was pressed; Escape and a press outside give null */
export function modal(options: DialogOptions<unknown> & { input: DialogInput }): Promise<string | null>;
export function modal<V>(options: DialogOptions<V>): Promise<V>;
export function modal({ title, text, body = [], input, note, buttons, wide = false, onOpen }: DialogOptions<unknown>): Promise<unknown> {
  return new Promise((resolve) => {
    const focusBack = keepFocus();
    const typed = input ? field(input) : null;
    const parts = [...(Array.isArray(body) ? body : [body]), ...(typed ? [typed.box] : [])];
    const answer = (button: DialogButton<unknown> | undefined): void => { if (button) done(typed && button.primary ? typed.input.value : button.value); };
    const drawn = buttons.map((button) => el('button', { class: classOf(button), type: 'button', disabled: button.disabled === true, onclick: () => { answer(button); } }, button.label));
    const primary = drawn[buttons.findIndex((button) => button.primary)];
    const toFill = parts.some((part) => part instanceof Element && (part.matches(CONTROLS) || part.querySelector(CONTROLS)));
    const frame = dialogFrame(title, text, parts, [note ? el('span', { class: 'dialog-note' }, note) : null, ...drawn], { wide, role: toFill ? 'dialog' : 'alertdialog' });
    const done = (value: unknown): void => { frame.overlay.remove(); document.removeEventListener('keydown', onKey, true); focusBack(); resolve(value); };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); return; }
      if (e.key !== 'Enter') return;
      const { activeElement: at } = document;
      const pressed = at instanceof HTMLButtonElement && frame.box.contains(at) ? at : null;
      if (!pressed && toFill && at !== typed?.input) return;
      e.preventDefault(); e.stopPropagation();
      (pressed ?? primary)?.click();
    };
    document.addEventListener('keydown', onKey, true);
    frame.overlay.addEventListener('mousedown', (e) => { if (e.target === frame.overlay) done(null); });
    openFrame(frame);
    onOpen?.(primary);
    (typed?.input ?? (primary && !primary.disabled ? primary : drawn.at(-1)))?.focus();
    typed?.input.select();
  });
}
