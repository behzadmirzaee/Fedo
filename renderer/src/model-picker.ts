// The model button of the assistant's settings: a searchable list with how each model answered when it was tested.
import type { MenuElement, ModelInfo, ModelStatus } from './fedora-types.js';
import { langDir, t as tr } from './i18n.js';
import { ICON, el, fa } from './ui.js';

const POPUP_WIDTH = 320;
const POPUP_HEIGHT = 420;
const EDGE = 10;
const LEAST_BELOW = 260;

type Tone = 'ok' | 'warn' | 'bad';
const TAGS: Readonly<Record<ModelStatus, readonly [label: string, tone: Tone]>> = {
  ok: ['ai.model.tag.ok', 'ok'], minute: ['ai.model.tag.minute', 'warn'], busy: ['ai.model.tag.busy', 'warn'],
  day: ['ai.model.tag.day', 'bad'], gone: ['ai.model.tag.gone', 'bad'], badkey: ['ai.model.tag.gone', 'bad'],
};
const answers = (model: ModelInfo): boolean => model.status === 'ok' || model.status === 'minute';
function tagOf(model: ModelInfo | undefined, withOk: boolean): HTMLElement | null {
  if (!model?.status || (!withOk && model.status === 'ok')) return null;
  const [label, tone] = TAGS[model.status];
  return el('span', { class: `fd-mt ${tone}` }, tr(label));
}

export interface ModelButtonOptions {
  label: string;
  value: string;
  models: readonly ModelInfo[];
  /** what an empty choice is called; without it a model has to be chosen */
  none?: string;
  pick: (id: string) => void;
}
let closeOpen: (() => void) | null = null;

/** in the list every tested model has its tag; on the button only a problem is worth showing */
export function modelButton(options: ModelButtonOptions): HTMLElement {
  const { label, value, models, none } = options;
  const button = el('button', { class: 'pref-select pref-model', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': label },
    el('span', { class: value ? 'pref-latin' : 'usual' }, value || none || tr('ai.model.choose')), tagOf(models.find((model) => model.id === value), false), el('span', { class: 'pref-ic small', html: ICON.chevDown }));
  button.addEventListener('click', () => {
    const again = button.getAttribute('aria-expanded') === 'true';
    closeOpen?.();
    if (!again) openModels(button, options);
  });
  return button;
}

function openModels(button: HTMLElement, { label, value, models, none, pick }: ModelButtonOptions): void {
  const query = el('input', { type: 'text', placeholder: tr('ai.model.searchPh', { count: fa(models.length) }), 'aria-label': tr('ai.model.searchLabel'), spellcheck: 'false' });
  const list = el('div', { class: 'fd-mlist', role: 'listbox', 'aria-label': label });
  const manual = el('button', { class: 'fd-mman' }, el('span', { class: 'ic', html: ICON.edit }), tr('ai.model.manualBtn'));
  const box: MenuElement = el('div', { class: 'fd-mpop', dir: langDir() }, el('label', { class: 'fd-ms' }, el('span', { class: 'ic', html: ICON.search }), query), list, manual);
  let rows: HTMLElement[] = [];
  let at = -1;

  const outside = (e: MouseEvent): void => { if (e.target instanceof Node && !box.contains(e.target) && !button.contains(e.target)) close(); };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
    button.focus();
  };
  const close = (): void => {
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    box.remove();
    button.setAttribute('aria-expanded', 'false');
    closeOpen = null;
  };
  const choose = (id: string): void => { close(); pick(id); };
  const focusRow = (next: number): void => {
    if (!rows.length) return;
    at = (next + rows.length) % rows.length;
    rows.forEach((row, i) => row.classList.toggle('focus', i === at));
    rows[at].scrollIntoView({ block: 'nearest' });
  };
  const drawRow = (id: string, ...content: (HTMLElement | null)[]): HTMLElement => {
    const on = id === value;
    const row = el('button', { class: 'fd-mr' + (on ? ' on' : ''), role: 'option', 'aria-selected': String(on), onclick: () => choose(id) }, el('span', { class: 'ck', html: ICON.check }), ...content);
    row.addEventListener('mousemove', () => focusRow(rows.indexOf(row)));
    rows.push(row);
    return row;
  };
  // tags sit on the right in both languages: in Persian before the model's id (which takes the left), in English after it
  const modelRow = (model: ModelInfo): HTMLElement => {
    const tags = [tagOf(model, true), model.free ? el('span', { class: 'fd-mt ok' }, tr('ai.model.free')) : null];
    const id = el('span', { class: 'id', dir: 'ltr' }, model.id);
    return drawRow(model.id, ...(langDir() === 'rtl' ? [...tags, id] : [id, ...tags]));
  };
  const paint = (): void => {
    const wanted = query.value.trim().toLowerCase();
    const hits = models.filter((model) => model.id.toLowerCase().includes(wanted));
    const group = (title: string, of: ModelInfo[]): HTMLElement[] => (of.length ? [el('div', { class: 'fd-mh' }, title), ...of.map(modelRow)] : []);
    rows = [];
    at = -1;
    list.replaceChildren(
      ...(none && !wanted ? [drawRow('', el('span', { class: 'id' }, none))] : []),
      ...(models.some((model) => model.status)
        ? [...group(tr('ai.model.groupActive'), hits.filter(answers)), ...group(tr('ai.model.groupInactive'), hits.filter((model) => !answers(model)))]
        : group(tr('ai.model.groupAll'), hits)),
      ...(hits.length ? [] : [el('div', { class: 'fd-mempty' }, wanted ? tr('ai.model.notFound', { query: query.value.trim() }) : tr('ai.model.noList'))]));
  };
  /** a model that is not in the list, by its own name */
  const typeName = (): void => {
    const name = el('input', { type: 'text', class: 'ltr', value, placeholder: tr('ai.model.manualPh'), 'aria-label': tr('ai.model.manualLabel'), spellcheck: 'false' });
    const done = (): void => { if (name.value.trim()) choose(name.value.trim()); };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    manual.replaceWith(el('div', { class: 'fd-mmi' }, name, el('button', { class: 'fd-btn primary sm', onclick: done }, tr('common.confirm'))));
    name.focus();
  };
  manual.addEventListener('click', typeName);
  query.addEventListener('input', paint);
  query.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') focusRow(at + 1);
    else if (e.key === 'ArrowUp') focusRow(at < 0 ? rows.length - 1 : at - 1);
    else if (e.key !== 'Enter') return;
    else if (at >= 0) rows[at].click();
    else if (query.value.trim() && !rows.length) choose(query.value.trim());
    e.preventDefault();
  });

  closeOpen = close;
  document.addEventListener('mousedown', outside, true);
  document.addEventListener('keydown', onKey, true);
  button.setAttribute('aria-expanded', 'true');
  document.body.append(box);
  paint();
  // under the button, their left edges lined up (the button stands at the row's left end)
  const r = button.getBoundingClientRect();
  const width = Math.max(POPUP_WIDTH, r.width);
  const below = innerHeight - r.bottom - EDGE;
  const up = below < LEAST_BELOW && r.top > below;
  Object.assign(box.style, { width: `${width}px`, left: `${Math.max(EDGE, Math.min(r.left, innerWidth - width - EDGE))}px`, maxHeight: `${Math.min(POPUP_HEIGHT, up ? r.top - EDGE : below)}px`,
    ...(up ? { bottom: `${innerHeight - r.top + 6}px` } : { top: `${r.bottom + 6}px` }) });
  list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  query.focus();
}
