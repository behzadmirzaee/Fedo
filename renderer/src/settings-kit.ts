// The parts every settings page is built from: rows in cards, switches, segments, sliders, buttons.
import { t as tr } from './i18n.js';
import { inkOf } from './label-ink.js';
import type { LabelRange } from './settings-search.js';
import { ICON, el, plusValMinus } from './ui.js';
import type { ElementChild } from './ui.js';

export const EXTERNAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5h5v5M19 5l-8.500 8.500M10.500 5.500H8A3.500 3.500 0 0 0 4.500 9v7A3.500 3.500 0 0 0 8 19.500h7a3.500 3.500 0 0 0 3.500-3.500v-2.500"/></svg>';

/** one setting: drawn on its own page and, with the words marked, among the search results */
export interface SettingSpec {
  label: string;
  hint?: string;
  /** takes the place of the hint, for one that changes or holds a link */
  liveHint?: HTMLElement;
  /** more words the search finds it by */
  words?: string;
  /** what the pointer resting on the row tells */
  tip?: string;
  /** the control at the row's end */
  end: () => ElementChild[];
}

const icon = (html: string, small = false): HTMLElement => el('span', { class: 'pref-ic' + (small ? ' small' : ''), html });

function markedLabel(label: string, range: LabelRange): ElementChild[] {
  if (!range) return [label];
  return [label.slice(0, range.from), el('mark', {}, label.slice(range.from, range.to)), label.slice(range.to)];
}

export function drawSetting(spec: SettingSpec, range: LabelRange = null): HTMLElement {
  return el('div', { class: 'pref-row' + (spec.hint ? ' tall' : ''), title: spec.tip },
    el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, markedLabel(spec.label, range)), spec.hint ? el('small', {}, spec.liveHint ?? spec.hint) : null),
    el('span', { class: 'pref-end' }, spec.end()));
}

export const prefCard = (...rows: (ElementChild | ElementChild[])[]): HTMLElement => el('div', { class: 'pref-card' }, ...rows);
export const settingsCard = (specs: readonly SettingSpec[]): HTMLElement => prefCard(specs.map((spec) => drawSetting(spec)));

/** the title over a card, with a quiet note after it and a link at its far end */
export function prefTitle(text: string, note: string | null = null, action: HTMLElement | null = null): HTMLElement {
  return el('div', { class: 'pref-title' }, el('span', {}, text), note ? el('small', {}, note) : null, action);
}

export function showSwitch(button: HTMLElement, on: boolean): void {
  button.classList.toggle('on', on);
  button.setAttribute('aria-checked', String(on));
}
export function prefSwitch(label: string, isOn: () => boolean, toggle: () => unknown): HTMLButtonElement {
  const button = el('button', { class: 'pref-switch', role: 'switch', 'aria-label': label });
  const paint = (): void => showSwitch(button, isOn());
  button.addEventListener('click', () => { void Promise.resolve(toggle()).then(paint); });
  paint();
  return button;
}

export interface SegmentOption<V> {
  value: V;
  label: string;
  icon?: string;
}
export function prefSegments<V>(label: string, options: readonly SegmentOption<V>[], current: () => V, pick: (value: V) => void): HTMLElement {
  const box = el('div', { class: 'pref-seg', role: 'radiogroup', 'aria-label': label });
  const buttons = options.map((option) => {
    const button = el('button', { role: 'radio' }, option.icon ? icon(option.icon) : null, el('span', { 'data-ink': inkOf(option.label) }, option.label));
    button.addEventListener('click', () => { pick(option.value); paint(); });
    return button;
  });
  const paint = (): void => options.forEach((option, i) => {
    const on = option.value === current();
    buttons[i].classList.toggle('on', on);
    buttons[i].setAttribute('aria-checked', String(on));
  });
  box.append(...buttons);
  paint();
  return box;
}

/** − value + ; `step` changes the value, `text` is how it reads now */
export function prefStepper(text: () => string, step: (by: 1 | -1) => void): HTMLElement {
  const value = el('span', {}, text());
  const button = (by: 1 | -1, name: string, html: string): HTMLElement =>
    el('button', { title: name, 'aria-label': name, html, onclick: () => { step(by); value.textContent = text(); } });
  return el('div', { class: 'pref-stepper' }, ...plusValMinus(button(1, tr('common.more'), ICON.plus), value, button(-1, tr('common.less'), ICON.minus)));
}

