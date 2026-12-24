// Settings › Extensions: a card for each one; those with settings of their own open them in a sheet over the window's edge.
import { getLang, t as tr } from './i18n.js';
import { goArrow, prefCard, prefIconButton, prefSwitch, drawSetting, showSwitch } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import type { SettingsHost } from './settings-host.js';
import { openPicker } from './settings-picker.js';
import type { SettingsPage } from './settings-window.js';
import { SEND_ICON, setTelegramEnabled, telegramConnected, telegramState, whileShown } from './telegram.js';
import { telegramCardFoot, telegramSheet } from './telegram-sheet.js';
import { BG_COLORS, TEXT_COLORS } from './textcolor.js';
import { LANGS } from './translate.js';
import { ICON, el, kbd } from './ui.js';

const TRANSLATE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5h9M7.5 3.5v2M5 5.5c.9 3.2 3.2 5.8 6.5 7.3M10 5.5c-.9 3.2-3.2 5.8-6.5 7.3M12.5 20.5l4-9l4 9M13.8 17.5h5.4"/></svg>';

interface Extension {
  id: string;
  name: string;
  hint: string;
  icon: string;
  color: string;
  keys?: string;
  isOn: () => boolean;
  toggle: () => unknown;
  sheet?: () => HTMLElement[];
  /** what stands at the card's foot instead of its shortcut; null while it is off */
  foot?: () => { text: string; action: string } | null;
  needsSetup?: () => boolean;
}
type OwnSwitch = 'extColor' | 'extImage' | 'extTranslate' | 'extGoogle' | 'trAlts' | 'trAltClick';
const ownSwitch = (host: SettingsHost, key: OwnSwitch): Pick<Extension, 'isOn' | 'toggle'> => ({ isOn: () => host.settings()[key], toggle: () => host.update({ [key]: !host.settings()[key] }) });

