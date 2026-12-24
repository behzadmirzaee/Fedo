// Settings › Appearance: the theme, the interface and the window; the app icons on a page of their own.
import { getLang, t as tr, UI_LANGS } from './i18n.js';
import { barRows, barSettings } from './settings-bars.js';
import { LOGOS } from './logos.js';
import type { SettingsHost } from './settings-host.js';
import { goArrow, goValue, prefButton, prefSegments, prefSwitch, prefTitle, redrawInPlace, settingsCard } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import { openPicker } from './settings-picker.js';
import { loadSystemFonts, FONTS, fontStack } from './fonts.js';
import type { SettingsPage, SettingsShell, SettingsSubPage, SettingsView } from './settings-window.js';
import { MORE_THEMES, THEMES } from './theme-catalog.js';
import { customSwatch, swatchOf } from './theme-swatch.js';
import type { ThemeSwatch } from './theme-swatch.js';
import { notice } from './notice.js';
import { ICON, el, fa, kbd } from './ui.js';

const GALLERY_DOTS = ['#bd93f9', '#e2b714', '#ff7a90'];

const checkMark = (): HTMLElement => el('span', { class: 'pref-check', html: ICON.check });

function themeTile(name: string, swatch: ThemeSwatch | null, on: boolean, pick: () => void, latin: boolean): HTMLElement {
  const line = (cls: string): HTMLElement => el('i', { class: cls });
  const colors = swatch ? `--page:${swatch.page};--text:${swatch.text};--side:${swatch.side};--mark:${swatch.accent}` : null;
  return el('button', { class: 'pref-theme' + (on ? ' on' : ''), 'aria-pressed': String(on), title: name, onclick: pick },
    el('span', { class: 'pref-theme-page', style: colors }, el('span', { class: 'side' }), el('span', { class: 'lines' }, line('head'), line('text'), line('text short'), line('mark')), on ? checkMark() : null),
    el('span', { class: 'pref-theme-name', dir: latin ? 'ltr' : null }, name));
}

function themeCard(host: SettingsHost): HTMLElement {
  const grid = el('div', { class: 'pref-card pref-themes' });
  const paint = (): void => {
    const { theme, lastMoreTheme } = host.settings();
    const pick = (id: string) => (): void => { host.update({ theme: id }); paint(); };
    const more = MORE_THEMES.find((x) => x.id === theme) ?? MORE_THEMES.find((x) => x.id === lastMoreTheme);
    redrawInPlace(grid, [
      ...THEMES.map((x) => themeTile(x.name, swatchOf(x.id), theme === x.id, pick(x.id), false)),
      ...(more ? [themeTile(more.name, swatchOf(more.id), theme === more.id, pick(more.id), true)] : []),
      ...host.customThemes().map((x) => themeTile(x.name, customSwatch(x.css), theme === x.id, pick(x.id), false)),
      el('button', { class: 'pref-theme more', title: tr('settings.look.moreThemesTip', { n: fa(MORE_THEMES.length) }), onclick: () => host.openThemeGallery(paint) },
        el('span', { class: 'pref-theme-page' }, el('span', { class: 'dots' }, GALLERY_DOTS.map((color) => el('i', { style: `background:${color}` }))), el('b', {}, tr('settings.look.themeCount', { n: fa(MORE_THEMES.length) }))),
        el('span', { class: 'pref-theme-name' }, tr('gallery.title')))]);
  };
  paint();
  host.reloadThemes(() => { if (grid.isConnected) paint(); });
  return grid;
}
const themeName = (host: SettingsHost): string => {
  const { theme } = host.settings();
  return [...THEMES, ...MORE_THEMES, ...host.customThemes()].find((x) => x.id === theme)?.name ?? '';
};

/** the windows reopen once in the other language, so it asks before it does */
function languageChoice(host: SettingsHost): HTMLElement {
  let wanted = getLang();
  const ask: HTMLElement = notice({ kind: 'info', title: tr('settings.look.uiLangAsk'), className: 'pref-notice', actions: [
    { label: tr('common.cancel'), run: () => { wanted = getLang(); ask.remove(); holder.replaceChildren(draw()); } },
    { label: tr('settings.look.uiLangChange'), run: () => { void host.changeLanguage(wanted); }, tone: 'primary' },
  ] });
  const draw = (): HTMLElement => prefSegments(tr('settings.look.uiLang'), Object.entries(UI_LANGS).map(([value, lang]) => ({ value, label: lang?.name ?? value })), () => wanted, (value) => {
    wanted = value;
    if (value === getLang()) ask.remove(); else holder.closest('.pref-row')?.after(ask);
  });
  const holder = el('span', {});
  holder.append(draw());
  return holder;
}

