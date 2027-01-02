// Find and replace: a floating card in its document's top corner (#51).
import type { DocumentHost } from './document-host.js';
import { getView } from './editor.js';
import type { FindReplace } from './find-replace.js';
import { engineFor, findField, replaceField } from './find-search.js';
import type { FindParts, FindScope, FindSearch } from './find-search.js';
import { langDir, t as tr } from './i18n.js';
import { selectedTextOf } from './pieces-selection.js';
import { sourceSelectionText } from './source-mouse-selection.js';
import { splitOn } from './split-view.js';
import { ICON, el, showMenu, standBeside } from './ui.js';

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);
/** in a sheet narrower than this (px) some buttons move into the menu */
const NARROW_FIND = 470;
/** a pause in typing before it searches (ms) */
const TYPING_MS = 120;

export interface FindCard {
  build(): HTMLElement;
  /** once the card is on the page */
  setupInputs(): void;
  open(withReplace?: boolean): void;
  close(): void;
  /** Puts the card in its document's sheet; it is dimmed while another document is being edited. */
  place(): void;
  /** Called when another tab becomes active while the card is open. */
  followTab(): void;
}

export function createFindCard(host: Pick<DocumentHost, 'tabs' | 'active'>, search: FindSearch, replace: FindReplace, parts: FindParts): FindCard {
  const findIsNarrow = (): boolean => { const sh = $('#findbar').closest('#sheet, #sheet2'); return !!sh && sh.clientWidth < NARROW_FIND; };

  function buildFindCard(): HTMLElement {
    const btn = (id: string, icon: string, title: string, run: () => void, extra = {}) =>
      el('button', { class: 'fb-btn', id, type: 'button', title, 'aria-label': title, html: icon, onclick: run, ...extra });
    const field = el('label', { class: 'fld', id: 'find-fld' },
      el('span', { class: 'ic', html: ICON.search }),
      el('input', { id: 'find-q', placeholder: tr('find.placeholder'), 'aria-label': tr('find.labelFind'), dir: 'auto', spellcheck: 'false' }),
      el('span', { class: 'count', id: 'find-count', 'aria-live': 'polite' }),
      el('button', { class: 'fb-opt', id: 'find-case', type: 'button', dir: 'ltr', title: tr('find.matchCase'), 'aria-pressed': 'false', onclick: () => toggleFindOpt('matchCase') }, el('span', { 'data-ink': 'latin' }, 'Aa')));
    // «next» sits before «previous», so in Persian it is the one on the right
    const nav = (sfx: string) => [
      btn(`find-next${sfx}`, ICON.chevDown, tr('find.next'), () => search.step(1)),
      btn(`find-prev${sfx}`, ICON.chevUp, tr('find.prev'), () => search.step(-1)),
    ];
    const more = (id: string) => btn(id, ICON.dots, tr('find.more'), () => openFindMore($(`#${id}`)), { 'aria-haspopup': 'menu' });
    const pill = el('div', { class: 'fc-pill' }, field, ...nav(''),
      el('button', { class: 'fb-text', id: 'find-rep-toggle', type: 'button', title: tr('find.replaceToggle'), 'aria-expanded': 'false', onclick: () => setFindReplace(true) },
        el('span', { class: 'ic', html: ICON.swap }), el('span', { class: 'lb' }, tr('find.replaceToggle'))),
      more('find-more'), btn('find-close', ICON.x, tr('find.close'), closeFind));
    const row = (label: string, ...kids: (HTMLElement | null)[]) => el('div', { class: 'fc-row' }, el('span', { class: 'fc-lb' }, label), ...kids);
    const panel = el('div', { class: 'fc-panel' },
      el('div', { class: 'fc-head' }, el('b', {}, tr('find.panelTitle')), more('find-more2'), btn('find-close2', ICON.x, tr('find.close'), closeFind)),
      row(tr('find.labelFind'), el('div', { class: 'fc-slot', id: 'find-slot' })),
      row(tr('find.labelReplace'), el('label', { class: 'fld' },
        el('span', { class: 'ic', html: ICON.swap }),
        el('input', { id: 'find-r', placeholder: tr('find.replacePlaceholder'), 'aria-label': tr('find.labelReplace'), dir: 'auto', spellcheck: 'false' }))),
      row(tr('find.labelScope'), el('button', { class: 'fc-dd', id: 'find-scope-dd', type: 'button', 'aria-haspopup': 'menu', onclick: () => openScopeMenu($('#find-scope-dd')) },
        el('span', { id: 'find-scope-l' }, tr('find.scopeDoc')), el('span', { class: 'ic', html: ICON.chevDown }))),
      el('div', { class: 'fc-acts' }, ...nav('2'), el('span', { class: 'grow' }),
        btn('find-presets', ICON.wand, tr('find.presets'), () => openPresetMenu($('#find-presets')), { 'aria-haspopup': 'menu' }),
        el('button', { class: 'fb-sec', type: 'button', title: tr('find.replaceAllTip'), onclick: () => { void replace.replaceAllText(); } }, tr('find.replaceAllBtn')),
        el('button', { class: 'fb-pri', type: 'button', title: tr('find.replaceOneTip'), onclick: replace.replaceOne }, tr('find.replace'))));
    const other = el('button', { class: 'fc-other', id: 'find-other', type: 'button', hidden: true, onclick: () => setFindScope('all') });
    const card = el('div', { id: 'findbar', class: 'fcard', hidden: true, dir: langDir(), role: 'search' }, pill, panel, other);
    // a dimmed card (its document is not the one being edited) wakes its document on click
    card.addEventListener('pointerdown', () => { if (card.classList.contains('idle') && search.owner) parts.activateTab(search.owner.id, { keepFocus: true }); });
    return card;
  }

  function setFindReplace(on: boolean): void {
    const bar = $('#findbar');
    const t = search.target();
    if (on && t && t.locked) { parts.showLockedToast(); return; }
    bar.classList.toggle('rep', on);
    $('#find-rep-toggle').setAttribute('aria-expanded', String(on));
    const fld = $('#find-fld');
    if (on) $('#find-slot').append(fld); else $('#findbar .fc-pill').prepend(fld);
    (on ? replaceField() : findField()).focus();
  }
  function setFindScope(scope: FindScope): void {
    search.scope = scope;
    $('#find-scope-l').textContent = tr(scope === 'all' ? 'find.scopeAll' : 'find.scopeDoc');
    search.run();
    refocusFind();
  }
  /** After a menu choice, typing goes back into the card's field. */
  function refocusFind(): void {
    (($('#findbar').classList.contains('rep') ? replaceField() : findField())).focus();
  }
  function scopeItems(): unknown[] {
    return [
      { header: tr('find.labelScope') },
      { label: tr('find.scopeDoc'), checked: search.scope === 'doc', run: () => setFindScope('doc') },
      { label: tr('find.scopeAll'), title: tr('find.scopeAllTip'), checked: search.scope === 'all', run: () => setFindScope('all') },
    ];
  }
  function menuAt(anchor: HTMLElement, items: unknown[]): HTMLElement {
    const r = anchor.getBoundingClientRect();
    anchor.classList.add('on');
    return showMenu(items, langDir() === 'rtl' ? r.right : r.left, r.bottom + 6, () => anchor.classList.remove('on'));
  }
  function openScopeMenu(anchor: HTMLElement): void { menuAt(anchor, scopeItems()); }
  function openFindMore(anchor: HTMLElement): void {
    menuAt(anchor, [
      ...scopeItems(),
      'sep',
      findIsNarrow() ? { label: tr('find.matchCase'), checked: search.options.matchCase, run: () => toggleFindOpt('matchCase') } : null,
      { label: tr('find.wholeWordTip'), checked: search.options.wholeWord, run: () => toggleFindOpt('wholeWord') },
      { label: tr('find.presets'), sub: replace.presetItems() },
    ].filter(Boolean));
  }
  function toggleFindOpt(k: keyof FindSearch['options']): void {
    search.options[k] = !search.options[k];
    const b = $('#find-case');
    b.classList.toggle('on', search.options.matchCase); b.setAttribute('aria-pressed', String(search.options.matchCase));
    search.run();
    refocusFind();
  }

  /** Puts the card in its document's sheet; it is dimmed while another document is being edited. */
  function placeFindCard(): void {
    const bar = $('#findbar');
    if (!bar || bar.hidden) return;
    const t = host.active();
    if (!search.owner || !host.tabs().includes(search.owner)) search.owner = t || null;
    const sheet = search.owner?.pane.closest('#sheet, #sheet2') || $('#sheet');
    if (bar.parentNode !== sheet) sheet.append(bar);
    bar.classList.toggle('idle', !!t && search.owner !== t);
  }
  /** Called when another tab becomes active while the card is open. */
  function findFollowTab(): void {
    const t = host.active();
    if (!t) return;
    const ownerShown = !!search.owner && search.owner !== t && splitOn() && search.owner.pane.classList.contains('shown');
    if (ownerShown && search.scope === 'doc') { placeFindCard(); return; }
    search.owner = t;
    placeFindCard();
    search.run();
  }

  function openFind(withReplace = false): void {
    const t = host.active();
    const bar = $('#findbar');
    const wasOpen = !bar.hidden;
    bar.hidden = false;
    if (!wasOpen) { search.scope = 'doc'; $('#find-scope-l').textContent = tr('find.scopeDoc'); }
    $('#btn-find').classList.add('open');
    search.owner = t || null;
    placeFindCard();
    $('#find-rep-toggle').hidden = !!t?.locked;
    const q = findField();
    let sel = '';
    if (t && t.mode === 'source' && t.cm) sel = sourceSelectionText(t.cm.state);
    else if (t) { sel = selectedTextOf(getView(t.crepe).state, ' ', ''); }
    if (sel && sel.length < 100 && !sel.includes('\n')) q.value = sel;
    if (withReplace && !t?.locked) setFindReplace(true);
    else { if (bar.classList.contains('rep') && !withReplace && !wasOpen) setFindReplace(false); q.focus(); q.select(); }
    search.run();
  }
  function closeFind(): void {
    const bar = $('#findbar');
    bar.hidden = true;
    if (bar.classList.contains('rep')) setFindReplace(false);
    $('#btn-find').classList.remove('open');
    for (const t of host.tabs()) { try { engineFor(t).clear(); } catch {} }
    search.scope = 'doc';
    $('#find-count').textContent = '';
    search.paintBadges();
    const t = search.target();
    search.owner = null;
    if (t) parts.focusEditor(t);
  }

  function openPresetMenu(anchor: HTMLElement): void {
    const menu = menuAt(anchor, replace.presetItems());
    if (menu.getBoundingClientRect().top < anchor.getBoundingClientRect().bottom) standBeside(menu, $('#findbar'));
  }
  function setupFindInputs(): void {
    const q = findField();
    const r = replaceField();
    let timer = 0;
    q.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(search.run, TYPING_MS); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); search.step(e.shiftKey ? -1 : 1); }
    });
    r.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if ((e.ctrlKey || e.metaKey) && e.altKey) void replace.replaceAllText(); else replace.replaceOne(); }
    });
  }
  return { build: buildFindCard, setupInputs: setupFindInputs, open: openFind, close: closeFind, place: placeFindCard, followTab: findFollowTab };
}