export interface SliderSpec {
  label: string;
  /** the sign at both ends, small and big */
  sign?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  usual: number;
  text: (value: number) => string;
  /** while it moves */
  preview: (value: number) => void;
  /** when it is let go */
  apply: (value: number) => void;
}
export function prefSlider(spec: SliderSpec): HTMLElement {
  const share = (value: number): number => (value - spec.min) / (spec.max - spec.min);
  const input = el('input', { type: 'range', min: spec.min, max: spec.max, step: spec.step, value: spec.value, 'aria-label': spec.label });
  const value = el('span', { class: 'pref-slider-value' });
  const paint = (): void => {
    const now = Number(input.value);
    input.style.setProperty('--share', String(share(now)));
    value.textContent = spec.text(now);
    input.setAttribute('aria-valuetext', spec.text(now));
  };
  input.addEventListener('input', () => { paint(); spec.preview(Number(input.value)); });
  input.addEventListener('change', () => spec.apply(Number(input.value)));
  paint();
  return el('div', { class: 'pref-row pref-slider' }, el('span', { class: 'pref-name' }, spec.label),
    spec.sign ? el('span', { class: 'pref-sign small', 'aria-hidden': 'true' }, spec.sign) : null,
    el('span', { class: 'pref-track' }, input, el('i', { style: `--share:${share(spec.usual)}`, title: tr('common.defaultTag') })),
    spec.sign ? el('span', { class: 'pref-sign', 'aria-hidden': 'true' }, spec.sign) : null, value);
}

type ButtonKind = 'plain' | 'primary' | 'danger';
export function prefButton(label: string, run: () => unknown, kind: ButtonKind = 'plain', mark: HTMLElement | null = null): HTMLButtonElement {
  return el('button', { class: `pref-btn ${kind}`, onclick: run }, label, mark);
}
export const externalMark = (): HTMLElement => icon(EXTERNAL_ICON, true);
export function prefLink(label: string, run: () => unknown, { external = false, danger = false } = {}): HTMLButtonElement {
  return el('button', { class: 'pref-link' + (danger ? ' danger' : ''), onclick: run }, label, external ? externalMark() : null);
}
export const prefIconButton = (name: string, html: string, run: () => unknown, quiet = false): HTMLButtonElement =>
  el('button', { class: 'pref-round' + (quiet ? ' quiet' : ''), title: name, 'aria-label': name, html, onclick: run });

/** the arrow that says «this opens a page»; it points the way the window reads */
export const goArrow = (): HTMLElement => el('span', { class: 'pref-ic small pref-arrow', html: ICON.chevron });
/** a value with an arrow: the setting itself lives on another page */
export const goValue = (label: string, value: string, run: () => void): HTMLElement =>
  el('button', { class: 'pref-go', 'aria-label': label, onclick: run }, el('span', {}, value), goArrow());
/** a whole row that opens another page */
export function goRow(label: string, value: ElementChild[], run: () => void): HTMLElement {
  return el('button', { class: 'pref-row', onclick: run }, el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, label)), el('span', { class: 'pref-end' }, value, goArrow()));
}

export interface FieldOptions {
  value?: string;
  placeholder?: string;
  password?: boolean;
  /** text that is always Latin: an address, a key */
  latin?: boolean;
  maxLength?: number;
  wide?: boolean;
}
/** a text field; its placeholder always starts on the interface's own side */
export function prefField(label: string, { value = '', placeholder = '', password = false, latin = false, maxLength, wide = false }: FieldOptions = {}): { box: HTMLElement; input: HTMLInputElement } {
  const input = el('input', { type: password ? 'password' : 'text', value, placeholder, 'aria-label': label, maxlength: maxLength, spellcheck: 'false', autocomplete: 'off', class: latin ? 'latin' : null });
  return { input, box: el('label', { class: 'pref-field' + (wide ? ' wide' : '') }, input) };
}

const controlsIn = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>("button:not(:disabled), input, textarea, [contenteditable='true']")].filter((node) => node.getClientRects().length > 0);
/** draws the inside of `root` again and leaves the keyboard on the control in the same place */
export function redrawInPlace(root: HTMLElement, content: (Node | string)[]): void {
  const at = controlsIn(root).findIndex((node) => node === document.activeElement);
  root.replaceChildren(...content);
  if (at >= 0) controlsIn(root)[at]?.focus({ preventScroll: true });
}
/** Tab goes round inside `root` */
export function keepTabInside(root: HTMLElement, e: KeyboardEvent): void {
  const controls = controlsIn(root);
  const at = controls.findIndex((node) => node === document.activeElement);
  if (at >= 0 && at !== (e.shiftKey ? 0 : controls.length - 1)) return;
  e.preventDefault();
  controls.at(e.shiftKey ? -1 : 0)?.focus();
}

export const prefNote = (html: string, text: string): HTMLElement => el('p', { class: 'pref-note' }, icon(html), el('span', {}, text));
export const statusDot = (): HTMLElement => el('i', { class: 'pref-dot' });
