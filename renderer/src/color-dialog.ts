// «رنگ دلخواه»: any colour for the text and any for what is behind it, with a sample.
import { modal } from './dialog.js';
import { messageCard } from './file-row.js';
import { t as tr } from './i18n.js';
import { el } from './ui.js';

export interface PickedColors {
  color: string | null;
  bg: string | null;
}
const FIRST_COLOR = '#D93A3A';

function colorRow(label: string, value: string | null | undefined, changed: () => void): { node: HTMLElement; read: () => string | null } {
  let on = !!value;
  const pick = el('input', { type: 'color', value: value ?? FIRST_COLOR, 'aria-label': label });
  const hex = el('span', { class: 'hex', dir: 'ltr' });
  const turn = el('button', { class: 'dialog-switch', type: 'button', role: 'switch', 'aria-label': label });
  const paint = (): void => {
    pick.hidden = hex.hidden = !on;
    hex.textContent = pick.value.toUpperCase();
    turn.setAttribute('aria-checked', String(on));
    changed();
  };
  turn.addEventListener('click', () => { on = !on; paint(); });
  pick.addEventListener('input', paint);
  queueMicrotask(paint);
  return { node: el('div', { class: 'msg-row color-row' }, el('label', {}, label), hex, pick, turn), read: () => (on ? pick.value.toUpperCase() : null) };
}
export async function askColors(now: { color?: string | null; bg?: string | null }): Promise<PickedColors | null> {
  const sample = el('span', {}, tr('color.sample'));
  const paint = (): void => {
    sample.style.color = text.read() ?? '';
    sample.style.backgroundColor = behind.read() ?? '';
  };
  const text = colorRow(tr('color.text'), now.color, paint);
  const behind = colorRow(tr('color.bg'), now.bg, paint);
  const sure = await modal({ title: tr('color.customTitle'), body: [el('div', { class: 'msg-list color-sample' }, sample), messageCard(text.node, behind.node)],
    buttons: [{ label: tr('common.cancel'), value: false }, { label: tr('common.apply'), value: true, primary: true }] });
  return sure ? { color: text.read(), bg: behind.read() } : null;
}
