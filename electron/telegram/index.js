// «Save to Telegram»: every save of a synced document also updates one message in the person's private chat
// with their own bot. The token stays in this process; the page only gets the state it has to draw.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createSecrets } = require('../secrets');
const { createClient, TelegramError, MAX_DOWNLOAD } = require('./client');
const { createQueue, nameOf } = require('./queue');
const { startPairing } = require('./pairing');
const { createShrinker } = require('./shrink');
const { pack, unpack, settle, picturesOf, isZip } = require('./bundle');

const fsp = fs.promises;
/** BotFather's token, also when his whole message was copied */
const TOKEN = /\d{6,}:[\w-]{30,}/;
/** how long closing Fedo waits for a save that has not reached Telegram yet */
const LAST_CALL = 4000;
/** an unsaved document with pictures is a whole ZIP each time: it follows the writing at a calmer pace */
const DRAFT_ZIP_DELAY = 30000;

/**
 * @typedef {import('./queue').SyncedFile} SyncedFile
 * @typedef {{
 *   enabled: boolean,
 *   scope: 'mine' | 'all',
 *   token?: import('../secrets').Locked | null,
 *   bot?: { id: number, username: string } | null,
 *   owner?: import('./pairing').Owner | null,
 *   files: Record<string, SyncedFile>,
 *   lastSentAt?: number,
 * }} Saved
 */

/** @returns {Saved} */
const emptyState = () => ({ enabled: false, scope: 'mine', token: null, bot: null, owner: null, files: {} });

/**
 * @param {{
 *   ipcMain: Electron.IpcMain, BrowserWindow: typeof Electron.BrowserWindow, net: Electron.Net, safeStorage: Electron.SafeStorage, app: Electron.App,
 *   shell: Electron.Shell, clipboard: Electron.Clipboard, autoUpdater: Electron.AutoUpdater,
 *   broadcast: (channel: string, payload: unknown) => void,
 *   notify: (payload: { kind: string, name?: string }) => void,
 *   draftPath: (draftId: string) => string,
 *   apiBase?: string,
 * }} deps `broadcast` reaches every window, `notify` only the one in use
 */
