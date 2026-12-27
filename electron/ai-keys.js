// The keys of the AI services, one per service, locked in a file of their own.

const fs = require('fs');
const { createSecrets } = require('./secrets');

const fsp = fs.promises;

/**
 * @typedef {import('./secrets').Locked} Locked
 * @typedef {string | { provider?: string, baseUrl?: string } | null | undefined} Service
 */

/** a local server (Ollama, LM Studio …) needs no key @param {unknown} address */
const isLocal = (address) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(String(address || '').trim());

/**
 * Gemini, Claude, and each OpenAI-compatible address (by its host) have their own key.
 * @param {Service} service
 */
function slotOf(service) {
  const { provider, baseUrl } = typeof service === 'string' ? { provider: service, baseUrl: '' } : service || {};
  if (provider === 'anthropic') return 'anthropic';
  if (provider !== 'oai') return 'gemini';
  let host = '';
  try { host = new URL(String(baseUrl || '').trim()).host.toLowerCase(); } catch {}
  return host ? 'oai:' + host : 'oai';
}

/**
 * @param {{ file: () => string, safeStorage: import('./secrets').KeyStore }} options
 */
function createKeys({ file, safeStorage }) {
  const secrets = createSecrets(safeStorage);
  /** @type {Record<string, Locked | undefined> | null} */
  let kept = null;
  function load() {
    if (kept) return kept;
    /** @type {Record<string, Locked | undefined>} */
    let read = {};
    try { read = JSON.parse(fs.readFileSync(file(), 'utf8')) || {}; } catch {}
    kept = read;
    return read;
  }
  /** @type {Promise<unknown>} */
  let writing = Promise.resolve();
  function save() {
    const text = JSON.stringify(load());
    const done = writing.then(() => fsp.writeFile(file(), text, 'utf8'));
    writing = done.catch(() => {});
    return done;
  }

  /** @param {string} slot */
  function find(slot) {
    const all = load();
    // the single OpenAI-compatible key of earlier versions: bound once to the first service it is used
    // with, so it is never sent to a second host
    if (!all[slot] && slot.startsWith('oai:') && all.oai && !Object.keys(all).some((other) => other.startsWith('oai:'))) {
      all[slot] = all.oai;
      delete all.oai;
      save().catch(() => {});
    }
    return all[slot];
  }

  /** @param {Service} service @returns {Promise<string>} empty without a key, or when it cannot be opened */
  async function get(service) {
    const slot = slotOf(service);
    const saved = find(slot);
    if (!saved) return slot.startsWith('oai') && typeof service === 'object' && isLocal(service?.baseUrl) ? 'local' : '';
    const opened = await secrets.open(saved);
    // another key may have been typed meanwhile
    if (opened?.renewed && load()[slot] === saved) {
      load()[slot] = opened.renewed;
      save().catch(() => {});
    }
    return opened?.text ?? '';
  }

  /** @param {Service} service @param {string} key empty takes the key away */
  async function set(service, key) {
    const locked = key ? await secrets.lock(key) : undefined;
    const all = load();
    if (locked) all[slotOf(service)] = locked; else delete all[slotOf(service)];
    await save();
  }

  return { get, set };
}

module.exports = { createKeys };
