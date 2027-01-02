// A click on the Telegram mark of a tab: the document goes at once, as it is on the page.
import type { DocumentHost } from './document-host.js';
import { textOf } from './document-text.js';
import { t as tr } from './i18n.js';
import type { Saving } from './save-document.js';
import { retryAction, toast } from './toast.js';
import { fileOf } from './telegram-state.js';
import type { SyncMark, SyncedFile } from './telegram-state.js';
import { FILE_ERRORS } from './telegram-status.js';
import { SEND_ICON, keptInTelegram, livesInTelegram, resend, setTabSync, tabSynced, telegramConnected, telegramState, whenSettled } from './telegram.js';
import type { Tab } from './types.js';
import { fa } from './ui.js';

type Skipped = SyncedFile['skipped'];
const SKIPPED: readonly (readonly [Skipped[number]['why'], string])[] = [
  ['missing', 'telegram.card.skippedMissing'], ['unreadable', 'telegram.card.skippedUnreadable'], ['space', 'telegram.card.skippedSpace'],
];
/** long enough to read the names of the pictures */
const SKIPPED_MS = 9000;

/** pictures that could not go along, with the reason for each */
function skippedText(skipped: Skipped): string {
  return SKIPPED.flatMap(([why, text]) => {
    const names = skipped.filter((image) => image.why === why).map((image) => image.name);
    return names.length ? [`${tr(text)} \u2066${names.join(', ')}\u2069`] : [];
  }).join(' ');
}

export function createTelegramSend(host: DocumentHost, save: Saving['save']): (t: Tab) => void {
  const busy = new WeakSet<Tab>();

  function report(t: Tab, mark: SyncMark | null): void {
    const file = fileOf(telegramState(), t);
    if (mark === 'sent') {
      if (file?.skipped.length) toast(tr('telegram.card.skipped', { n: fa(file.skipped.length) }), 'warn', { sub: skippedText(file.skipped), ms: SKIPPED_MS });
      else if (t === host.active()) host.updateStatus(tr('telegram.status.updated'));
      return;
    }
    if (mark === 'waiting') toast(tr('telegram.offline'), 'info', { sub: tr('telegram.toast.later'), icon: SEND_ICON });
    // a stopped bot and a file that is too big have a message of their own
    if (mark !== 'failed' || telegramState().halted || file?.error === 'big') return;
    toast(tr('telegram.toast.notSent'), 'err', { sub: tr(file?.error ? FILE_ERRORS[file.error] : 'telegram.toast.notSentHint'), actions: [retryAction(() => { press(t); })] });
  }

  /** writes what Telegram is about to get: the file, Fedo's copy or the draft. False when that failed */
  async function writeText(t: Tab): Promise<boolean> {
    if (!t.path && !livesInTelegram(t)) { await host.writeDraft(t); return true; }
    return !t.dirty || save(t, false, !t.path);
  }

  async function send(t: Tab): Promise<void> {
    host.catchUp(t);
    if (!textOf(t).trim()) { toast(tr('telegram.toast.whenWritten'), 'info', { icon: SEND_ICON }); return; }
    if (!t.path && t.fromTelegram) {
      if (!tabSynced(t)) await setTabSync(t, true);
      // opened from Telegram and not saved yet: saving makes the copy that can be sent, and says how it went
      if (!keptInTelegram(t)) { await save(t); return; }
    }
    if (!await writeText(t)) return;
    const id = tabSynced(t) ? fileOf(telegramState(), t)?.id : undefined;
    if (id === undefined) await setTabSync(t, true); else await resend(id);
    report(t, await whenSettled(t));
  }

  function press(t: Tab): void {
    if (!telegramConnected() || telegramState().halted === 'token') { host.openTelegramSettings(); return; }
    if (busy.has(t)) return;
    busy.add(t);
    void send(t).finally(() => { busy.delete(t); });
  }
  return press;
}
