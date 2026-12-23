// Connecting the bot to its owner: Fedo makes a one-time code, the person opens the bot with it and presses Start,
// and the chat that sent the code is the only one Fedo ever writes to. The bot's messages are read only while this runs.

const crypto = require('crypto');
const { TelegramError } = require('./client');

const CODE_LIFE = 10 * 60 * 1000;
const LONG_POLL = 20;
const RETRY = 3000;
/** another program reading the same bot answers with a conflict; once can be a leftover of our own last request */
const CONFLICTS_MAX = 3;

/**
 * @typedef {{ chatId: number, userId: number, name: string }} Owner
 * @typedef {{ code: string, expiresAt: number, status: 'wait' | 'offline' | 'expired' | 'conflict' }} Pairing
 */

const newCode = () => crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * The person behind a «/start <code>» message in the bot's own private chat, or null.
 * @param {any} message
 * @param {string} code
 * @returns {Owner | null}
 */
function ownerFrom(message, code) {
  const from = message?.from;
  const chat = message?.chat;
  if (!from || from.is_bot || chat?.type !== 'private' || chat.id !== from.id) return null;
  if (String(message.text || '').trim() !== `/start ${code}`) return null;
  return { chatId: Number(chat.id), userId: Number(from.id), name: [from.first_name, from.last_name].filter(Boolean).join(' ') };
}

/**
 * @param {{
 *   client: ReturnType<typeof import('./client').createClient>,
 *   changed: () => void,
 *   paired: (owner: Owner) => void,
 *   refused: () => void,
 * }} options `refused`: the token stopped working meanwhile
 */
function startPairing({ client, changed, paired, refused }) {
  /** @type {Pairing} */
  const info = { code: newCode(), expiresAt: Date.now() + CODE_LIFE, status: 'wait' };
  const stopper = new AbortController();
  const expiry = setTimeout(() => finish('expired'), CODE_LIFE);
  let over = false;

  /** @param {Pairing['status']} [status] */
  function finish(status) {
    if (over) return;
    over = true;
    clearTimeout(expiry);
    stopper.abort();
    if (status) { info.status = status; changed(); }
  }
  /** @param {Pairing['status']} status */
  function show(status) {
    if (over || info.status === status) return;
    info.status = status;
    changed();
  }

  async function listen() {
    let offset = 0;
    let conflicts = 0;
    while (!over) {
      try {
        const updates = await client.getUpdates(offset, LONG_POLL, stopper.signal);
        conflicts = 0;
        show('wait');
        for (const update of updates) {
          offset = update.update_id + 1;
          const owner = ownerFrom(update.message, info.code);
          if (!owner || over) continue;
          finish();
          // tell Telegram these messages were read, so the next pairing starts clean
          client.getUpdates(offset, 0).catch(() => {});
          paired(owner);
          return;
        }
      } catch (e) {
        if (over) return;
        const kind = e instanceof TelegramError ? e.kind : 'offline';
        if (kind === 'token') { finish(); refused(); return; }
        if (kind === 'conflict' && ++conflicts >= CONFLICTS_MAX) { finish('conflict'); return; }
        if (kind === 'offline') show('offline');
        await sleep(RETRY);
      }
    }
  }
  void listen();

  return { info, stop: () => finish() };
}

module.exports = { startPairing, ownerFrom };
