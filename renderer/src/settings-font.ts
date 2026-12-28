// Settings › Font & reading: a live preview, the four document fonts, and the size and spacing new documents start with.
import { FEDO_DOC } from './default-settings.js';
import { DEFAULT_EN_FONT, FONTS, docFontStack, loadSystemFonts } from './fonts.js';
import { t as tr } from './i18n.js';
import { lettersText, lineSliders, lookSlider, spacingText, widthChoice } from './look-controls.js';
import type { LookHost } from './look-controls.js';
import type { DocLook, FontChoice, SettingsHost } from './settings-host.js';
import { drawSetting, goArrow, prefCard, prefLink, prefTitle } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import { openPicker } from './settings-picker.js';
import type { PickerItem } from './settings-picker.js';
import type { SettingsPage } from './settings-window.js';
import { ICON, el, fa } from './ui.js';

type FontKey = keyof FontChoice;
interface FontSlot {
  key: FontKey;
  /** the name the search shows and screen readers say */
  label: string;
  /** what an empty choice means */
  usual: string;
  own: readonly { id: string; name: string }[];
  sample: string;
}

/** the text of the preview at the smart width's usual line, and at most, in percent */
const PREVIEW_TEXT = 64;
const PREVIEW_MAX = 94;
const PREVIEW_HEADING = 1.45;
const LOOK_KEYS = ['fontSize', 'lineHeight', 'smartWidth', 'lineLetters', 'classicLetters'] as const satisfies readonly (keyof DocLook)[];

function fontSlots(): Record<FontKey, FontSlot> {
  const own = FONTS.slice(1);
  const vazirmatn = { id: 'Vazirmatn', name: 'Vazirmatn' };
  const same = tr('font.sameAsText');
  const fa1 = tr('settings.font.sampleFa');
  return {
    textFont: { key: 'textFont', label: tr('settings.font.textFa'), usual: tr('font.themeDefault'), own, sample: fa1 },
    textFontEn: { key: 'textFontEn', label: tr('settings.font.textEn'), usual: `${DEFAULT_EN_FONT} · ${tr('common.defaultTag')}`, own: [vazirmatn], sample: 'Sample' },
    headFont: { key: 'headFont', label: tr('settings.font.headFa'), usual: same, own, sample: fa1 },
    headFontEn: { key: 'headFontEn', label: tr('settings.font.headEn'), usual: same, own: [{ id: 'Inter', name: 'Inter' }, vazirmatn], sample: 'Sample' },
  };
}
const chosen = (host: SettingsHost, key: FontKey): string => host.settings()[key] ?? '';

