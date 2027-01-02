// Which buttons of the bars and the main menu are shown: the choice itself, and hiding one with a right-click on it.
import { BARS, BAR_IDS, itemsOf } from './bar-catalog.js';
import type { BarId, BarItem } from './bar-catalog.js';
import { closestFrom } from './dom.js';
import { aiOn } from './fedora.js';
import { t as tr } from './i18n.js';
import { onTelegramChange, telegramConnected, telegramOpenable, telegramState } from './telegram.js';
import type { Settings } from './types.js';
import { toast, undoAction } from './toast.js';
import { ICON, el, fa, showMenu } from './ui.js';

interface BarHost {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  /** opens the page where a bar is edited */
  edit: (bar: BarId) => void;
}
let host: BarHost;

// ---------- what is shown ----------
/** why a button cannot be shown at all, whatever was chosen for it */
export type Missing = 'aiOff' | 'telegramOff' | 'telegramSetup';
export function missingFor({ needs }: BarItem): Missing | null {
  if (needs === 'ai') return aiOn() ? null : 'aiOff';
  if (needs === 'telegramOn') return telegramState().enabled ? null : 'telegramOff';
  if (needs === undefined || (needs === 'telegram' ? telegramConnected() : telegramOpenable())) return null;
  return telegramState().enabled ? 'telegramSetup' : 'telegramOff';
}
const chosen = (id: string): boolean => !host.settings().hiddenItems.includes(id);
export const isShown = (item: BarItem): boolean => chosen(item.id) && !missingFor(item);

const choose = (hiddenItems: string[]): void => { host.update({ hiddenItems }); };
export function showItem(id: string, on: boolean): void {
  const others = host.settings().hiddenItems.filter((x) => x !== id);
  choose(on ? others : [...others, id]);
}
export function showWholeBar(bar: BarId): void {
  const ids = itemsOf(bar).map((item) => item.id);
  choose(host.settings().hiddenItems.filter((id) => !ids.includes(id)));
}
function hideWithUndo(item: BarItem): void {
  const before = host.settings().hiddenItems;
  showItem(item.id, false);
  toast(tr('bars.hiddenToast', { name: item.name() }), 'neutral', { icon: ICON.eyeOff, actions: [undoAction(() => { choose(before); })] });
}

export interface BarCount {
  hidden: number;
  /** buttons whose own feature is off: nobody hid them */
  missing: number;
}
export function countOf(bar: BarId): BarCount {
  const items = itemsOf(bar);
  const missing = items.filter((item) => missingFor(item)).length;
  return { missing, hidden: items.filter((item) => !missingFor(item) && !chosen(item.id)).length };
}
export function summaryOf(bar: BarId): string {
  const { hidden, missing } = countOf(bar);
  if (hidden && missing) return tr('bars.count.both', { hidden: fa(hidden), missing: fa(missing) });
  if (hidden) return tr('bars.count.hidden', { n: fa(hidden) });
  return missing ? tr('bars.count.missing', { n: fa(missing) }) : tr('bars.count.none');
}

// ---------- in the window ----------
const TOP_ACTIONS = ['split', 'pin', 'history', 'find', 'copy'];
/** one rule for each button, switched by the ids listed in `data-off` on the page */
function hidingRules(): string {
  const rules = BAR_IDS.flatMap((bar) => itemsOf(bar)).flatMap(({ id, place, alarm }) => (place
    ? [`body[data-off~='${id}'] :is(${place})${alarm ? `:not(${alarm})` : ''} { display: none; }`] : []));
  return rules.join('\n');
}
export function markHiddenItems(): void {
  const off = BAR_IDS.flatMap((bar) => itemsOf(bar)).filter((item) => !isShown(item)).map((item) => item.id);
  // a capsule or a bar with nothing left in it goes too
  if (TOP_ACTIONS.every((id) => off.includes(id))) off.push('actions');
  if (itemsOf('bottom').every((item) => off.includes(item.id))) off.push('bottom');
  document.body.dataset.off = off.join(' ');
}
/** the bar is on the page, so a short message in it can be seen */
export const bottomBarShown = (): boolean => (document.getElementById('statusbar')?.getClientRects().length ?? 0) > 0;

// ---------- the right-click ----------
interface MenuCommand { icon: string; label: string; run: () => void }
type MenuEntry = MenuCommand | 'sep';
export const editCommand = (bar: BarId): MenuCommand => ({ icon: ICON.edit, label: tr(BARS[bar].edit), run: () => { host.edit(bar); } });
export const commandsFor = (bar: BarId, item: BarItem | null, hidden: () => void = () => {}): MenuEntry[] => [
  ...(item && chosen(item.id) ? [{ icon: ICON.eyeOff, label: tr('bars.hide', { name: item.name() }), run: () => { hideWithUndo(item); hidden(); } }, 'sep' as const] : []),
  editCommand(bar),
];
/** the button of `bar` under the pointer */
const itemAt = (bar: BarId, target: EventTarget | null): BarItem | null => itemsOf(bar).find(({ place }) => place && closestFrom(target, place)) ?? null;
/** @returns false when the pointer was not on a button that can be hidden */
export function openItemMenu(bar: BarId, e: MouseEvent): boolean {
  const item = itemAt(bar, e.target);
  if (!item) return false;
  e.preventDefault();
  showMenu(commandsFor(bar, item), e.clientX, e.clientY);
  return true;
}
export function openBarMenu(bar: BarId, e: MouseEvent): void {
  e.preventDefault();
  showMenu([editCommand(bar)], e.clientX, e.clientY);
}

// ---------- the main menu ----------
interface MenuRow { id?: string }
/** the rows that are shown, each with its own right-click; `again` draws the open menu once more */
export function shownRows<Row extends MenuRow>(rows: readonly (Row | 'sep' | null)[], again: () => void): (Row | 'sep')[] {
  const items = itemsOf('menu');
  const left = rows.flatMap((row) => {
    if (!row || row === 'sep') return row ? [row] : [];
    const item = items.find((x) => x.id === row.id) ?? null;
    if (item && !isShown(item)) return [];
    return [{ ...row, context: () => commandsFor('menu', item, again) }];
  });
  return left.filter((row, i) => row !== 'sep' || (i > 0 && i < left.length - 1 && left[i - 1] !== 'sep'));
}

export function setupBarItems(own: BarHost): void {
  host = own;
  document.head.append(el('style', { id: 'bar-items' }, hidingRules()));
  onTelegramChange(markHiddenItems);
}
