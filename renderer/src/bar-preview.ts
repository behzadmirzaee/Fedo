// A small copy of the top bar, the bottom bar or the main menu, with only the buttons that are shown.
import { BARS } from './bar-catalog.js';
import type { BarId, BarItem } from './bar-catalog.js';
import { isShown } from './bar-items.js';
import { aiIconHTML, aiName } from './fedora.js';
import { t as tr } from './i18n.js';
import { PLANE_ICON } from './telegram.js';
import { ICON, el, fa, plusValMinus, rtlFirst } from './ui.js';
import type { ElementChild } from './ui.js';

const SAMPLE_WORDS = 128;

const ic = (html: string): HTMLElement => el('span', { class: 'ic', html });
type Draw = (item: BarItem) => HTMLElement;
/** `item` as `draw` makes it, or nothing when it is hidden */
function shown(item: BarItem, draw: Draw): HTMLElement | null {
  if (!isShown(item)) return null;
  const node = draw(item);
  node.dataset.item = item.id;
  return node;
}
const pick = (bar: 'top' | 'bottom', id: string, draw: Draw): HTMLElement | null => {
  const item = BARS[bar].groups[0].items.find((x) => x.id === id);
  return item ? shown(item, draw) : null;
};

const iconButton = (html: string): HTMLElement => el('span', { class: 'icon-btn', html });
function topBar(): HTMLElement {
  const actions = ['split', 'pin', 'history', 'find', 'copy'].map((id) => pick('top', id, (item) => iconButton(item.icon))).filter((x) => x !== null);
  return el('div', { class: 'bar' },
    el('span', { class: 'cap fixed menu-button' }, iconButton(ICON.menu)),
    pick('top', 'fedora', () => el('span', { class: 'fd-pill' }, ic(aiIconHTML()), el('span', { class: 'nm' }, aiName()))),
    el('span', { class: 'cap tabs' }, el('span', { class: 'tab active' }, el('span', { class: 't-title' }, tr('doc.untitled')), pick('top', 'tab-telegram', () => el('span', { class: 't-tg sent', html: PLANE_ICON }))),
      el('span', { class: 'fixed' }, iconButton(ICON.plus))),
    el('span', { class: 'grow' }),
    actions.length ? el('span', { class: 'cap actions' }, actions) : null);
}

function bottomBar(): HTMLElement {
  const chip = (...content: ElementChild[]): HTMLElement => el('span', { class: 'chip' }, content);
  const side = (html: string, label = ''): HTMLElement => el('span', { class: 'sg' + (label ? ' on' : '') }, ic(html), label ? el('span', { class: 'sg-l' }, label) : null);
  const items = [
    pick('bottom', 'words', () => chip(tr('status.words', { n: fa(SAMPLE_WORDS) }))),
    pick('bottom', 'safe', (item) => chip(ic(item.icon), tr('safeMode.title'))),
    pick('bottom', 'telegram', (item) => chip(ic(item.icon))),
    el('span', { class: 'grow' }),
    pick('bottom', 'dir', () => el('span', { class: 'dirseg' }, rtlFirst([side(ICON.dirRtl), side(ICON.dirAuto, tr('dir.auto')), side(ICON.dirLtr)]))),
    pick('bottom', 'size', (item) => chip(ic(item.icon), tr('status.size'))),
    pick('bottom', 'zoom', () => el('span', { class: 'zoomer' }, ...plusValMinus(ic(ICON.plus), el('b', {}, el('span', { 'data-ink': 'latin' }, tr('status.percent', { n: fa(100) }))), ic(ICON.minus)))),
  ].filter((x) => x !== null);
  return items.length > 1 ? el('div', { class: 'bar' }, items) : el('div', { class: 'bar none' }, tr('bars.bottom.gone'));
}

function mainMenu(): HTMLElement {
  const [tiles, ...lists] = BARS.menu.groups;
  const row: Draw = (item) => el('span', { class: 'row' }, ic(item.icon), el('span', {}, item.name()));
  const top = tiles.items.map((item) => shown(item, () => el('span', { class: 'tile' }, ic(item.icon), el('span', {}, item.name())))).filter((x) => x !== null);
  const settings = el('span', { class: 'row fixed' }, ic(ICON.settings), el('span', {}, tr('settings.title')));
  const groups = lists.map((group) => {
    const rows = group.items.map((item) => shown(item, row)).filter((x) => x !== null);
    // «Settings» always stays, after «Appearance»
    if (group.name === 'bars.menu.app') rows.splice(rows[0]?.dataset.item === 'menu-look' ? 1 : 0, 0, settings);
    return rows;
  }).filter((rows) => rows.length > 0);
  return el('div', { class: 'mini' }, top.length ? el('div', { class: 'tiles', style: `--n:${top.length}` }, top) : null, groups.map((rows) => el('div', { class: 'group' }, rows)));
}

const DRAW: Record<BarId, () => HTMLElement> = { top: topBar, bottom: bottomBar, menu: mainMenu };
export function barPreview(bar: BarId): HTMLElement {
  const node = DRAW[bar]();
  node.inert = true;
  return node;
}
