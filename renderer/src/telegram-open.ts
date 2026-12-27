// «Open from Telegram»: the documents that have a message in the person's own chat, to open again from there.
// Without a connection it lists those Fedo has a copy of (#191).
import * as z from 'zod/mini';
import { langDir, t as tr } from './i18n.js';
import { notice } from './notice.js';
import { ICON, el, fa, faClock, faDayRel, kbd } from './ui.js';
import { fuzzyScore } from './fuzzy.js';
import { markedName } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import { CLOUD_ICON, PLANE_ICON, SEND_ICON, telegramConnected, whileShown } from './telegram.js';
import type { Tab } from './types.js';

const api = window.api;

const TelegramDoc = z.object({
  id: z.string(),
  path: z.string(),
  name: z.string(),
  savedAt: z.number(),
  /** its file is still on this computer */
  here: z.boolean(),
  /** the last save has not reached Telegram yet */
  waiting: z.boolean(),
});
export type TelegramDoc = z.infer<typeof TelegramDoc>;
const TelegramDocs = z.array(TelegramDoc);

const FetchedText = z.object({
  ok: z.literal(true),
  content: z.string(),
  /** with the smaller copies of its pictures */
  light: z.boolean(),
  /** of Fedo's own copy, when it has one */
  version: z.optional(z.string()),
});
export type FetchedText = z.infer<typeof FetchedText>;
const ReadAnswer = z.union([FetchedText, z.object({ ok: z.literal(false), error: z.string() })]);
export type ReadAnswer = z.infer<typeof ReadAnswer>;

export async function readFromTelegram(id: string): Promise<ReadAnswer> {
  const answer = ReadAnswer.safeParse(await api.tgRead(id).catch(() => null));
  return answer.success ? answer.data : { ok: false, error: 'offline' };
}

export interface OpenHost {
  /** the tab that already shows this document */
  tabFor(doc: TelegramDoc): Tab | undefined;
  show(tab: Tab): void;
  openFile(path: string): void;
  /** the document has no file on this computer: its text came from Telegram */
  openFetched(doc: TelegramDoc, text: FetchedText): void;
  closed(): void;
}

type RowState = 'busy' | 'big' | 'failed';
/** errors that may be over in a moment */
export const UNREACHABLE: ReadonlySet<string> = new Set(['offline', 'busy', 'flood', 'stopped']);

const icon = (html: string): HTMLElement => el('span', { class: 'ic', html });
const hint = (keys: string[], text: string): HTMLElement =>
  el('span', { class: 'qo-hint' }, el('span', { class: 'kb', dir: 'ltr' }, keys.map((key) => el('kbd', {}, key))), text);

