// The two sides of a split view: the name and menu above each document, the page that asks for the
// second one, and the quiet status bar of the side not being worked on.
import { docSwitcher } from './doc-switcher.js';
import type { DocumentHost } from './document-host.js';
import { langDir, t as tr } from './i18n.js';
import { countWords } from './markdown-text.js';
import { markedName } from './marked-text.js';
import { scrollFade } from './scroll-fade.js';
import type { SplitPair, SplitSide } from './split-state.js';
import { splitOn } from './split-view.js';
import type { SplitView } from './split-view.js';
import { tabTitle } from './tab-name.js';
import { dirOfText } from './text-direction.js';
import type { Tab } from './types.js';
import { ICON, el, fa, showMenu } from './ui.js';

const SWAP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg>';
const STACK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M3 12h18"/></svg>';

type MakeDocument = () => Promise<Tab | null>;

interface SideActions {
  openDialog: () => Promise<unknown>;
  detachTabs: (list: Tab[], alwaysOnTop: boolean) => Promise<void>;
}

export interface SplitSides {
  splitHead(side: SplitSide): HTMLElement;
  splitPicker(): HTMLElement;
  paintPicker(): void;
  paintMiniBars(): void;
}

const titleDir = (t: Tab): string => dirOfText(tabTitle(t)) ?? 'auto';
const menuEdge = (r: DOMRect): number => (langDir() === 'rtl' ? r.right : r.left);

