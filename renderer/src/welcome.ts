// The windows of the first run: the language, the icon, and once for older users the fun icons.
import { dialogFrame, modal, openFrame } from './dialog.js';
import { messageCard } from './file-row.js';
import { UI_LANGS, t as tr } from './i18n.js';
import { LOGOS } from './logos.js';
import { ICON, el } from './ui.js';

type Logo = (typeof LOGOS)[number];
const mark = (): HTMLElement => el('span', { class: 'pick-mark', html: ICON.check });

/** the window itself switches language and side as the person picks */
export function askLanguage(current: string): Promise<string> {
  return new Promise((resolve) => {
    let lang = UI_LANGS[current] ? current : 'en';
    const say = (key: string): string => UI_LANGS[lang]?.dict[key] ?? '';
    const title = el('span'), text = el('span'), step = el('span', { class: 'dialog-note' });
    const go = el('button', { class: 'btn primary', type: 'button', onclick: () => { done(); } });
    const languages = Object.entries(UI_LANGS).sort(([a], [b]) => Number(b === 'en') - Number(a === 'en'));
    const options = languages.map(([id, info]) => ({ id, node: el('button', { class: 'lang-opt', type: 'button', dir: info?.dir, role: 'radio', onclick: () => { lang = id; paint(); } }, mark(), info?.name) }));
    const frame = dialogFrame(title, text, [el('div', { class: 'lang-opts', role: 'radiogroup' }, options.map(({ node }) => node))], [step, go]);
    const paint = (): void => {
      frame.box.dir = UI_LANGS[lang]?.dir ?? 'ltr';
      frame.box.lang = lang;
      frame.box.style.fontFamily = lang === 'en' ? "'Inter', 'Vazirmatn', sans-serif" : "'Vazirmatn', sans-serif";
      title.textContent = say('firstRun.title');
      text.textContent = say('firstRun.text');
      step.textContent = say('firstRun.step');
      go.textContent = say('firstRun.continue');
      for (const { id, node } of options) { node.classList.toggle('on', id === lang); node.setAttribute('aria-checked', String(id === lang)); }
    };
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    const done = (): void => { frame.overlay.remove(); document.removeEventListener('keydown', onKey, true); resolve(lang); };
    paint();
    document.addEventListener('keydown', onKey, true);
    openFrame(frame);
    go.focus();
  });
}

function logoGrid(list: readonly Logo[], chosen: string | null, pick: (id: string) => void): HTMLElement {
  const buttons = list.map((logo) => {
    const button = el('button', { class: 'logo-opt', type: 'button', 'data-id': logo.id, 'aria-label': logo.name, title: logo.name, onclick: () => { pick(logo.id); } }, el('img', { src: logo.url, alt: '' }), mark());
    markPicked(button, logo.id === chosen);
    return button;
  });
  return el('div', { class: 'msg-list logo-grid' }, buttons);
}
function markPicked(button: HTMLElement, on: boolean): void {
  button.classList.toggle('on', on);
  button.setAttribute('aria-pressed', String(on));
}
const paintPicked = (grids: HTMLElement[], id: string): void => {
  for (const grid of grids) grid.querySelectorAll<HTMLElement>('.logo-opt').forEach((button) => { markPicked(button, button.dataset.id === id); });
};
const part = (label: string, grid: HTMLElement): HTMLElement => el('div', { class: 'logo-part' }, el('div', { class: 'dialog-label' }, label), grid);

/** each press changes the icon at once, so closing the window keeps the last one */
export async function askLogo(current: string, choose: (id: string) => void): Promise<void> {
  const pick = (id: string): void => { paintPicked(grids, id); choose(id); };
  const grids = [false, true].map((fun) => logoGrid(LOGOS.filter((logo) => logo.fun === fun), current, pick));
  const [official, fun] = grids;
  await modal({
    title: tr('logo.firstRunTitle'), text: tr('logo.firstRunText'), note: tr('firstRun.step2'), wide: true,
    body: [part(tr('logo.official'), official ?? el('div')), part(tr('logo.parallelWorld'), fun ?? el('div'))],
    buttons: [{ label: tr('logo.start'), value: true, primary: true }],
  });
}
/** the icon that was chosen, or null to keep the one in use */
export async function askFunLogo(current: Logo | undefined): Promise<string | null> {
  let chosen: string | null = null;
  let use: HTMLButtonElement | undefined;
  const grid = logoGrid(LOGOS.filter((logo) => logo.fun), null, (id) => { chosen = id; paintPicked([grid], id); if (use) use.disabled = false; });
  const now = current ? messageCard(el('div', { class: 'msg-row' }, el('img', { class: 'logo-now', src: current.url, alt: '' }), el('span', { class: 'msg-tx' }, el('b', {}, tr('logo.currentName')), el('small', {}, tr('logo.laterHint'))))) : null;
  const sure = await modal({
    title: tr('logo.funTitle'), text: tr('logo.funHint'), wide: true, body: now ? [now, grid] : grid, onOpen: (primary) => { use = primary; },
    buttons: [{ label: tr('logo.keepCurrent'), value: false }, { label: tr('logo.useThis'), value: true, primary: true, disabled: true }],
  });
  return sure ? chosen : null;
}
