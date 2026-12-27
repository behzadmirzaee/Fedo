// Which documents still have to reach Telegram, and when. One request at a time; the local save never waits for it.
// A document's `pending` mark lives in the saved state, so closing Fedo loses nothing.

const crypto = require('crypto');
const { TelegramError } = require('./client');
const { buildCaption } = require('./caption');

/** several saves in a row become one upload */
const DEBOUNCE = 6000;
/** Telegram takes about one message a second in a chat */
const GAP = 1100;
const BACKOFF = [5, 15, 30, 60, 120, 300, 900].map((seconds) => seconds * 1000);
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * @typedef {{
 *   path: string,
 *   name?: string,
 *   version?: string,
 *   on?: boolean,
 *   pending?: number,
 *   to?: string,
 *   messageId?: number,
 *   fileId?: string,
 *   size?: number,
 *   hash?: string,
 *   contentHash?: string,
 *   sentAt?: number,
 *   images?: import('./bundle').PackedImage[],
 *   skipped?: import('./bundle').SkippedImage[],
 *   error?: 'big' | 'missing' | 'bad' | null,
 * }} SyncedFile  `to` is the bot and chat the message was sent to; `pending` counts the saves not sent yet;
 *   `name` is there only while the document has no file of its own: `path` is then its draft, or Fedo's copy of it;
 *   `version` stands for the text of that copy
 *
 * @typedef {{
 *   files: Record<string, SyncedFile>,
 *   lastSentAt?: number,
 * }} QueueState
 *
 * @typedef {{ api: ReturnType<typeof import('./client').createClient>, chatId: number, to: string }} Target
 *
 * @typedef {{
 *   state: QueueState,
 *   target: () => Target | null,
 *   readFile: (path: string) => Promise<Buffer>,
 *   bundle?: (file: SyncedFile, md: string) => Promise<import('./bundle').Bundle | null>,
 *   changed: () => void,
 *   failed: (reason: 'token' | 'blocked' | 'big', name: string) => void,
 * }} QueueOptions
 */

/** a document whose bundle cannot be made waits by itself this many times; then it is marked, until it is saved again */
const BUNDLE_TRIES = 5;
/** the pictures could not be put together: nothing to do with the connection */
class BundleError extends Error {}

/** @param {string | Buffer} data */
const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');
/** @param {string} path */
const baseName = (path) => path.split(/[\\/]/).pop() || path;
/** @param {SyncedFile} file */
const nameOf = (file) => file.name ?? baseName(file.path);

