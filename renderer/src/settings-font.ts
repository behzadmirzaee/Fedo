// Settings › Font & reading: a live preview, the four document fonts, and the size and spacing new documents start with.
import { FEDO_DOC } from './default-settings.js';
import { LINE_LETTERS } from './smart-width.js';
import { DEFAULT_EN_FONT, FONTS, docFontStack, loadSystemFonts } from './fonts.js';
import { langLocale, t as tr } from './i18n.js';
import type { DocLook, FontChoice, SettingsHost } from './settings-host.js';
import { drawSetting, goArrow, prefCard, prefLink, prefSegments, prefSlider, prefTitle } from './settings-kit.js';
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

const PAGE_WIDTHS = [
  { value: 720, name: 'settings.font.narrow', preview: '66%' },
  { value: FEDO_DOC.pageWidth, name: 'settings.font.medium', preview: '80%' },
  { value: 1040, name: 'settings.font.wide', preview: '94%' },
] as const;
/** of the smart width at its usual line, in percent */
const SMART_PREVIEW = 64;
const PREVIEW_HEADING = 1.45;
const LIMITS = { fontSize: { min: 12, max: 32, step: 1 }, lineHeight: { min: 1.2, max: 3, step: 0.05 }, lineLetters: LINE_LETTERS } as const;

/** with a plain point: the Persian decimal sign reads like a slash */
const spacingText = (value: number): string => new Intl.NumberFormat(langLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value).replace('٫', '.');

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
    const { fontSize, lineHeight, pageWidth, smartWidth, lineLetters } = { ...host.docDefaults(), ...look };
    const stacks = host.docFonts(fonts);
    Object.assign(heading.style, { fontFamily: stacks.head, fontSize: `${Math.round(fontSize * PREVIEW_HEADING)}px` });
    Object.assign(text.style, { fontFamily: stacks.text, fontSize: `${fontSize}px`, lineHeight: String(lineHeight) });
    page.style.width = smartWidth ? `${String(Math.round(SMART_PREVIEW * lineLetters / FEDO_DOC.lineLetters))}%` : PAGE_WIDTHS.find((width) => width.value === pageWidth)?.preview ?? PAGE_WIDTHS[1].preview;
  };
  paint();
  return { node: el('div', { class: 'pref-preview', 'aria-label': tr('settings.font.preview'), role: 'img' }, page), paint };
}

/** stands for the smart width among the numbers */
const SMART = 0;
const widthChoice = (host: SettingsHost, changed: () => void): HTMLElement => prefSegments(tr('settings.font.pageWidth'),
  [{ value: SMART, label: tr('settings.font.smart') }, ...PAGE_WIDTHS.map(({ value, name }) => ({ value: Number(value), label: tr(name) }))],
  () => (host.docDefaults().smartWidth ? SMART : host.docDefaults().pageWidth),
  (width) => { host.setDocDefaults(width === SMART ? { smartWidth: true, pageWidth: FEDO_DOC.pageWidth } : { smartWidth: false, pageWidth: width }); changed(); });

function sizeCard(host: SettingsHost, preview: (look?: Partial<DocLook>) => void, changed: () => void): HTMLElement {
  const slider = (key: keyof typeof LIMITS, label: string, sign: string, text: (value: number) => string): HTMLElement => prefSlider({
    label, sign, ...LIMITS[key], value: host.docDefaults()[key], usual: FEDO_DOC[key], text,
    preview: (value) => preview({ [key]: value }),
    apply: (value) => { host.setDocDefaults({ [key]: value }); changed(); },
  });
  const letters = slider('lineLetters', tr('settings.font.lineLength'), '↔', (value) => tr('settings.font.letters', { n: fa(value) }));
  const showLetters = (): void => { letters.hidden = !host.docDefaults().smartWidth; };
  showLetters();
  return prefCard(
    slider('fontSize', tr('settings.font.textSize'), tr('color.glyph'), (value) => fa(value)),
    slider('lineHeight', tr('settings.font.lineHeight'), '≡', spacingText),
    drawSetting({ label: tr('settings.font.pageWidth'), hint: tr('settings.font.smartHint'), end: () => [widthChoice(host, () => { showLetters(); changed(); })] }),
    letters);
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
    reset.hidden = now.fontSize === FEDO_DOC.fontSize && now.lineHeight === FEDO_DOC.lineHeight && now.pageWidth === FEDO_DOC.pageWidth && now.smartWidth === FEDO_DOC.smartWidth && now.lineLetters === FEDO_DOC.lineLetters;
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
    ...(now.smartWidth ? [value(tr('settings.font.lineLength'), tr('settings.font.letters', { n: fa(now.lineLetters) }))] : []),
    { label: tr('settings.font.pageWidth'), hint: tr('settings.font.smartHint'), words: 'width smart هوشمند', end: () => [widthChoice(host, () => {})] },
  ];
}

export const fontPage = (host: SettingsHost, go: (id: string) => void): SettingsPage => ({
  id: 'font', name: tr('settings.sec.font'), icon: ICON.textSize, color: '#8E5BD9', group: 'document',
  view: () => ({ title: tr('settings.sec.font'), body: pageBody(host) }),
  settings: () => fontSettings(host, () => go('font')),
});
