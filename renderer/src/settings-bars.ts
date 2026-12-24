// Settings › Appearance › Bars and menu: each button of the window is shown or hidden on its own, with a live preview.
import { BARS, BAR_IDS, itemsOf } from './bar-catalog.js';
import type { BarId, BarItem } from './bar-catalog.js';
import { countOf, isShown, missingFor, showItem, showWholeBar, summaryOf } from './bar-items.js';
import type { Missing } from './bar-items.js';
import { barPreview } from './bar-preview.js';
import { t as tr } from './i18n.js';
import { goRow, goValue, prefCard, prefLink, prefNote, prefSwitch, prefTitle } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import type { SettingsShell, SettingsSubPage } from './settings-window.js';
import { whileShown } from './telegram.js';
import { ICON, el, kbd } from './ui.js';

const pageId = (bar: BarId): string => `bars.${bar}`;

/** where each missing feature is switched on */
const REMEDY: Record<Missing, { label: string; page: string }> = {
  aiOff: { label: 'settings.ai.turnOn', page: 'ai' },
  telegramOff: { label: 'settings.ai.turnOn', page: 'ext' },
  telegramSetup: { label: 'telegram.connect', page: 'ext' },
};
function reason(missing: Missing, shell: SettingsShell): HTMLElement {
  const { label, page } = REMEDY[missing];
  return el('small', {}, tr(`bars.missing.${missing}`), ' · ', prefLink(tr(label), () => { shell.go(page); }));
}

function itemRow(item: BarItem, shell: SettingsShell, changed: () => void, point: (id: string | null) => void): { row: HTMLElement; paint: () => void } {
  const missing = missingFor(item);
  const toggle = prefSwitch(item.name(), () => isShown(item), () => { showItem(item.id, !isShown(item)); changed(); });
  toggle.disabled = !!missing;
  if (missing) toggle.title = tr(`bars.missing.${missing}`);
  const second = missing ? reason(missing, shell) : item.hint ? el('small', {}, tr(item.hint)) : null;
  const row = el('div', { class: 'pref-row pref-item' + (second ? ' tall' : ''), 'data-item': item.id },
    el('span', { class: 'pref-ic', html: item.icon }), el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, item.name()), second),
    el('span', { class: 'pref-end' }, item.key && !missing ? kbd(item.key) : null, toggle));
  row.addEventListener('mouseenter', () => { point(item.id); });
  row.addEventListener('mouseleave', () => { point(null); });
  return { row, paint: () => row.classList.toggle('off', !isShown(item)) };
}

function drawBar(bar: BarId, shell: SettingsShell): HTMLElement[] {
  const preview = el('div', { class: `pref-sketch of-${bar}`, role: 'img', 'aria-label': tr('bars.preview') });
  const point = (id: string | null): void => {
    for (const node of preview.querySelectorAll<HTMLElement>('[data-item]')) node.classList.toggle('pointed', node.dataset.item === id);
  };
  const rows: { row: HTMLElement; paint: () => void }[] = [];
  const count = el('small', {});
  const showAll = prefLink(tr('bars.showAll'), () => { showWholeBar(bar); paint(); });
  const paint = (): void => {
    preview.replaceChildren(barPreview(bar));
    count.textContent = summaryOf(bar);
    showAll.hidden = !countOf(bar).hidden;
    for (const row of rows) row.paint();
  };
  const groups = BARS[bar].groups.flatMap((group, i) => {
    const title = prefTitle(tr(group.name));
    if (i === 0) title.append(count, showAll);
    const drawn = group.items.map((item) => itemRow(item, shell, paint, point));
    rows.push(...drawn);
    return [title, prefCard(drawn.map(({ row }) => row))];
  });
  paint();
  const list = [...groups, prefNote(ICON.info, tr(BARS[bar].note))];
  return bar === 'menu' ? [el('div', { class: 'pref-beside' }, el('div', {}, list), preview)] : [preview, ...list];
}

function barPage(bar: BarId, shell: SettingsShell): SettingsSubPage {
  return {
    id: pageId(bar), parent: 'look',
    view: () => {
      const page = el('div', {});
      // a feature switched on or off elsewhere changes which rows can be used
      const state = (): string => itemsOf(bar).map((item) => missingFor(item) ?? '').join();
      let drawn = '';
      const draw = (): void => {
        if (drawn && drawn === state()) return;
        drawn = state();
        page.replaceChildren(...drawBar(bar, shell));
      };
      draw();
      whileShown(page, draw);
      return { title: tr(BARS[bar].name), back: { label: tr('settings.backTo', { name: tr('settings.sec.look') }), run: () => { shell.go('look'); } }, body: [page] };
    },
  };
}
export const barPages = (shell: SettingsShell): SettingsSubPage[] => BAR_IDS.map((bar) => barPage(bar, shell));

/** the rows of the Appearance page that lead to them */
export const barRows = (shell: SettingsShell): HTMLElement => prefCard(BAR_IDS.map((bar) => goRow(tr(BARS[bar].name), [summaryOf(bar)], () => { shell.go(pageId(bar)); })));
export const barSettings = (shell: SettingsShell): SettingSpec[] => BAR_IDS.map((bar) => ({
  label: tr(BARS[bar].name),
  words: `پنهان مخفی نمایش ویرایش دکمه آیکن hide show toolbar status bar customize ${itemsOf(bar).map((item) => item.name()).join(' ')}`,
  end: () => [goValue(tr(BARS[bar].name), summaryOf(bar), () => { shell.go(pageId(bar)); })],
}));