/** @param {QueueOptions} options */
function createQueue({ state, target, readFile, bundle = () => Promise.resolve(null), changed, failed }) {
  /** @type {Map<string, number>} the earliest moment each waiting document may go */
  const due = new Map();
  /** @type {Map<string, number>} how often a document's bundle could not be made */
  const tries = new Map();
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  /** @type {string | null} */
  let sending = null;
  let fails = 0;
  let waitUntil = 0;
  let lastCall = 0;
  let offline = false;
  /** @type {'token' | 'blocked' | null} */
  let halted = null;
  /** @type {(() => void)[]} */
  const idleWaiters = [];

  const waiting = () => Object.keys(state.files).filter((id) => state.files[id].pending);
  const canSend = () => !halted && !!target();
  /** @param {string} id */
  const dueAt = (id) => Math.max(due.get(id) || 0, waitUntil, lastCall + GAP);

  function settleIdle() {
    if (sending || (waiting().length && canSend() && !offline)) return;
    for (const done of idleWaiters.splice(0)) done();
  }

  function schedule() {
    clearTimeout(timer);
    if (sending) return;
    settleIdle();
    const list = canSend() ? waiting() : [];
    if (!list.length) return;
    const next = list.reduce((a, b) => (dueAt(b) < dueAt(a) ? b : a));
    timer = setTimeout(() => { void send(next); }, Math.max(0, dueAt(next) - Date.now()));
  }

  /**
   * Uploads one document into its message, or into a new one.
   * @param {SyncedFile} file
   * @param {Target} to
   */
  async function upload(file, to) {
    /** @type {Buffer} */
    let bytes;
    try { bytes = await readFile(file.path); } catch { return { error: /** @type {const} */ ('missing') }; }
    if (bytes.length > MAX_BYTES) return { error: /** @type {const} */ ('big') };
    const fileName = nameOf(file);
    const contentHash = sha1(bytes);
    const md = bytes.toString('utf8');
    /** @type {import('./bundle').Bundle | null} */
    let pack;
    try { pack = await bundle(file, md); } catch (e) {
      if (e instanceof Error && e.message === 'closed') throw new TelegramError('stopped'); // Fedo is closing
      throw new BundleError();
    }
    const zip = pack?.zip;
    const name = zip ? fileName.replace(/\.[^.]+$/, '') + '.zip' : fileName;
    const hash = sha1(name + '\0' + (pack && zip ? pack.print : contentHash));
    const pictures = { images: pack?.images ?? [], skipped: pack?.skipped ?? [] };
    const known = file.to === to.to ? file.messageId : undefined;
    if (known && file.hash === hash) return { messageId: known, hash, contentHash, pictures };
    const caption = buildCaption({ md, fileName, savedAt: new Date(), images: zip ? pictures.images.length : 0 });
    const doc = zip ? { name, bytes: zip, type: 'application/zip' } : { name, bytes: new Uint8Array(bytes), type: 'text/markdown' };
    const size = doc.bytes.length;
    if (known) {
      try {
        const edited = await to.api.editDocument(to.chatId, known, doc, caption);
        return { messageId: known, fileId: edited.document?.file_id, size, hash, contentHash, pictures, sent: true };
      } catch (e) {
        const kind = e instanceof TelegramError ? e.kind : 'bad';
        if (kind === 'same') return { messageId: known, hash, contentHash, pictures, sent: true };
        if (kind !== 'gone') throw e;
        // the message was deleted in Telegram: start a new one
      }
    }
    const message = await to.api.sendDocument(to.chatId, doc, caption);
    return { messageId: message.message_id, fileId: message.document?.file_id, size, hash, contentHash, pictures, sent: true };
  }

  /**
   * @param {SyncedFile} file
   * @param {Target} to
   * @param {Awaited<ReturnType<typeof upload>>} done
   */
  function remember(file, to, done) {
    if (done.error) return;
    Object.assign(file, { to: to.to, messageId: done.messageId, hash: done.hash, contentHash: done.contentHash, ...done.pictures, error: null });
    if (done.size !== undefined) Object.assign(file, { fileId: done.fileId, size: done.size });
    if (done.sent) { file.sentAt = Date.now(); state.lastSentAt = file.sentAt; }
  }

  /** @param {string} id */
  async function send(id) {
    const file = state.files[id];
    const to = target();
    if (sending || !file?.pending || !to || halted) { schedule(); return; }
    sending = id;
    const saves = file.pending;
    changed();
    try {
      const done = await upload(file, to);
      lastCall = Date.now();
      // kept also when the bot was disconnected meanwhile: connected again, the document goes on in this message
      remember(file, to, done);
      // disconnected, or connected to another bot, while the file was on its way
      if (target()?.to === to.to) {
        // an untitled document closed without saving: nothing went wrong, it is just gone
        if (done.error && (done.error !== 'missing' || !file.name)) file.error = done.error;
        if (done.error === 'big') failed('big', nameOf(file));
        // saved again meanwhile: that save still has to go
        if (file.pending === saves) { file.pending = 0; due.delete(id); }
        tries.delete(id);
        fails = 0;
        offline = false;
      }
    } catch (e) {
      if (e instanceof BundleError) { holdBack(id, file); return; }
      lastCall = Date.now();
      onError(e instanceof TelegramError ? e : new TelegramError('bad'), file);
    } finally {
      sending = null;
      changed();
      schedule();
    }
  }

  /** only this document waits; the others go on @param {string} id @param {SyncedFile} file */
  function holdBack(id, file) {
    const times = (tries.get(id) || 0) + 1;
    if (times < BUNDLE_TRIES) {
      tries.set(id, times);
      due.set(id, Date.now() + BACKOFF[times - 1]);
      return;
    }
    tries.delete(id);
    file.error = 'bad';
    file.pending = 0;
  }

  /**
   * @param {TelegramError} error
   * @param {SyncedFile} file
   */
  function onError(error, file) {
    switch (error.kind) {
      case 'flood':
        waitUntil = Date.now() + (error.retryAfter + 1) * 1000;
        break;
      case 'token':
      case 'blocked':
        halted = error.kind;
        failed(error.kind, nameOf(file));
        break;
      case 'big':
      case 'bad':
        file.error = error.kind;
        file.pending = 0;
        if (error.kind === 'big') failed('big', nameOf(file));
        break;
      default:
        offline = true;
        waitUntil = Date.now() + BACKOFF[Math.min(fails, BACKOFF.length - 1)];
        fails++;
    }
  }

  function retryNow() {
    waitUntil = 0;
    fails = 0;
    due.clear();
    if (halted === 'blocked') halted = null;
    schedule();
  }

  return {
    /**
     * @param {string} id
     * @param {number} [delay]
     */
    add(id, delay = DEBOUNCE) {
      const file = state.files[id];
      file.pending = (file.pending || 0) + 1;
      file.error = null;
      due.set(id, Date.now() + delay);
      changed();
      schedule();
    },
    /** @param {string} id */
    drop(id) {
      state.files[id].pending = 0;
      state.files[id].error = null;
      due.delete(id);
      changed();
      schedule();
    },
    /** the connection changed: a new token, a new chat, switched on or off */
    restart() {
      halted = null;
      offline = false;
      retryNow();
    },
    retryNow,
    status: () => ({ sending, halted, offline, retryAt: offline ? waitUntil : 0, waiting: waiting().length }),
    /** true when waiting documents could go right now */
    hasWork: () => canSend() && !offline && (!!sending || waiting().length > 0),
    /**
     * Sends what is waiting without the usual delay; ends when all of it went, sending failed, or time is up.
     * @param {number} limit
     * @returns {Promise<void>}
     */
    flush(limit) {
      return new Promise((resolve) => {
        idleWaiters.push(resolve);
        setTimeout(resolve, limit);
        retryNow();
      });
    },
  };
}

module.exports = { createQueue, nameOf };