function setup({ ipcMain, BrowserWindow, net, safeStorage, app, shell, clipboard, autoUpdater, broadcast, notify, draftPath, apiBase }) {
  const stateFile = () => path.join(app.getPath('userData'), 'telegram.json');
  const state = load();
  const secrets = createSecrets(safeStorage);
  /** @type {ReturnType<typeof createClient> | null} */
  let client = null;
  /** @type {ReturnType<typeof startPairing> | null} */
  let pairing = null;
  let leaving = false;

  // ---------- what is kept on disk ----------
  function load() {
    try {
      const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
      return /** @type {Saved} */ ({ ...emptyState(), ...saved, files: saved.files && typeof saved.files === 'object' ? saved.files : {} });
    } catch { return emptyState(); }
  }
  /** @type {Promise<unknown>} */
  let writing = Promise.resolve();
  function persist() {
    const text = JSON.stringify(state);
    writing = writing.then(async () => {
      const temp = stateFile() + '.tmp';
      await fsp.writeFile(temp, text, 'utf8');
      await fsp.rename(temp, stateFile());
    }).catch(() => {});
  }

  // ---------- talking to Telegram ----------
  /** @param {string} token */
  const clientFor = (token) => createClient({ fetchImpl: /** @type {typeof fetch} */ (/** @type {unknown} */ (net.fetch.bind(net))), token, base: apiBase });
  /** @type {Promise<void> | null} */
  let opening = null;
  /** Opens the kept token once; one that did not open is tried again with the next call. */
  function ready() {
    if (client || !state.token) return Promise.resolve();
    opening ??= openToken(state.token).finally(() => { opening = null; });
    return opening;
  }
  /** @param {import('../secrets').Locked} saved */
  async function openToken(saved) {
    const opened = await secrets.open(saved);
    // disconnected, or connected with another token, meanwhile
    if (!opened?.text || client || state.token !== saved) return;
    client = clientFor(opened.text);
    if (opened.renewed) { state.token = opened.renewed; persist(); }
    queue.retryNow();
  }
  function target() {
    const api = state.enabled ? client : null;
    if (!api || !state.bot || !state.owner) return null;
    return { api, chatId: state.owner.chatId, to: `${state.bot.id}:${state.owner.chatId}` };
  }
  const shrinker = createShrinker({ BrowserWindow, folder: () => path.join(app.getPath('userData'), 'telegram-images') });
  /** @param {SyncedFile} file the folder its relative addresses start from; a draft has none */
  const folderOf = (file) => (file.name ? null : path.dirname(file.path));
  /** @param {string} id where the pictures of a document opened from Telegram are kept until it is saved */
  const storeOf = (id) => path.join(app.getPath('userData'), 'images', `telegram-${id}`);
  /** @param {string} id Fedo's own copy of a document saved in Telegram alone: it is sent from here, and never waits for the internet */
  const copyOf = (id) => path.join(app.getPath('userData'), 'telegram-docs', `${id}.md`);
  /** @param {string} id */
  const hasCopy = (id) => state.files[id]?.path === copyOf(id);
  /** @param {string} text */
  const versionOf = (text) => crypto.createHash('sha1').update(text).digest('hex');
  /** @param {string} id Fedo's copy as it is on the disk now; null when there is none */
  async function readCopy(id) {
    if (!hasCopy(id)) return null;
    return fsp.readFile(copyOf(id), 'utf8').catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
  }
  const queue = createQueue({
    state,
    target,
    readFile: (file) => fsp.readFile(file),
    bundle: (file, md) => pack({ md, name: nameOf(file), folder: folderOf(file), shrink: shrinker.shrink }),
    changed,
    failed: (reason, name) => notify({ kind: reason, name }),
  });

  /**
   * Its pictures are made ready while the save waits its turn, so closing Fedo then has little left to do.
   * @param {string} id
   * @param {number} [delay]
   */
  function enqueue(id, delay) {
    queue.add(id, delay);
    const file = state.files[id];
    if (!target()) return;
    fsp.readFile(file.path, 'utf8')
      .then((md) => Promise.allSettled([...picturesOf(md, folderOf(file)).keys()].map((picture) => shrinker.shrink(picture))))
      .catch(() => {});
  }

  // ---------- documents ----------
  /** @param {string} file */
  const keyOf = (file) => path.resolve(file).toLowerCase();
  /** @param {string} file */
  const idOf = (file) => Object.keys(state.files).find((id) => keyOf(state.files[id].path) === keyOf(file));
  /** @param {string} file */
  function ensure(file) {
    const known = idOf(file);
    if (known) return known;
    const id = crypto.randomUUID();
    state.files[id] = { path: file };
    return id;
  }
  /** @param {SyncedFile | undefined} file */
  const isOn = (file) => (state.scope === 'all' ? file?.on !== false : file?.on === true);

  /**
   * A document moved outside Fedo is recognised by the content that was last sent.
   * @param {string} file
   */
  async function adoptMoved(file) {
    if (idOf(file)) return;
    const orphans = Object.values(state.files).filter((x) => x.contentHash && !fs.existsSync(x.path));
    if (!orphans.length) return;
    const bytes = await fsp.readFile(file).catch(() => null);
    const hash = bytes && crypto.createHash('sha1').update(bytes).digest('hex');
    const match = orphans.find((x) => x.contentHash === hash);
    if (!match || idOf(file)) return;
    match.path = file;
    delete match.name;
    changed();
  }

  /**
   * The document now lives at `to`: the same document, so the same message.
   * @param {string} id
   * @param {string} to
   */
  function relink(id, to) {
    const taken = idOf(to);
    if (taken && taken !== id) delete state.files[taken];
    const wasDraft = !!state.files[id].name;
    if (hasCopy(id)) void fsp.rm(copyOf(id), { force: true });
    state.files[id].path = to;
    delete state.files[id].name;
    delete state.files[id].version;
    if ((state.files[id].messageId || wasDraft) && isOn(state.files[id])) enqueue(id); else changed();
  }

  // ---------- opening documents from Telegram ----------
  /** @param {string} file */
  const onDisk = (file) => fsp.access(file).then(() => true, () => false);
  /** @param {string} file */
  const savedAt = (file) => fsp.stat(file).then(({ mtimeMs }) => mtimeMs, () => 0);
  /** documents with a message in the connected chat, the latest first; without a connection, those Fedo has a copy of */
  async function listDocuments() {
    const chat = target()?.to;
    if (!chat) return listCopies();
    const list = await Promise.all(Object.entries(state.files).map(async ([id, x]) => {
      const sent = !!x.messageId && x.to === chat;
      if (!sent && !hasCopy(id)) return [];
      return [{ id, path: x.path, name: nameOf(x), savedAt: x.sentAt || 0, here: !x.name && await onDisk(x.path), waiting: hasCopy(id) && (!sent || !!x.pending) }];
    }));
    return list.flat().sort((a, b) => Number(b.waiting) - Number(a.waiting) || b.savedAt - a.savedAt);
  }
  async function listCopies() {
    const kept = Object.entries(state.files).filter(([id]) => hasCopy(id));
    const list = await Promise.all(kept.map(async ([id, x]) => ({ id, path: x.path, name: nameOf(x), savedAt: await savedAt(x.path), here: false, waiting: false })));
    return list.filter((doc) => doc.savedAt > 0).sort((a, b) => b.savedAt - a.savedAt);
  }
  /**
   * Fedo's own copy is the latest; Telegram is asked only for one without a copy, or when its pictures are gone from here.
   * @param {string} id
   */
  async function readDocument(id) {
    const copy = await readCopy(id).catch(() => null);
    if (copy === null) return fetchDocument(id);
    const version = versionOf(copy);
    const own = { ok: true, content: copy, light: false, version };
    const pictures = await Promise.all([...picturesOf(copy, null).keys()].map(onDisk));
    if (state.files[id].pending || pictures.every(Boolean)) return own;
    const fetched = await fetchDocument(id);
    return fetched.ok ? { ...fetched, version } : own;
  }
  /** @param {string} id */
  async function fetchDocument(id) {
    const file = state.files[id];
    const to = target();
    if (!to) return { ok: false, error: 'token' };
    if (!file?.messageId || file.to !== to.to) return { ok: false, error: 'gone' };
    if ((file.size || 0) > MAX_DOWNLOAD) return { ok: false, error: 'big' };
    try {
      const fileId = file.fileId || await to.api.fileIdOf(to.chatId, file.messageId);
      if (!fileId) return { ok: false, error: 'gone' };
      const bytes = await to.api.download(fileId);
      if (file.fileId !== fileId) { file.fileId = fileId; persist(); }
      if (!isZip(bytes)) return { ok: true, content: bytes.toString('utf8'), light: false };
      const doc = await unpack(bytes, { images: file.images || [], folder: folderOf(file), store: storeOf(id) });
      return doc ? { ok: true, ...doc } : { ok: false, error: 'bad' };
    } catch (e) { return { ok: false, error: kindOf(e) }; }
  }

  // ---------- saving documents in Telegram alone ----------
  // one at a time: comparing with Fedo's copy and replacing it must be one step, whichever window asks
  /** @type {Promise<unknown>} */
  let saving = Promise.resolve();
  /**
   * @template T
   * @param {() => T | Promise<T>} run
   * @returns {Promise<T>}
   */
  function inTurn(run) {
    const done = saving.then(run);
    saving = done.catch(() => {});
    return done;
  }
  /** @param {string} id */
  const gotFile = async (id) => !state.files[id].name && await onDisk(state.files[id].path);
  /**
   * An explicit save goes at once, automatic ones are gathered.
   * @param {{ name: string, md: string, known?: string, soon?: boolean, seen?: string }} doc `seen` is the version its tab last read or wrote
   */
  async function keep({ name, md, known, soon, seen }) {
    // saved as a file from another window meanwhile: that one has the message now, and this text becomes a document beside it
    const id = known && state.files[known] && !await gotFile(known) ? known : crypto.randomUUID();
    const there = await readCopy(id);
    if (there !== null && there !== md && versionOf(there) !== seen) return { changed: true };
    const file = copyOf(id);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file + '.tmp', md, 'utf8');
    await fsp.rename(file + '.tmp', file);
    const version = versionOf(md);
    // the same object: an upload on its way writes its message into it
    state.files[id] = Object.assign(state.files[id] ?? {}, { path: file, name, version, on: true });
    const calm = state.files[id].images?.length ? DRAFT_ZIP_DELAY : undefined;
    enqueue(id, soon ? calm : 0);
    return { id, version, state: publicState() };
  }

  // ---------- what the page sees: never the token ----------
  function publicState() {
    const { sending, ...status } = queue.status();
    const link = pairing && state.bot ? `https://t.me/${state.bot.username}?start=${pairing.info.code}` : null;
    return {
      enabled: state.enabled,
      scope: state.scope,
      bot: state.bot?.username || null,
      owner: state.owner ? state.owner.name : null,
      pairing: pairing && link ? { link, expiresAt: pairing.info.expiresAt, status: pairing.info.status } : null,
      ...status,
      lastSentAt: state.lastSentAt || 0,
      files: Object.entries(state.files).map(([id, x]) => ({
        id, path: x.path, name: nameOf(x), draft: !!x.name, kept: hasCopy(id), version: x.version ?? null, images: x.images?.length || 0, skipped: x.skipped || [], sentAt: x.sentAt || 0, on: x.on ?? null, pending: !!x.pending, sending: id === sending, sent: !!x.messageId && x.to === target()?.to, error: x.error || null,
      })),
    };
  }
  function changed() {
    persist();
    broadcast('tg-state', publicState());
  }

  /** @param {unknown} e */
  const kindOf = (e) => (e instanceof TelegramError ? e.kind : 'bad');

  // ---------- connecting ----------
  /** @param {string} text */
  async function useToken(text) {
    const token = TOKEN.exec(text)?.[0];
    if (!token) return { ok: false, error: 'token' };
    const next = clientFor(token);
    let me;
    let locked;
    try {
      me = await next.getMe();
      locked = await secrets.lock(token);
    } catch (e) { return { ok: false, error: kindOf(e) }; }
    // a fresh token for the same bot keeps the chat and everything waiting; another bot starts over
    if (state.bot?.id !== me.id) state.owner = null;
    pairing?.stop();
    pairing = null;
    client = next;
    state.token = locked;
    state.bot = { id: me.id, username: me.username };
    queue.restart();
    changed();
    return { ok: true };
  }

  /** @param {string} greeting what the bot answers once connected */
  async function pair(greeting) {
    await ready();
    const api = client;
    if (!api || !state.bot || state.owner) return;
    if (pairing && (pairing.info.status === 'wait' || pairing.info.status === 'offline')) return;
    pairing = startPairing({
      client: api,
      changed,
      paired: (owner) => {
        pairing = null;
        state.owner = owner;
        api.sendMessage(owner.chatId, greeting).catch(() => {});
        // documents switched on before (an earlier connection) come along
        for (const [id, file] of Object.entries(state.files)) if (file.on && file.to !== target()?.to) queue.add(id, 0);
        queue.restart();
        changed();
        notify({ kind: 'paired' });
      },
      refused: () => { pairing = null; forget(); notify({ kind: 'token' }); },
    });
    changed();
  }

  function forget() {
    pairing?.stop();
    pairing = null;
    client = null;
    Object.assign(state, { token: null, bot: null, owner: null });
    void shrinker.tidy(true);
    queue.restart();
    changed();
  }

  /**
   * Opens the Telegram app when there is one, else the web page.
   * @param {string} domain
   * @param {string} [start]
   */
  function openChat(domain, start) {
    const tail = start ? `&start=${start}` : '';
    const url = `tg://resolve?domain=${domain}${tail}`;
    return shell.openExternal(app.getApplicationNameForProtocol(url) ? url : `https://t.me/${domain}${start ? `?start=${start}` : ''}`);
  }

  // ---------- IPC ----------
  // a choice answers with the state it led to: the answer can overtake the broadcast
  ipcMain.handle('tg:state', async () => { await ready(); return publicState(); });
  ipcMain.handle('tg:enable', async (_e, on) => {
    await ready();
    state.enabled = !!on;
    if (!on) { pairing?.stop(); pairing = null; }
    queue.restart();
    changed();
    return publicState();
  });
  ipcMain.handle('tg:token', (_e, text) => useToken(String(text || '')));
  ipcMain.handle('tg:token-paste', async () => useToken(await clipboard.readText()));
  ipcMain.handle('tg:pair', (_e, greeting) => pair(String(greeting || 'OK')));
  ipcMain.handle('tg:open-bot', () => { if (state.bot) return openChat(state.bot.username, pairing?.info.code); });
  ipcMain.handle('tg:open-botfather', () => openChat('BotFather'));
  ipcMain.handle('tg:disconnect', () => forget());
  ipcMain.handle('tg:test', async (_e, text) => {
    await ready();
    const to = target();
    if (!to) return { ok: false, error: 'token' };
    try { await to.api.sendMessage(to.chatId, String(text)); return { ok: true }; } catch (e) { return { ok: false, error: kindOf(e) }; }
  });
  ipcMain.handle('tg:scope', (_e, scope) => {
    state.scope = scope === 'all' ? 'all' : 'mine';
    for (const [id, file] of Object.entries(state.files)) if (file.pending && !isOn(file)) queue.drop(id);
    changed();
    return publicState();
  });
  // switched on: a document already on disk goes at once; switched off: its message stays in Telegram
  ipcMain.handle('tg:file', (_e, file, on) => {
    const id = ensure(file);
    state.files[id].on = !!on;
    // opened from Telegram and not saved here yet: there is no file to send, only the choice to keep
    const onlyThere = !!state.files[id].messageId && !fs.existsSync(file);
    if (!on) queue.drop(id); else if (onlyThere) changed(); else enqueue(id, 0);
    return publicState();
  });
  // a document without a file yet: its draft is what goes to Telegram, until the first save (tg:adopt) gives it a file
  ipcMain.handle('tg:draft', (_e, draftId, name, known) => {
    const file = draftPath(String(draftId));
    const id = state.files[known] ? known : ensure(file);
    const first = !state.files[id].name;
    Object.assign(state.files[id], { path: file, name: String(name) });
    if (first) state.files[id].on = true;
    if (isOn(state.files[id])) enqueue(id, first ? 0 : state.files[id].images?.length ? DRAFT_ZIP_DELAY : undefined); else changed();
    return { id, state: publicState() };
  });
  ipcMain.handle('tg:keep', (_e, name, md, known, soon, seen) => inTurn(() => keep({ name: String(name), md: String(md), known, soon, seen })));
  ipcMain.handle('tg:copy', async (_e, id) => {
    const content = await readCopy(String(id));
    if (content === null) return null;
    const { mtimeMs } = await fsp.stat(copyOf(String(id)));
    return { content, version: versionOf(content), savedAt: mtimeMs };
  });
  ipcMain.handle('tg:saved', (_e, file) => {
    if (!state.enabled || !isOn(state.files[idOf(file) || ''])) return;
    enqueue(ensure(file));
  });
  // renamed in Fedo: the same document, so the same message, under its new name
  ipcMain.handle('tg:moved', (_e, from, to) => {
    const id = idOf(from);
    if (id) relink(id, to);
  });
  ipcMain.handle('tg:docs', async () => { await ready(); return listDocuments(); });
  ipcMain.handle('tg:read', async (_e, id) => { await ready(); return readDocument(String(id)); });
  // a document opened from Telegram is about to be saved at `file`: its text with addresses that work from there
  ipcMain.handle('tg:settle', (_e, id, file, md) => settle(String(md), { images: state.files[id]?.images || [], store: storeOf(String(id)), folder: path.dirname(file) }));
  // a document opened from Telegram got its file on this computer
  ipcMain.handle('tg:adopt', (_e, id, file) => inTurn(() => { if (state.files[id]) relink(id, file); }));
  // saved as another file: the original keeps its message, the new one gets its own
  ipcMain.handle('tg:copied', (_e, from, to) => {
    const on = state.files[idOf(from) || '']?.on;
    if (on == null || idOf(to)) return;
    state.files[ensure(to)].on = on;
    changed();
  });
  ipcMain.handle('tg:opened', (_e, file) => adoptMoved(file));
  // asked for by hand: the message is updated also when nothing changed, and made again if it was deleted in Telegram
  ipcMain.handle('tg:resend', (_e, id) => {
    const file = state.files[String(id)];
    if (file && isOn(file) && fs.existsSync(file.path)) {
      delete file.hash;
      enqueue(String(id), 0);
      queue.restart();
    }
    return publicState();
  });
  ipcMain.handle('tg:send-now', async () => { await ready(); queue.retryNow(); changed(); });

  // ---------- closing Fedo ----------
  // the installer of an update waits for Fedo to close: don't hold it up
  autoUpdater.on('before-quit-for-update', () => { leaving = true; });
  app.on('will-quit', (e) => {
    if (leaving || !queue.hasWork()) return;
    e.preventDefault();
    leaving = true;
    void queue.flush(LAST_CALL).then(() => writing).then(() => app.quit());
  });

  void shrinker.tidy();
  void ready();
  return { isLeaving: () => leaving, lastWindowClosed: () => shrinker.stop() };
}

module.exports = { setup };
