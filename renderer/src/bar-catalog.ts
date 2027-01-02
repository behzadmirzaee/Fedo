// The buttons of the window that can be hidden one by one: the top bar, the bottom bar and the main menu.
import { aiName } from './fedora.js';
import { t as tr } from './i18n.js';
import { CLOUD_ICON, SEND_ICON } from './telegram.js';
import { ICON } from './ui.js';

/**
 * What has to be there before a button exists at all.
 * `telegramOn`: the extension, connected or not.
 * `telegramDocs`: a connection, or documents of an earlier one that are still on this computer.
 */
export type BarNeed = 'ai' | 'telegram' | 'telegramOn' | 'telegramDocs';
export interface BarItem {
  id: string;
  name: () => string;
  icon: string;
  key?: string;
  needs?: BarNeed;
  /** a second line under its name, where it is edited */
  hint?: string;
  /** where it stands in the window; the rows of the menu are drawn from their id */
  place?: string;
  /** shown whatever was chosen, so a problem is never out of sight */
  alarm?: string;
}
export interface BarGroup {
  name: string;
  items: readonly BarItem[];
}
interface Bar {
  name: string;
  /** the command that opens its page */
  edit: string;
  note: string;
  groups: readonly BarGroup[];
}

type More = Omit<BarItem, 'id' | 'name' | 'icon'>;
const item = (id: string, name: string, icon: string, more: More = {}): BarItem => ({ id, name: () => tr(name).replace(/…$/, ''), icon, ...more });

export const BARS = {
  top: {
    name: 'bars.top', edit: 'bars.top.edit', note: 'bars.top.note',
    groups: [{ name: 'bars.top.items', items: [
      { id: 'fedora', name: () => aiName(), icon: ICON.spark, key: 'Ctrl+J', needs: 'ai', place: '#btn-fedora' },
      item('tab-telegram', 'bars.item.tabTelegram', SEND_ICON, { needs: 'telegramOn', place: '.t-tg' }),
      item('split', 'toolbar.split', ICON.split, { key: 'Ctrl+\\', place: '#btn-split' }),
      item('pin', 'toolbar.pin', ICON.pin, { place: '#btn-pin' }),
      item('history', 'toolbar.history', ICON.history, { key: 'Ctrl+Shift+H', place: '#btn-history' }),
      item('find', 'toolbar.find', ICON.search, { key: 'Ctrl+F', place: '#btn-find' }),
      item('copy', 'toolbar.copyAll', ICON.copy, { place: '#btn-copyall' }),
    ] }],
  },
  bottom: {
    name: 'bars.bottom', edit: 'bars.bottom.edit', note: 'bars.bottom.note',
    groups: [{ name: 'bars.bottom.items', items: [
      item('words', 'bars.item.words', ICON.words, { place: '#st-words, #st-sel, .st-mini .words' }),
      item('safe', 'safeMode.title', ICON.unlock, { key: 'F8', place: '#st-lock, .st-mini .safe' }),
      item('telegram', 'telegram.short', SEND_ICON, { needs: 'telegram', hint: 'bars.item.telegramHint', place: '#st-telegram', alarm: '.failed' }),
      item('dir', 'settings.write.dir', ICON.dirAuto, { place: '#st-dir' }),
      item('size', 'status.size', ICON.textSize, { place: '#st-size' }),
      item('zoom', 'bars.item.zoom', ICON.zoomIn, { key: 'Ctrl+=', place: '.zoomer' }),
    ] }],
  },
  menu: {
    name: 'toolbar.mainMenu', edit: 'bars.menu.edit', note: 'bars.menu.note',
    groups: [
      { name: 'bars.menu.tiles', items: [
        item('menu-new', 'menu.file.newTab', ICON.plusSquare, { key: 'Ctrl+T' }),
        item('menu-open', 'common.open', ICON.folder, { key: 'Ctrl+O' }),
        item('menu-save', 'common.save', ICON.save, { key: 'Ctrl+S' }),
        item('menu-export', 'menu.file.export', ICON.download),
      ] },
      { name: 'bars.menu.file', items: [
        item('menu-quick', 'menu.file.quickOpen', ICON.search, { key: 'Ctrl+P' }),
        item('menu-telegram', 'telegram.open.menu', CLOUD_ICON, { needs: 'telegramDocs' }),
        item('menu-folder', 'menu.file.openFolder', ICON.folder, { key: 'Ctrl+Shift+O' }),
        item('menu-save-as', 'menu.file.saveAsDots', ICON.save, { key: 'Ctrl+Shift+S' }),
        item('menu-save-all', 'common.saveAll', ICON.copy, { key: 'Ctrl+Alt+S' }),
        item('menu-window', 'menu.file.newWindow', ICON.window, { key: 'Ctrl+N' }),
      ] },
      { name: 'settings.keys.view', items: [
        item('menu-outline', 'sidebar.outline', ICON.sidebar, { key: 'Ctrl+Shift+1' }),
        item('menu-files', 'sidebar.filesRecent', ICON.folder, { key: 'Ctrl+Shift+3' }),
        item('menu-vtabs', 'settings.look.verticalTabs', ICON.vtabs),
        item('menu-source', 'status.sourceCode', ICON.code, { key: 'Ctrl+/' }),
      ] },
      { name: 'bars.menu.app', items: [
        item('menu-look', 'settings.sec.look', ICON.palette),
        item('menu-keys', 'menu.shortcuts', ICON.keyboard),
        item('menu-update', 'settings.sec.about', ICON.download),
      ] },
    ],
  },
} as const satisfies Record<string, Bar>;

export type BarId = keyof typeof BARS;
export const BAR_IDS = ['top', 'bottom', 'menu'] as const satisfies readonly BarId[];
export const itemsOf = (bar: BarId): readonly BarItem[] => BARS[bar].groups.flatMap((group): readonly BarItem[] => group.items);
