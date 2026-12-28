// The controls for the look of a document, shared by the settings and the size panel: its sliders, and smart or classic.
import { DOC_LIMITS } from './default-settings.js';
import { langLocale, t as tr } from './i18n.js';
import type { DocLook } from './settings-host.js';
import { prefSegments, prefSlider } from './settings-kit.js';
import { el, fa } from './ui.js';
import { openWidthGuide } from './width-guide.js';
import type { WidthHost } from './width-guide.js';

type SliderKey = keyof typeof DOC_LIMITS;

/** with a plain point: the Persian decimal sign reads like a slash */
export const spacingText = (value: number): string => new Intl.NumberFormat(langLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value).replace('٫', '.');
export const lettersText = (value: number): string => tr('settings.font.letters', { n: fa(value) });

const LINE = { label: 'settings.font.lineLength', sign: () => '↔', text: lettersText };
const SLIDERS: Readonly<Record<SliderKey, { label: string; sign: () => string; text: (value: number) => string }>> = {
  fontSize: { label: 'settings.font.textSize', sign: () => tr('color.glyph'), text: (value) => fa(value) },
  lineHeight: { label: 'settings.font.lineHeight', sign: () => '≡', text: spacingText },
  lineLetters: LINE,
  classicLetters: LINE,
};

export interface LookHost {
  look: () => DocLook;
  /** the value the slider marks */
  usual: DocLook;
  /** while the slider moves */
  preview: (patch: Partial<DocLook>) => void;
  apply: (patch: Partial<DocLook>) => void;
  /** a sign at both ends of a slider */
  signs?: boolean;
}

export function lookSlider(host: LookHost, key: SliderKey): HTMLElement {
  const { label, sign, text } = SLIDERS[key];
  return prefSlider({
    label: tr(label), sign: host.signs ? sign() : undefined, ...DOC_LIMITS[key], value: host.look()[key], usual: host.usual[key], text,
    preview: (value) => host.preview({ [key]: value }),
    apply: (value) => host.apply({ [key]: value }),
  });
}

/** the length of a line: each kind of page has its own, and only the one in use shows */
export function lineSliders(host: LookHost): { rows: HTMLElement[]; paint: () => void } {
  const smart = lookSlider(host, 'lineLetters'), classic = lookSlider(host, 'classicLetters');
  const paint = (): void => { smart.hidden = !host.look().smartWidth; classic.hidden = !smart.hidden; };
  paint();
  return { rows: [smart, classic], paint };
}

/** smart or classic, and the line under it that says what the chosen one does */
export function widthChoice({ isSmart, choose }: WidthHost): { choice: HTMLElement; hint: HTMLElement } {
  const says = el('span');
  const paint = (): void => { says.textContent = tr(isSmart() ? 'settings.font.smartHint' : 'settings.font.classicHint'); };
  const choice = prefSegments(tr('settings.font.pageWidth'), [{ value: true, label: tr('settings.font.smart') }, { value: false, label: tr('settings.font.classic') }],
    isSmart, (smart) => { choose(smart); paint(); });
  const [smartButton, classicButton] = choice.querySelectorAll('button');
  const link = el('button', { class: 'width-link', type: 'button', onclick: () => {
    openWidthGuide({ isSmart, choose: (smart) => { (smart ? smartButton : classicButton).click(); } });
  } }, tr('width.compare'));
  paint();
  return { choice, hint: el('span', { class: 'width-hint' }, says, ' ', link) };
}
