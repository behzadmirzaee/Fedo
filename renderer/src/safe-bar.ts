// Safe mode keeps the document read-only, so the editor's own selection toolbar never shows. This small bar
// takes its place with the actions that only read the text: Google search, translate and copy.
import { el, ICON } from './ui.js';
import { t as tr } from './i18n.js';
import { GOOGLE_ICON, TRANSLATE_ICON } from './translate.js';

/** What the bar can do for the current tab; google / translate are null when their extension is off. */
export interface SafeBarActions {
  google: (() => void) | null;
  translate: ((anchor: HTMLElement) => void) | null;
  copy: () => void;
}

const GAP = 10;
const EDGE = 8;

let bar: HTMLElement | null = null;

function hideBar(): void {
  if (bar) bar.remove();
  bar = null;
}

function selectionIn(root: HTMLElement): Range | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer) || !String(sel).trim()) return null;
  // a selected picture is not selected text: its caption must not bring up search and translate
  if (root.querySelector('.milkdown-image-block.selected')) return null;
  return range;
}

function button(icon: string, label: string, cls: string, run: (b: HTMLElement) => void): HTMLElement {
  const b = el('button', { class: 'sb-item ' + cls, title: label, 'aria-label': label, html: icon });
  b.addEventListener('mousedown', (e: MouseEvent) => { e.preventDefault(); }); // keep the text selected
  b.addEventListener('click', () => { run(b); });
  return b;
}

function buildBar(actions: SafeBarActions): HTMLElement {
  const web = [
    actions.google ? button(GOOGLE_ICON, tr('editor.toolbar.google'), 'g', () => { if (actions.google) actions.google(); }) : null,
    actions.translate ? button(TRANSLATE_ICON, tr('editor.toolbar.translate'), 'tr', (b) => { if (actions.translate) actions.translate(b); }) : null,
  ].filter((b): b is HTMLElement => b !== null);
  const copy = button(ICON.copy, tr('common.copy'), 'cp', () => { actions.copy(); hideBar(); });
  return el('div', { class: 'safe-bar', role: 'toolbar', 'aria-label': tr('editor.toolbar.web') },
    ...web, web.length ? el('span', { class: 'sb-div' }) : null, copy);
}

function place(b: HTMLElement, range: Range): void {
  const r = range.getBoundingClientRect();
  const w = b.offsetWidth;
  const h = b.offsetHeight;
  let top = r.top - GAP - h;
  if (top < EDGE) top = r.bottom + GAP;
  const left = Math.min(Math.max(EDGE, r.left + r.width / 2 - w / 2), innerWidth - w - EDGE);
  b.style.top = `${String(Math.round(top))}px`;
  b.style.left = `${String(Math.round(left))}px`;
}

/**
 * Shows the safe-mode bar over a selection inside `root` while `locked()` is true.
 * `actions()` is read each time the bar opens, so extension switches apply at once.
 */
export function attachSafeBar(root: HTMLElement, locked: () => boolean, actions: () => SafeBarActions): void {
  const open = (): void => {
    hideBar();
    if (!locked()) return;
    const range = selectionIn(root);
    if (!range) return;
    const b = buildBar(actions());
    document.body.append(b);
    bar = b;
    place(b, range);
  };
  root.addEventListener('mouseup', (e: MouseEvent) => { if (e.button === 0) setTimeout(open, 0); });
  root.addEventListener('contextmenu', hideBar);
  root.addEventListener('keyup', (e: KeyboardEvent) => { if (e.shiftKey || e.key === 'a') setTimeout(open, 0); });
  document.addEventListener('mousedown', (e: MouseEvent) => {
    if (bar && e.target instanceof Node && bar.contains(e.target)) return;
    hideBar();
  }, true);
  document.addEventListener('keydown', (e: KeyboardEvent) => { if (e.key === 'Escape') hideBar(); }, true);
  document.addEventListener('selectionchange', () => { if (bar && !selectionIn(root)) hideBar(); });
  document.addEventListener('scroll', () => {
    const range = bar ? selectionIn(root) : null;
    if (bar && range) place(bar, range);
  }, true);
}

/** Hides the safe-mode bar, e.g. when safe mode is turned off. */
export function closeSafeBar(): void { hideBar(); }