// ---------- the sheets ----------
function colorSheet(): HTMLElement[] {
  const dots = (colors: readonly { c: string; name: string }[], asText: boolean): HTMLElement => el('span', { class: 'ex-sw' }, colors.map(({ c, name }) =>
    el('span', { class: 'sw' + (asText ? '' : ' bg'), title: name, style: asText ? `color:${c}` : `background:${c}` }, asText ? tr('color.glyph') : '')));
  const row = (label: string, ...value: HTMLElement[]): HTMLElement => el('div', { class: 'xd-r' }, el('span', { class: 'xd-l' }, label), ...value);
  return [row(tr('color.text'), dots(TEXT_COLORS, true)), row(tr('ext.color.bgShort'), dots(BG_COLORS, false)),
    row(tr('color.last'), kbd('Alt+H'), el('span', { class: 'row-mut wrap' }, tr('ext.color.lastHint')))];
}
function translatorSheet(host: SettingsHost): HTMLElement[] {
  const byName = getLang() === 'en' ? 2 : 1;
  const languages = LANGS.map((lang) => ({ id: lang[0], name: lang[byName] }));
  const automatic = tr('ext.translate.autoPair');
  const label = tr('translate.targetLang');
  const text = el('span', {});
  const paint = (): void => { text.textContent = languages.find((lang) => lang.id === host.settings().trTo)?.name ?? automatic; };
  const target = el('button', { class: 'pref-select', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': label }, text, el('span', { class: 'pref-ic small', html: ICON.chevDown }));
  target.addEventListener('click', () => openPicker(target, {
    label, search: tr('translate.searchLang'), current: host.settings().trTo,
    groups: [{ name: tr('common.defaultTag'), items: [{ id: 'auto', name: automatic }] }, { name: tr('ext.translate.alwaysTo'), items: languages }],
    pick: (id) => { host.update({ trTo: id }); paint(); },
  }));
  paint();
  const option = (key: OwnSwitch, name: string, hint: string): HTMLElement => {
    const { isOn, toggle } = ownSwitch(host, key);
    return drawSetting({ label: tr(name), hint: tr(hint), end: () => [prefSwitch(tr(name), isOn, toggle)] });
  };
  return [
    el('div', { class: 'pref-sheet-field' }, el('b', {}, label), target, el('small', {}, tr('ext.translate.targetHint'))),
    prefCard(option('trAlts', 'ext.translate.alts', 'ext.translate.altsHint'), option('trAltClick', 'ext.translate.instant', 'ext.translate.instantHint'),
      drawSetting({ label: tr('ext.translate.shortcut'), end: () => [kbd('Alt+T')] })),
  ];
}
function openSheet(ext: Extension, opener: HTMLElement): void {
  const box = opener.closest('.pref-modal');
  if (!box || !ext.sheet) return;
  box.querySelector('.ex-sheet-wrap')?.remove();
  const close = (): void => {
    wrap.remove();
    document.removeEventListener('keydown', onKey, true);
    if (opener.isConnected) opener.focus({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!wrap.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    const covered = [...document.querySelectorAll('.overlay')].pop() !== box.closest('.overlay') || box.querySelector('.pref-picker');
    if (e.key !== 'Escape' || covered) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  const sheet = el('div', { class: 'ex-sheet', role: 'dialog', 'aria-label': ext.name },
    el('div', { class: 'ex-sheet-hd' }, el('span', { class: 'pref-sq', style: `background:${ext.color}`, html: ext.icon }), el('b', {}, ext.name), prefIconButton(tr('common.close'), ICON.x, close)),
    el('div', { class: 'ex-sheet-body' }, ext.sheet()));
  const wrap = el('div', { class: 'ex-sheet-wrap' }, el('div', { class: 'ex-scrim', onclick: close }), sheet);
  box.append(wrap);
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => (sheet.querySelector<HTMLElement>('.ex-sheet-body button, .ex-sheet-body input') ?? sheet.querySelector('button'))?.focus({ preventScroll: true }));
}

// ---------- the cards ----------
const extensions = (host: SettingsHost): Extension[] => [
  { id: 'color', name: tr('ext.color.name'), hint: tr('ext.color.hint'), icon: ICON.palette, color: '#D6407F', ...ownSwitch(host, 'extColor'), sheet: colorSheet },
  { id: 'image', name: tr('ext.image.name'), hint: tr('ext.image.hint'), icon: ICON.image, color: '#0E7AE6', ...ownSwitch(host, 'extImage') },
  { id: 'translate', name: tr('ext.translate.name'), hint: tr('ext.translate.hint'), icon: TRANSLATE_ICON, color: '#2F7BF6', keys: 'Alt+T', ...ownSwitch(host, 'extTranslate'), sheet: () => translatorSheet(host) },
  { id: 'google', name: tr('ext.google.name'), hint: tr('ext.google.hint'), icon: ICON.search, color: '#0B8C7D', ...ownSwitch(host, 'extGoogle') },
  // its switch and connection live in the main process (electron/telegram)
  { id: 'telegram', name: tr('telegram.name'), hint: tr('telegram.hint'), icon: SEND_ICON, color: '#1787C2',
    isOn: () => telegramState().enabled, toggle: () => setTelegramEnabled(!telegramState().enabled),
    sheet: telegramSheet, foot: telegramCardFoot, needsSetup: () => telegramState().enabled && !telegramConnected() },
];
/** switched on but not usable yet: straight to its setup */
const switchOf = (ext: Extension): HTMLButtonElement => {
  const button = prefSwitch(ext.name, ext.isOn, async () => {
    await ext.toggle();
    if (ext.needsSetup?.()) openSheet(ext, button);
  });
  return button;
};
function extensionCard(ext: Extension): HTMLElement {
  const foot = el('div', { class: 'foot' });
  const toggle = switchOf(ext);
  const paint = (): void => {
    const own = ext.foot?.() ?? null;
    const more = el('button', { class: 'pref-link' }, own?.action ?? tr('settings.title'), goArrow());
    more.addEventListener('click', () => openSheet(ext, more));
    foot.replaceChildren(own ? el('span', {}, own.text) : ext.keys ? kbd(ext.keys) : el('span', {}), ...(ext.sheet && (!ext.foot || own) ? [more] : []));
  };
  paint();
  const card = el('div', { class: 'pref-ext', 'data-id': ext.id }, el('div', { class: 'top' }, el('span', { class: 'pref-sq', style: `background:${ext.color}`, html: ext.icon }), el('b', {}, ext.name), toggle), el('p', {}, ext.hint), foot);
  if (ext.foot) whileShown(card, () => { showSwitch(toggle, ext.isOn()); paint(); });
  return card;
}

/** the settings of one extension, in the window that shows the extensions */
export function openExtensionSheet(id: string): void {
  document.querySelector<HTMLElement>(`.pref-ext[data-id='${id}'] .pref-link`)?.click();
}
export const extPage = (host: SettingsHost): SettingsPage => ({
  id: 'ext', name: tr('settings.sec.ext'), icon: ICON.group, color: '#5B5BD6', group: 'tools',
  view: () => ({ title: tr('settings.sec.ext'), body: [el('div', { class: 'pref-exts' }, extensions(host).map(extensionCard))] }),
  settings: (): SettingSpec[] => extensions(host).map((ext) => ({ label: ext.name, hint: ext.hint, words: `extension افزونه ${ext.id}`, end: () => [switchOf(ext)] })),
});