export function createSplitSides(host: DocumentHost, pair: SplitPair, view: SplitView, { openDialog, detachTabs }: SideActions): SplitSides {
  const { splitPair, setPair, tabById, sideTab, inSplit } = pair;
  const { openSplit, endSplit, swapSides, hideSide, switchSide, setSplitVert } = view;
  const isActive = (t: Tab): boolean => t === host.active();

  /** a document from «open file» or «new document», or null when nothing came of it */
  async function documentFrom(make: MakeDocument): Promise<Tab | null> {
    const before = new Set(host.tabs());
    const made = await make();
    return made ?? host.tabs().find((x) => !before.has(x)) ?? host.active() ?? null;
  }
  const fromDialog: MakeDocument = async () => { await openDialog(); return null; };
  const fromNewTab: MakeDocument = () => host.newTab({ activate: false });

  function openSwitcher(side: SplitSide, name: HTMLElement): void {
    const here = sideTab(side);
    if (!here) return;
    if (!isActive(here)) host.activateTab(here.id);
    const kept = { ...splitPair() };
    const otherId = kept[side === 'a' ? 'b' : 'a'];
    const fill = async (make: MakeDocument): Promise<void> => {
      const got = await documentFrom(make);
      if (!got || got.id === otherId) return;
      // opening a file replaces an empty untitled tab, and with it goes the pair it was part of
      if (!splitPair() && tabById(otherId)) setPair(kept);
      switchSide(side, got);
    };
    const docs = host.tabs().map((t) => ({
      title: tabTitle(t), dir: titleDir(t), state: t === here ? 'here' as const : inSplit(t) ? 'other-side' as const : 'open' as const,
      pick: () => { switchSide(side, t); },
    }));
    const r = name.getBoundingClientRect();
    name.classList.add('on');
    showMenu([{ className: 'doc-switch', panel: () => docSwitcher({ docs, openFile: () => { void fill(fromDialog); }, newDoc: () => { void fill(fromNewTab); } }) }],
      menuEdge(r), r.bottom + 6, () => name.classList.remove('on'));
  }
  function openSideMenu(side: SplitSide, dots: HTMLElement): void {
    const t = sideTab(side);
    if (!t) return;
    if (!isActive(t)) host.activateTab(t.id);
    const v = !!splitPair().vert;
    const r = dots.getBoundingClientRect();
    dots.classList.add('on');
    showMenu([
      { icon: ICON.window, label: tr('split.openInNewWindow'), run: () => detachTabs([t], false) },
      { icon: ICON.separate, label: tr('split.separateTabs'), run: () => endSplit(t.id) },
      { icon: SWAP_ICON, label: v ? tr('split.swapVert') : tr('split.swapHoriz'), run: swapSides },
      { icon: v ? ICON.split : STACK_ICON, label: v ? tr('split.viewSideBySide') : tr('split.viewTopBottom'), run: () => setSplitVert(!v) },
    ], menuEdge(r), r.bottom + 4, () => dots.classList.remove('on'));
  }
  function splitHead(side: SplitSide): HTMLElement {
    const dots = el('button', { class: 'sh-b', type: 'button', title: tr('split.sideOptions'), 'aria-label': tr('split.sideOptions'), 'aria-haspopup': 'menu', html: ICON.dots });
    const x = el('button', { class: 'sh-b', type: 'button', title: tr('split.closeSide'), 'aria-label': tr('split.closeSide'), html: ICON.x });
    const name = el('button', { class: 'sh-name', type: 'button', title: tr('split.switchDoc'), 'aria-haspopup': 'menu' }, el('span', { class: 'sh-t' }), el('span', { class: 'sh-c', html: ICON.chevDown }));
    name.addEventListener('click', () => { openSwitcher(side, name); });
    dots.addEventListener('click', () => { openSideMenu(side, dots); });
    x.addEventListener('click', () => { const t = sideTab(side); if (t) hideSide(t); });
    return el('div', { class: 'split-head', 'data-side': side, hidden: true }, name, el('span', { class: 'sh-sep' }), dots, x);
  }

  const splitPicker = (): HTMLElement => el('div', { id: 'split-pick', hidden: true });
  function paintPicker(): void {
    const box = document.querySelector('#split-pick');
    const a = sideTab('a');
    const others = host.tabs().filter((t) => t !== a);
    const chooseNew = async (make: MakeDocument): Promise<void> => {
      const keep = splitPair()?.a;
      const got = await documentFrom(make);
      const ka = tabById(keep);
      if (ka && got && got !== ka) openSplit(ka, got);
    };
    box.innerHTML = '';
    box.append(
      el('b', {}, tr('split.pickTitle')),
      others.length ? el('span', { class: 'sp-sub' }, tr('split.fromOpenTabs')) : null,
      others.length ? el('div', { class: 'sp-list' }, others.map((t) => el('button', { type: 'button', onclick: () => openSplit(a, t) },
        el('span', { class: 'ic', html: ICON.file || '' }), el('span', { class: 'sp-n', dir: titleDir(t) }, markedName(tabTitle(t)))))) : null,
      el('div', { class: 'sp-acts' },
        el('button', { type: 'button', class: 'btn', onclick: () => chooseNew(fromNewTab) }, tr('menu.file.newTab')),
        el('button', { type: 'button', class: 'btn', onclick: () => chooseNew(fromDialog) }, tr('split.openFile')),
        el('button', { type: 'button', class: 'btn ghost', onclick: () => endSplit(a.id) }, tr('common.cancel'))),
      el('span', { class: 'sp-hint' }, tr('split.dragHint')));
    const list = box.querySelector<HTMLElement>('.sp-list');
    if (list) scrollFade(list);
  }

  function paintMiniBars(): void {
    for (const m of document.querySelectorAll<HTMLElement>('.st-mini')) {
      const t = splitOn() ? sideTab(m.dataset.side === 'a' ? 'a' : 'b') : null;
      const show = !!t && !isActive(t);
      m.hidden = !show;
      if (!show) continue;
      const { words } = countWords(t.md);
      m.innerHTML = '';
      m.append(el('span', { class: 'chip words' }, tr('status.words', { n: fa(words) })));
      if (t.locked) m.append(el('span', { class: 'chip safe', html: ICON.lock + `<span>${tr('safeMode.on')}</span>` }));
      if (t.dirty) m.append(el('span', { class: 'chip' }, tr('status.unsaved')));
    }
  }
  return { splitHead, splitPicker, paintPicker, paintMiniBars };
}
