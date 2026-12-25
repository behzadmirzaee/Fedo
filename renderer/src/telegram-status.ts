// Where the window shows Telegram: the mark on a tab, the status-bar button and the card it opens.
import { langLocale, t as tr } from './i18n.js';
import { ICON, el, fa, faClock } from './ui.js';
import { markedName } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import { failedFiles, fileOf, syncMarkOf, syncSummary } from './telegram-state.js';
import type { SyncMark, SyncSummary, SyncedFile } from './telegram-state.js';
import { ALERT_ICON, CLOUD_ICON, PLANE_ICON, SEND_ICON, markIcon, setTabSync, tabSynced, telegramConnected, telegramState } from './telegram.js';
import type { BadgeKind } from './telegram.js';
import type { Tab } from './types.js';

const api = window.api;

// ---------- the mark on a tab ----------
const MARK_TIPS: Record<BadgeKind, string> = {
  sent: 'telegram.mark.sent', sending: 'telegram.mark.sending', waiting: 'telegram.mark.waiting', failed: 'telegram.mark.failed', off: 'telegram.mark.off',
};
const FILE_ERRORS: Record<NonNullable<SyncedFile['error']>, string> = { big: 'telegram.error.big', missing: 'telegram.error.missing', bad: 'telegram.error.bad' };

/** the time alone for today, the day alone for anything older */
function shortTime(time: number): string {
  if (new Date(time).toDateString() === new Date().toDateString()) return faClock(time);
  return new Intl.DateTimeFormat(langLocale(), { month: 'short', day: 'numeric' }).format(time);
}

/**
 * Every synced document shows where it stands; one that is not synced shows an empty mark, on the tab in front only.
 * @param open opens the document's own card
 */
export function syncMark(tab: Tab, inFront: boolean, open: (mark: HTMLElement, tab: Tab) => void): HTMLElement | null {
  if (!telegramConnected()) return null;
  const mark: BadgeKind = syncMarkOf(telegramState(), tab) ?? 'off';
  if (mark === 'off' && !inFront) return null;
  const sentAt = mark === 'sent' ? fileOf(telegramState(), tab)?.sentAt : undefined;
  const tip = tr(MARK_TIPS[mark]) + (sentAt ? ` · ${shortTime(sentAt)}` : '');
  const node = el('button', { class: `t-tg ${mark}`, title: tip, 'aria-label': tip, html: markIcon(mark) });
  for (const type of ['pointerdown', 'dblclick']) node.addEventListener(type, (e) => { e.stopPropagation(); });
  node.addEventListener('click', (e) => { e.stopPropagation(); open(node, tab); });
  return node;
}

/** swaps the marks in place: rebuilding the tab bar would swallow a click or a drag in progress */
export function paintSyncMarks(markOf: (id: number) => HTMLElement | null): void {
  for (const node of document.querySelectorAll<HTMLElement>('.tab[data-id]:not(.renaming)')) {
    const next = markOf(Number(node.dataset.id));
    const now = node.querySelector<HTMLElement>('.t-tg');
    if (now?.className === next?.className && now?.title === next?.title) continue;
    now?.remove();
    if (next) node.insertBefore(next, node.querySelector('.t-close'));
  }
}

// ---------- the status-bar button ----------
const CHIP_ICONS: Record<SyncMark, string> = { sent: SEND_ICON, sending: SEND_ICON, waiting: ICON.clock, failed: ALERT_ICON };
const TONES: Record<SyncSummary, SyncMark> = { synced: 'sent', sending: 'sending', offline: 'waiting', token: 'failed', blocked: 'failed', failed: 'failed' };

function chipText(summary: SyncSummary, waiting: number): string {
  switch (summary) {
    case 'synced': return '';
    case 'sending': return waiting > 1 ? tr('telegram.chip.queue', { n: fa(waiting) }) : tr('telegram.chip.sending');
    case 'offline': return tr('telegram.chip.offline');
    case 'token': return tr('telegram.chip.token');
    default: return tr('telegram.chip.failed');
  }
}

export function paintSyncChip(chip: HTMLElement): void {
  chip.hidden = !telegramConnected();
  if (chip.hidden) return;
  const state = telegramState();
  const summary = syncSummary(state);
  const tone = TONES[summary];
  const text = chipText(summary, state.waiting);
  chip.className = `chip telegram-chip ${tone}`;
  chip.setAttribute('aria-label', `${tr('telegram.short')}: ${text || tr('telegram.card.allSynced')}`);
  chip.replaceChildren(el('span', { class: 'ic', html: CHIP_ICONS[tone] }), ...(text ? [el('span', {}, text)] : []));
}

// ---------- its card ----------
const queueRow = (file: SyncedFile, note: string, sending = false): HTMLElement =>
  el('div', { class: 'telegram-q' }, el('span', { class: sending ? 'telegram-spin' : 'telegram-dot' }), el('span', { class: 'nm', dir: dirOfText(file.name) ?? 'auto', title: file.draft ? file.name : file.path }, markedName(file.name)), el('small', {}, note));

const problem = (tone: SyncMark, title: string, text: string, action: HTMLElement): HTMLElement[] => [
  el('div', { class: `telegram-say ${tone}` }, el('b', {}, title), el('span', {}, text)), action];

function nextTry(retryAt: number): string {
  const minutes = Math.ceil((retryAt - Date.now()) / 60000);
  return minutes > 1 ? tr('telegram.card.nextTryMin', { n: fa(minutes) }) : tr('telegram.card.nextTrySoon');
}

