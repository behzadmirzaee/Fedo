// The window that shows, with pictures, what the smart and the classic page width do. A press on a picture chooses it.
import { openFrame } from './dialog.js';
import { keepFocus } from './focus-back.js';
import { langDir, t as tr } from './i18n.js';
import { ICON, el } from './ui.js';
import { widthSketch } from './width-sketch.js';

export interface WidthHost {
  isSmart: () => boolean;
  choose: (smart: boolean) => void;
}

const KINDS = [
  { smart: true, name: 'settings.font.smart', text: 'width.smartText', goodFor: 'width.smartFor' },
  { smart: false, name: 'settings.font.classic', text: 'width.classicText', goodFor: 'width.classicFor' },
] as const;
const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

export function openWidthGuide({ isSmart, choose }: WidthHost): void {
  const focusBack = keepFocus();
  const cards = KINDS.map(({ smart, name, text, goodFor }) => el('button', { class: 'width-card', type: 'button', role: 'radio', onclick: () => { pick(smart); } },
    el('span', { class: 'width-sketch', html: widthSketch(smart, langDir() === 'rtl', `width-${smart ? 'smart' : 'classic'}`) }),
    el('span', { class: 'width-name' }, el('i'), tr(name)),
    el('span', { class: 'width-text' }, tr(text)),
    el('span', { class: 'width-text' }, el('b', {}, tr('width.goodFor')), ' ', tr(goodFor))));
  const paint = (): void => {
    KINDS.forEach(({ smart }, i) => {
      const on = smart === isSmart();
      cards[i].setAttribute('aria-checked', String(on));
      cards[i].tabIndex = on ? 0 : -1;
    });
  };
  const pick = (smart: boolean): void => { choose(smart); paint(); };
  const close = (): void => { overlay.remove(); document.removeEventListener('keydown', onKey, true); focusBack(); };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (!ARROWS.includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    pick(!isSmart());
    cards.find((card) => card.tabIndex === 0)?.focus();
  };
  const title = tr('settings.font.pageWidth');
  const box = el('div', { class: 'dialog width-guide', dir: langDir(), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('div', { class: 'width-head' }, el('h3', {}, title), el('button', { class: 'pref-round', type: 'button', title: tr('common.close'), 'aria-label': tr('common.close'), html: ICON.x, onclick: () => { close(); } })),
    el('div', { class: 'width-cards', role: 'radiogroup', 'aria-label': title }, cards));
  const overlay = el('div', { class: 'overlay' }, box);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  paint();
  openFrame({ box, overlay });
  cards.find((card) => card.tabIndex === 0)?.focus();
}