function fontButton(host: SettingsHost, slot: FontSlot, tryOn: (choice: FontChoice) => void): HTMLElement {
  const name = el('span', {});
  const button = el('button', { class: 'pref-select', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': slot.label }, name, el('span', { class: 'pref-ic small', html: ICON.chevDown }));
  const paint = (): void => {
    const id = chosen(host, slot.key);
    name.textContent = id ? slot.own.find((font) => font.id === id)?.name ?? id : slot.usual;
    name.style.fontFamily = id ? docFontStack(id, id) : '';
    name.classList.toggle('usual', !id);
  };
  const item = (id: string, label: string): PickerItem => ({ id, name: label, sample: slot.sample, font: docFontStack(id, id) });
  button.addEventListener('click', () => openPicker(button, {
    label: slot.label, search: tr('settings.font.search'), current: chosen(host, slot.key),
    groups: loadSystemFonts().then((system) => [
      { name: tr('common.defaultTag'), items: [{ id: '', name: slot.usual }] },
      { name: tr('settings.font.appFonts'), items: slot.own.map((font) => item(font.id, font.name)) },
      { name: tr('settings.font.windowsFonts'), items: system.map((family) => item(family, family)) },
    ]),
    peek: (id) => tryOn(id === null ? {} : { [slot.key]: id }),
    pick: (id) => { host.update({ [slot.key]: id }); paint(); tryOn({}); },
  }));
  paint();
  return button;
}

/** a heading and two lines of text as a document would show them; `paint` tries values on without keeping them */
function livePreview(host: SettingsHost): { node: HTMLElement; paint: (look?: Partial<DocLook>, fonts?: FontChoice) => void } {
  const heading = el('div', { class: 'head' }, tr('settings.font.sampleHeading'));
  const text = el('div', {}, tr('settings.font.sampleText'));
  const page = el('div', { class: 'pref-preview-page' }, heading, text);
  const paint = (look: Partial<DocLook> = {}, fonts: FontChoice = {}): void => {
    const { fontSize, lineHeight, smartWidth, lineLetters, classicLetters } = { ...host.docDefaults(), ...look };
    const stacks = host.docFonts(fonts);
    Object.assign(heading.style, { fontFamily: stacks.head, fontSize: `${Math.round(fontSize * PREVIEW_HEADING)}px` });
    Object.assign(text.style, { fontFamily: stacks.text, fontSize: `${fontSize}px`, lineHeight: String(lineHeight) });
    page.style.width = `${String(Math.min(PREVIEW_MAX, Math.round(PREVIEW_TEXT * (smartWidth ? lineLetters : classicLetters) / FEDO_DOC.lineLetters)))}%`;
  };
  paint();
  return { node: el('div', { class: 'pref-preview', 'aria-label': tr('settings.font.preview'), role: 'img' }, page), paint };
}

function widthSetting(host: SettingsHost, changed: () => void): SettingSpec {
  const { choice, hint } = widthChoice({
    isSmart: () => host.docDefaults().smartWidth,
    choose: (smartWidth) => { host.setDocDefaults({ smartWidth }); changed(); },
  });
  return { label: tr('settings.font.pageWidth'), hint: tr('settings.font.smartHint'), liveHint: hint, words: 'width smart classic هوشمند کلاسیک', end: () => [choice] };
}

function sizeCard(host: SettingsHost, preview: (look?: Partial<DocLook>) => void, changed: () => void): HTMLElement {
  const look: LookHost = { look: host.docDefaults, usual: FEDO_DOC, signs: true, preview, apply: (patch) => { host.setDocDefaults(patch); changed(); } };
  const line = lineSliders(look);
  return prefCard(lookSlider(look, 'fontSize'), lookSlider(look, 'lineHeight'), drawSetting(widthSetting(host, () => { line.paint(); changed(); })), line.rows);
}

function pageBody(host: SettingsHost): HTMLElement[] {
  const slots = fontSlots();
  const preview = livePreview(host);
  const tryOn = (choice: FontChoice): void => preview.paint({}, choice);
  const button = (key: FontKey): HTMLElement => fontButton(host, slots[key], tryOn);
  const column = (text: string): HTMLElement => el('span', { class: 'column' }, text);
  const name = (text: string): HTMLElement => el('span', { class: 'pref-name' }, text);
  const fonts = el('div', { class: 'pref-card pref-fonts' },
    el('span', {}), column(tr('settings.font.persian')), column(tr('settings.font.english')),
    name(tr('settings.font.body')), button('textFont'), button('textFontEn'),
    name(tr('settings.font.headGroup')), button('headFont'), button('headFontEn'));

  const reset = prefLink(tr('common.resetDefault'), () => { host.setDocDefaults({ ...FEDO_DOC }); drawSizes(); });
  const sizes = el('div', {});
  const paintReset = (): void => {
    const now = host.docDefaults();
    reset.hidden = LOOK_KEYS.every((key) => now[key] === FEDO_DOC[key]);
    preview.paint();
  };
  const drawSizes = (): void => { sizes.replaceChildren(sizeCard(host, preview.paint, paintReset)); paintReset(); };
  drawSizes();
  return [preview.node, prefTitle(tr('settings.font.fonts'), tr('settings.font.docFontsHint')), fonts,
    prefTitle(tr('settings.font.sizes'), tr('settings.font.sizesNote'), reset), sizes];
}

/** in the search results the same controls work without the preview */
function fontSettings(host: SettingsHost, open: () => void): SettingSpec[] {
  const words = 'font فونت قلم';
  const now = host.docDefaults();
  const value = (label: string, text: string): SettingSpec => ({ label, words: 'size سایز اندازه spacing', end: () => [el('button', { class: 'pref-go', 'aria-label': label, onclick: open }, el('span', {}, text), goArrow())] });
  return [
    ...Object.values(fontSlots()).map((slot) => ({ label: slot.label, words, end: () => [fontButton(host, slot, () => {})] })),
    value(tr('settings.font.textSize'), fa(now.fontSize)), value(tr('settings.font.lineHeight'), spacingText(now.lineHeight)),
    value(tr('settings.font.lineLength'), lettersText(now.smartWidth ? now.lineLetters : now.classicLetters)),
    widthSetting(host, () => {}),
  ];
}

export const fontPage = (host: SettingsHost, go: (id: string) => void): SettingsPage => ({
  id: 'font', name: tr('settings.sec.font'), icon: ICON.textSize, color: '#8E5BD9', group: 'document',
  view: () => ({ title: tr('settings.sec.font'), body: pageBody(host) }),
  settings: () => fontSettings(host, () => go('font')),
});
