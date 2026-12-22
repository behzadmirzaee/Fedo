// The language list of a code block: «Text» first, then the last few used, then everything, with a search field.
import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { langLabel, langValue, TEXT_LANG } from './code-block-kinds.js';
import { t as tr, langDir } from './i18n.js';
import { recentLanguages, rememberLanguage } from './recent-languages.js';
import { el, ICON } from './ui.js';

interface Language { name: string; alias: readonly string[] }
interface LanguageMenuOptions {
  anchor: HTMLElement;
  current: string;
  languages: readonly Language[];
  pick: (value: string) => void;
  /** the menu is gone, with or without a choice */
  closed: () => void;
}

const DIAGRAM: Language = { name: 'Mermaid', alias: ['diagram', 'chart', 'نمودار'] };
const PLAIN: Language = { name: TEXT_LANG, alias: ['plain', 'txt', 'متن'] };

let closeOpen: (() => void) | null = null;
export const languageMenuOpen = (): boolean => closeOpen !== null;

export function openLanguageMenu({ anchor, current, languages, pick, closed }: LanguageMenuOptions): void {
  closeOpen?.();
  const all = [PLAIN, ...[DIAGRAM, ...languages].sort((a, b) => a.name.localeCompare(b.name, 'en'))];
  const active = langLabel(current).toLowerCase();
  const search = el('input', { type: 'text', placeholder: tr('editor.code.searchLang'), 'aria-label': tr('editor.code.searchLang'), spellcheck: 'false' });
  const list = el('div', { class: 'lm-list', role: 'listbox', 'aria-label': tr('editor.code.language') });
  const menu = el('div', { class: 'nv-lang-menu', dir: langDir() }, el('div', { class: 'lm-search' }, el('span', { html: ICON.search }), search), list);

  const close = (): void => {
    if (closeOpen !== close) return;
    closeOpen = null;
    document.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('blur', close);
    document.removeEventListener('scroll', scrolled, true);
    menu.remove();
    anchor.setAttribute('aria-expanded', 'false');
    closed();
  };
  const outside = (e: Event): void => { if (e.target instanceof Node && !menu.contains(e.target) && !anchor.contains(e.target)) close(); };
  const scrolled = (e: Event): void => { if (!(e.target instanceof Node) || !menu.contains(e.target)) close(); };
  const choose = (name: string): void => {
    if (name !== TEXT_LANG) rememberLanguage(name);
    pick(langValue(name));
    close();
  };
  const row = (lang: Language): HTMLElement => {
    const on = lang.name.toLowerCase() === active;
    const note = lang === PLAIN ? tr('editor.code.textNote') : lang === DIAGRAM ? tr('editor.code.diagramNote') : null;
    const node = el('div', { class: 'lm-row' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(on), 'data-name': lang.name },
      el('span', { dir: 'ltr' }, lang.name), on ? el('span', { class: 'lm-tick', html: ICON.check }) : note ? el('small', {}, note) : null);
    node.addEventListener('click', () => { choose(lang.name); });
    return node;
  };
  const rows = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>('.lm-row')];
  const mark = (node: HTMLElement | undefined): void => {
    for (const r of rows()) r.classList.toggle('at', r === node);
    node?.scrollIntoView({ block: 'nearest' });
  };
  const fill = (): void => {
    const q = search.value.trim().toLowerCase();
    if (q) {
      const starts = (l: Language): number => (l.name.toLowerCase().startsWith(q) ? 0 : 1);
      const hits = all.filter((l) => [l.name, ...l.alias].some((x) => x.toLowerCase().includes(q))).sort((a, b) => starts(a) - starts(b));
      list.replaceChildren(...(hits.length ? hits.map(row) : [el('div', { class: 'lm-none' }, tr('editor.code.noResult'))]));
    } else {
      const recent = recentLanguages().map((n) => all.find((l) => l.name === n)).filter((l): l is Language => !!l);
      const rest = all.filter((l) => l !== PLAIN && !recent.includes(l));
      list.replaceChildren(row(PLAIN),
        ...(recent.length ? [el('div', { class: 'lm-head' }, tr('editor.code.recent')), ...recent.map(row), el('div', { class: 'lm-head' }, tr('editor.code.all'))] : []),
        ...rest.map(row));
    }
    mark(q ? rows()[0] : rows().find((r) => r.classList.contains('on')) ?? rows()[0]);
  };
  search.addEventListener('input', fill);
  menu.addEventListener('keydown', (e) => {
    const at = rows().findIndex((r) => r.classList.contains('at'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') mark(rows()[Math.max(0, Math.min(rows().length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]);
    else if (e.key === 'Enter') { const name = rows()[at]?.dataset.name; if (name) choose(name); }
    else if (e.key === 'Escape') close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });

  closeOpen = close;
  document.body.append(menu);
  fill();
  anchor.setAttribute('aria-expanded', 'true');
  void computePosition(anchor, menu, { strategy: 'fixed', placement: 'bottom-end', middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })] })
    .then(({ x, y }) => { Object.assign(menu.style, { left: `${String(Math.round(x))}px`, top: `${String(Math.round(y))}px` }); });
  search.focus({ preventScroll: true });
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('scroll', scrolled, true);
  window.addEventListener('blur', close);
}