function interfaceFont(host: SettingsHost): HTMLElement {
  const label = tr('settings.look.uiFont');
  const usual = tr('font.byLanguage');
  const own = FONTS.slice(1);
  const nameOf = (id: string): string => (id ? own.find((f) => f.id === id)?.name ?? id : usual);
  const text = el('span', {}, nameOf(host.settings().uiFont));
  const button = el('button', { class: 'pref-select', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': label }, text, el('span', { class: 'pref-ic small', html: ICON.chevDown }));
  const item = (id: string, name: string): { id: string; name: string; font: string } => ({ id, name, font: fontStack(id, 'var(--font-ui)') });
  button.addEventListener('click', () => openPicker(button, {
    label, search: tr('settings.font.search'), current: host.settings().uiFont,
    groups: loadSystemFonts().then((system) => [
      { name: tr('common.defaultTag'), items: [{ id: '', name: usual }] },
      { name: tr('settings.font.appFonts'), items: own.map((f) => item(f.id, f.name)) },
      { name: tr('settings.font.windowsFonts'), items: system.map((family) => item(family, family)) },
    ]),
    pick: (id) => { host.update({ uiFont: id }); text.textContent = nameOf(id); },
  }));
  return button;
}

function logoRowEnd(host: SettingsHost, shell: SettingsShell): HTMLElement[] {
  const logo = LOGOS.find((x) => x.id === host.settings().logo);
  return [logo ? el('img', { class: 'pref-logo-now', src: logo.url, alt: '' }) : null, prefButton(tr('settings.look.changeLogo'), () => shell.go('logo'), 'plain', goArrow())].filter((x) => x !== null);
}

const interfaceSettings = (host: SettingsHost, shell: SettingsShell): SettingSpec[] => [
  { label: tr('settings.look.uiLang'), hint: tr('settings.look.uiLangHint'), words: 'language زبان فارسی انگلیسی persian english', end: () => [languageChoice(host)] },
  { label: tr('settings.look.uiFont'), hint: tr('settings.font.uiHint'), words: 'font فونت قلم', end: () => [interfaceFont(host)] },
  { label: tr('settings.sec.icon'), words: 'لوگو آیکن icon logo', end: () => logoRowEnd(host, shell) },
];
const windowSettings = (host: SettingsHost): SettingSpec[] => [
  { label: tr('settings.look.tabsPlace'), words: 'تب عمودی vertical tabs', end: () => [prefSegments(tr('settings.look.tabsPlace'), [
    { value: false, label: tr('settings.look.tabsTop'), icon: ICON.window },
    { value: true, label: tr('settings.look.tabsSide'), icon: ICON.vtabs },
  ], () => host.settings().verticalTabs, (verticalTabs) => host.update({ verticalTabs }))] },
  { label: tr('sidebar.title'), words: 'sidebar سایدبار', end: () => [kbd('Ctrl+Shift+L'), prefSwitch(tr('sidebar.title'), () => host.settings().sidebar, () => host.update({ sidebar: !host.settings().sidebar }))] },
  { label: tr('settings.look.imgFrame'), hint: tr('settings.look.imgFrameHint'), words: 'عکس تصویر image', end: () => {
    const on = (): boolean => host.settings().imgFrame;
    const sample = el('i', { class: 'pref-frame' + (on() ? ' on' : ''), 'aria-hidden': 'true' });
    return [sample, prefSwitch(tr('settings.look.imgFrame'), on, () => { host.update({ imgFrame: !on() }); sample.classList.toggle('on', on()); })];
  } },
];

export function lookPage(host: SettingsHost, shell: SettingsShell): SettingsPage {
  return {
    id: 'look', name: tr('settings.sec.look'), icon: ICON.palette, color: '#2F7BF6', group: 'document',
    view: () => ({ title: tr('settings.sec.look'), body: [
      prefTitle(tr('settings.look.theme')), themeCard(host),
      prefTitle(tr('settings.look.interface')), settingsCard(interfaceSettings(host, shell)),
      prefTitle(tr('settings.look.windowDoc')), settingsCard(windowSettings(host)),
      prefTitle(tr('bars.title')), barRows(shell),
    ] }),
    settings: () => [
      { label: tr('settings.look.theme'), words: 'تم رنگ تیره روشن شب سپیا نورد باغ دارک theme dark light color', end: () => [goValue(tr('settings.look.theme'), themeName(host), () => shell.go('look'))] },
      ...interfaceSettings(host, shell), ...windowSettings(host), ...barSettings(shell),
    ],
  };
}

export function logoPage(host: SettingsHost, shell: SettingsShell): SettingsSubPage {
  const grid = (fun: boolean, repaint: () => void): HTMLElement => el('div', { class: 'pref-logos' }, LOGOS.filter((logo) => logo.fun === fun).map((logo) => {
    const on = host.settings().logo === logo.id;
    return el('button', { class: 'pref-logo' + (on ? ' on' : ''), 'aria-label': logo.name, 'aria-pressed': String(on), onclick: () => { host.update({ logo: logo.id, logoChosen: true }); repaint(); } },
      el('img', { src: logo.url, alt: '' }), on ? checkMark() : null);
  }));
  const view = (): SettingsView => {
    const all = el('div', {});
    const paint = (): void => redrawInPlace(all, [prefTitle(tr('logo.official')), grid(false, paint), prefTitle(tr('logo.parallelWorld')), grid(true, paint)]);
    paint();
    return { title: tr('settings.sec.icon'), back: { label: tr('settings.backTo', { name: tr('settings.sec.look') }), run: () => shell.go('look') }, body: [all] };
  };
  return { id: 'logo', parent: 'look', view };
}