export async function openTelegramList(host: OpenHost): Promise<void> {
  if (document.querySelector('.qo-overlay')) return;
  const read = TelegramDocs.safeParse(await api.tgDocs().catch(() => []));
  const docs = read.success ? read.data : [];
  const states = new Map<string, RowState>();
  let shown: TelegramDoc[] = [];
  let sel = 0;
  let unreachable: TelegramDoc | null = null;

  const input = el('input', { type: 'text', placeholder: tr('telegram.open.placeholder'), 'aria-label': tr('telegram.open.placeholder'), dir: 'auto', spellcheck: 'false' });
  const list = el('div', { class: 'qo-list' });
  const total = el('span', {});
  const overlay = el('div', { class: 'overlay qo-overlay' }, el('div', { class: 'qo telegram-open', dir: langDir(), role: 'dialog', 'aria-label': tr('telegram.open.title') },
    el('label', { class: 'qo-head' }, el('span', { class: 'sq telegram-sq', html: PLANE_ICON }), input, kbd('Esc')),
    list,
    el('div', { class: 'qo-foot', hidden: !docs.length }, hint(['↑', '↓'], tr('qo.move')), hint(['Enter'], tr('common.open')), el('span', { class: 'grow' }), total)));

  function close(): void {
    overlay.remove();
    document.removeEventListener('keydown', onEscape, true);
  }
  function leave(): void {
    close();
    host.closed();
  }
  function onEscape(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    leave();
  }

  async function fetchDoc(doc: TelegramDoc): Promise<void> {
    if ([...states.values()].includes('busy')) return;
    unreachable = null;
    states.set(doc.id, 'busy');
    paint();
    const answer = await readFromTelegram(doc.id);
    if (!overlay.isConnected) return;
    states.delete(doc.id);
    if (!('error' in answer)) {
      close();
      host.openFetched(doc, answer);
      return;
    }
    if (UNREACHABLE.has(answer.error)) unreachable = doc; else states.set(doc.id, answer.error === 'big' ? 'big' : 'failed');
    paint();
  }
  function pick(doc: TelegramDoc | undefined): void {
    if (!doc) return;
    const tab = host.tabFor(doc);
    if (tab) { close(); host.show(tab); return; }
    if (doc.here) { close(); host.openFile(doc.path); return; }
    void fetchDoc(doc);
  }

  // ---------- drawing ----------
  function sideOf(doc: TelegramDoc): HTMLElement | null {
    if (host.tabFor(doc)) return el('span', { class: 'qo-kind' }, tr('qo.goToTab'));
    if (doc.here || doc.waiting) return null;
    switch (states.get(doc.id)) {
      case 'busy': return el('span', { class: 'qo-kind' }, el('span', { class: 'telegram-spin' }), tr('telegram.open.fetching'));
      case 'big': return el('button', { class: 'btn', onmousedown: (e: Event) => { e.stopPropagation(); }, onclick: () => { void api.tgOpenBot(); } }, tr('telegram.step2.open'));
      case 'failed': return el('button', { class: 'btn' }, tr('common.retry'));
      default: return telegramConnected() ? el('span', { class: 'qo-kind' }, icon(CLOUD_ICON), tr('telegram.open.onlyThere')) : null;
    }
  }
  function lineOf(doc: TelegramDoc): HTMLElement {
    const state = states.get(doc.id);
    if (state === 'big') return el('small', { class: 'bad' }, tr('telegram.open.big'));
    if (state === 'failed') return el('small', { class: 'bad' }, tr('telegram.open.failed'));
    if (doc.waiting) return el('small', {}, tr('telegram.open.waiting'));
    return el('small', {}, tr('telegram.open.savedAt', { time: `${faDayRel(doc.savedAt)}${tr('common.listSep')}${faClock(doc.savedAt)}` }));
  }
  function row(doc: TelegramDoc, i: number): HTMLElement {
    const node = el('div', { class: `qo-item${i === sel ? ' sel' : ''}`, role: 'option', 'aria-selected': String(i === sel), title: doc.here ? doc.path : doc.name },
      icon(ICON.file), el('span', { class: 'nm' }, el('span', { class: 'qn', dir: dirOfText(doc.name) ?? 'auto' }, markedName(doc.name)), lineOf(doc)), sideOf(doc));
    node.addEventListener('mousedown', (e) => { e.preventDefault(); sel = i; pick(doc); });
    return node;
  }
  function offlineNote(doc: TelegramDoc): HTMLElement {
    return notice({ kind: 'warn', title: tr('telegram.offline'), text: tr('telegram.open.offlineText'), icon: ICON.clock, className: 'telegram-off',
      actions: [{ label: tr('common.retry'), icon: ICON.refresh, run: () => { void fetchDoc(doc); } }] });
  }
  function nothing(): HTMLElement {
    if (docs.length) return el('div', { class: 'qo-empty' }, tr('telegram.open.notFound'));
    return el('div', { class: 'qo-empty telegram-none' }, el('span', { class: 'telegram-big', html: SEND_ICON }), el('b', {}, tr('telegram.open.emptyTitle')), el('span', {}, tr('telegram.open.emptyText')));
  }
  function paint(): void {
    const q = input.value.trim().toLowerCase();
    shown = docs.filter((doc) => fuzzyScore(q, doc.name) > 0);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    total.textContent = shown.length ? tr('telegram.open.count', { n: fa(shown.length) }) : '';
    list.replaceChildren(...(shown.length ? [el('div', { class: 'qo-hd' }, tr(telegramConnected() ? 'telegram.open.list' : 'telegram.open.listKept')), ...shown.map(row)] : [nothing()]), ...(unreachable ? [offlineNote(unreachable)] : []));
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }

  input.addEventListener('input', () => { sel = 0; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') sel = Math.min(shown.length - 1, sel + 1);
    else if (e.key === 'ArrowUp') sel = Math.max(0, sel - 1);
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[sel]); return; }
    else return;
    e.preventDefault();
    paint();
  });
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) leave(); });
  document.addEventListener('keydown', onEscape, true);
  document.body.append(overlay);
  whileShown(overlay, paint);
  paint();
  input.focus();
}

/** the line over a document that was opened from Telegram and has no file on this computer yet */
export const fetchedNote = (save: () => void, lightImages: boolean): HTMLElement =>
  notice({ kind: 'info', icon: CLOUD_ICON, className: 'doc-note', actions: [{ label: tr('telegram.open.saveHere'), icon: ICON.save, run: save }],
    title: tr(lightImages ? 'telegram.open.bannerLight' : 'telegram.open.banner'), text: lightImages ? tr('telegram.open.notHere') : undefined });