function cardBody(openSettings: () => void): HTMLElement[] {
  const state = telegramState();
  const sendNow = (): HTMLElement => el('button', { class: 'btn telegram-act', onclick: () => void api.tgSendNow() }, tr('telegram.card.sendNow'));
  switch (syncSummary(state)) {
    case 'token':
      return problem('failed', tr('telegram.bad.tokenTitle'), tr('telegram.card.tokenText'), el('button', { class: 'btn primary telegram-act', onclick: openSettings }, tr('telegram.card.openSettings')));
    case 'blocked':
      return problem('failed', tr('telegram.bad.blockedTitle'), tr('telegram.bad.blockedText'), sendNow());
    case 'offline':
      return problem('waiting', tr('telegram.offline'), `${tr('telegram.card.offlineText', { n: fa(state.waiting) })} ${nextTry(state.retryAt)}`, sendNow());
    case 'sending': {
      const waiting = state.files.filter((file) => file.pending).sort((a, b) => Number(b.sending) - Number(a.sending));
      const shown = waiting.slice(0, 4).map((file) => queueRow(file, tr(file.sending ? 'telegram.card.nowSending' : 'telegram.card.inQueue'), file.sending));
      // nothing on its way yet: the saves are being gathered into one upload
      return waiting.some((file) => file.sending) ? shown : [...shown, sendNow()];
    }
    case 'failed':
      return failedFiles(state).slice(0, 4).map((file) => queueRow(file, tr(FILE_ERRORS[file.error ?? 'bad'])));
    case 'synced':
      return [el('div', { class: 'telegram-q ok' }, el('span', { class: 'ic', html: ICON.check }), el('b', { class: 'nm' }, tr('telegram.card.allSynced')),
        state.lastSentAt ? el('small', {}, tr('telegram.card.lastSent', { time: faClock(state.lastSentAt) })) : null)];
  }
}

/** pictures that could not go along, with the reason for each */
function skippedImages(file: SyncedFile | undefined): HTMLElement[] {
  const skipped = file?.skipped ?? [];
  if (!skipped.length) return [];
  const names = (why: SyncedFile['skipped'][number]['why'], text: string): HTMLElement | null => {
    const list = skipped.filter((image) => image.why === why).map((image) => image.name);
    return list.length ? el('span', {}, `${tr(text)} `, el('bdi', { dir: 'ltr' }, list.join(', '))) : null;
  };
  return [el('div', { class: 'telegram-say waiting' }, el('b', {}, tr('telegram.card.skipped', { n: fa(skipped.length) })),
    names('missing', 'telegram.card.skippedMissing'), names('unreadable', 'telegram.card.skippedUnreadable'), names('space', 'telegram.card.skippedSpace'))];
}

/** the card of one document, opened from its tab: where that document stands, not the whole queue */
function documentBody(tab: Tab, openSettings: () => void): HTMLElement[] {
  const state = telegramState();
  const file = fileOf(state, tab);
  const mark = syncMarkOf(state, tab);
  const time = file?.sentAt ? shortTime(file.sentAt) : '';
  const quiet = (text: string): HTMLElement[] => [el('div', { class: 'telegram-q off' }, el('span', {}, text))];
  if (mark === 'sent') {
    const images = file?.images ?? 0;
    const said = images ? tr('telegram.card.docSentImages', { n: fa(images) }) : tr('telegram.card.docSent');
    return [el('div', { class: 'telegram-q ok tall' }, el('span', { class: 'ic', html: ICON.check }), el('b', { class: 'nm' }, said), el('small', {}, time)), ...skippedImages(file)];
  }
  if (mark !== null) return file?.error ? [queueRow(file, tr(FILE_ERRORS[file.error]))] : cardBody(openSettings);
  if (tabSynced(tab)) return quiet(tr(tab.syncOnSave ? 'telegram.toast.whenWritten' : 'telegram.card.docNextSave'));
  return quiet(file?.sent ? tr('telegram.card.docStopped', { time }) : tr('telegram.card.docNot'));
}

/**
 * Fills the card opened from the status bar or from a tab's mark, and keeps it current while it is open.
 * @param tab the document the card's switch acts on
 * @param actions `openList` is given to the status bar's card only: without it the card is about `tab` alone
 */
export function buildSyncCard(node: HTMLElement, tab: Tab | undefined, { openSettings, openList }: { openSettings: () => void; openList?: () => void }): () => void {
  node.classList.add('telegram-card');
  const body = el('div', { class: 'telegram-body' });
  const label = tr('telegram.card.thisDoc');
  const sw = el('button', { class: 'tg', role: 'switch', 'aria-label': label });
  sw.addEventListener('click', () => { if (tab) void setTabSync(tab, !tabSynced(tab), !openList).then(paint); });
  function paint(): void {
    const on = !!tab && tabSynced(tab);
    sw.classList.toggle('on', on);
    sw.setAttribute('aria-checked', String(on));
    body.replaceChildren(...(tab && !openList ? documentBody(tab, openSettings) : cardBody(openSettings)));
  }
  node.append(
    el('div', { class: 'telegram-hd' }, el('span', { class: 'sq telegram-sq', html: PLANE_ICON }),
      el('span', { class: 'who' }, el('b', {}, tr('telegram.short')), el('bdi', {}, `@${telegramState().bot ?? ''}`)),
      el('button', { class: 'icon-btn', title: tr('settings.title'), 'aria-label': tr('settings.title'), html: ICON.settings, onclick: openSettings })),
    ...(tab ? [el('label', { class: 'telegram-this' }, el('span', {}, label), sw)] : []),
    el('div', { class: 'telegram-line' }), body,
    ...(openList ? [el('div', { class: 'telegram-line' }), el('button', { class: 'telegram-more', onclick: openList }, el('span', { class: 'ic', html: CLOUD_ICON }), tr('telegram.open.menu'))] : []));
  paint();
  return paint;
}
