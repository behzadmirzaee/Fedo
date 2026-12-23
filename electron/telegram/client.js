// The few Telegram Bot API calls Fedo needs. No Electron here, so it can be tested with plain fetch.
// Errors carry only a `kind`: a network error's own text can hold the request URL, and the URL holds the token.

const API = 'https://api.telegram.org';
const CALL_TIMEOUT = 30000;
const UPLOAD_TIMEOUT = 120000;
/** Telegram gives a bot files up to this size */
const MAX_DOWNLOAD = 20 * 1024 * 1024;

/**
 * offline   Telegram gave no answer (no network, a filtering page, a timeout)
 * busy      Telegram answered with a server error
 * flood     too many requests; `retryAfter` seconds to wait
 * token     the bot's token is wrong or was revoked
 * blocked   the user blocked the bot or deleted the chat
 * gone      the message to edit no longer exists
 * same      the message already holds this content
 * big       the file is over Telegram's limit
 * conflict  something else is reading this bot's updates
 * bad       any other refusal
 * stopped   the caller aborted the request
 * @typedef {{ name: string, bytes: Uint8Array<ArrayBuffer>, type: string }} Upload
 * @typedef {{ message_id: number, document?: { file_id: string, file_size?: number } }} DocumentMessage
 * @typedef {'offline' | 'busy' | 'flood' | 'token' | 'blocked' | 'gone' | 'same' | 'big' | 'conflict' | 'bad' | 'stopped'} TelegramErrorKind
 */

class TelegramError extends Error {
  /**
   * @param {TelegramErrorKind} kind
   * @param {number} [retryAfter]
   */
  constructor(kind, retryAfter = 0) {
    super('telegram: ' + kind);
    this.kind = kind;
    this.retryAfter = retryAfter;
  }
}

/**
 * @param {number} code
 * @param {string} description
 * @returns {TelegramErrorKind}
 */
function kindOf(code, description) {
  const text = description.toLowerCase();
  if (code === 429) return 'flood';
  if (code === 401 || code === 404) return 'token';
  if (code === 409) return 'conflict';
  if (code === 413 || /too large|too big/.test(text)) return 'big';
  if (code >= 500) return 'busy';
  if (code === 403 || /chat not found|user is deactivated/.test(text)) return 'blocked';
  if (/not modified/.test(text)) return 'same';
  if (/message to edit not found|message to forward not found|message can't be edited|message_id_invalid|message identifier is not specified/.test(text)) return 'gone';
  return 'bad';
}

/** @param {{ fetchImpl: typeof fetch, token: string, base?: string }} options */
function createClient({ fetchImpl, token, base = API }) {
  /**
   * @param {string} method
   * @param {Record<string, unknown> | FormData} payload
   * @param {{ timeout?: number, signal?: AbortSignal }} [options]
   */
  async function call(method, payload, { timeout = CALL_TIMEOUT, signal } = {}) {
    const limit = AbortSignal.timeout(timeout);
    const isForm = payload instanceof FormData;
    let answer;
    try {
      const res = await fetchImpl(`${base}/bot${token}/${method}`, {
        method: 'POST',
        headers: isForm ? {} : { 'Content-Type': 'application/json' },
        body: isForm ? payload : JSON.stringify(payload),
        signal: signal ? AbortSignal.any([limit, signal]) : limit,
      });
      answer = JSON.parse(await res.text());
    } catch {
      throw new TelegramError(signal?.aborted ? 'stopped' : 'offline');
    }
    // a filtering page or a captive portal can answer too: only the Bot API's own shape counts
    if (typeof answer?.ok !== 'boolean') throw new TelegramError('offline');
    if (answer.ok) return answer.result;
    throw new TelegramError(kindOf(Number(answer.error_code) || 0, String(answer.description || '')), Number(answer.parameters?.retry_after) || 0);
  }

  /** @param {string} filePath from getFile */
  async function fetchFile(filePath) {
    /** @type {Response} */
    let res;
    try {
      res = await fetchImpl(`${base}/file/bot${token}/${encodeURI(filePath)}`, { signal: AbortSignal.timeout(UPLOAD_TIMEOUT) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {
      throw new TelegramError('offline');
    }
    throw new TelegramError(res.status >= 500 ? 'busy' : 'bad');
  }

  /**
   * @param {Record<string, string>} fields
   * @param {Upload} file
   */
  function form(fields, file) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    data.append('document', new Blob([file.bytes], { type: file.type }), file.name);
    return data;
  }

  return {
    /** @returns {Promise<{ id: number, username: string, first_name: string }>} */
    getMe: () => call('getMe', {}),
    /**
     * @param {number} offset
     * @param {number} timeout seconds Telegram may hold the request open
     * @param {AbortSignal} [signal]
     */
    getUpdates: (offset, timeout, signal) => call('getUpdates', { offset, timeout, allowed_updates: ['message'] }, { timeout: timeout * 1000 + CALL_TIMEOUT, signal }),
    /**
     * @param {number} chatId
     * @param {string} text
     */
    sendMessage: (chatId, text) => call('sendMessage', { chat_id: chatId, text }),
    /**
     * @param {number} chatId
     * @param {Upload} file
     * @param {string} caption HTML
     * @returns {Promise<DocumentMessage>}
     */
    sendDocument: (chatId, file, caption) => call('sendDocument',
      form({ chat_id: String(chatId), caption, parse_mode: 'HTML', disable_notification: 'true', disable_content_type_detection: 'true' }, file),
      { timeout: UPLOAD_TIMEOUT }),
    /**
     * @param {number} chatId
     * @param {number} messageId
     * @param {Upload} file
     * @param {string} caption HTML
     * @returns {Promise<DocumentMessage>}
     */
    editDocument: (chatId, messageId, file, caption) => call('editMessageMedia',
      form({ chat_id: String(chatId), message_id: String(messageId), media: JSON.stringify({ type: 'document', media: 'attach://document', caption, parse_mode: 'HTML', disable_content_type_detection: true }) }, file),
      { timeout: UPLOAD_TIMEOUT }),
    /**
     * The file behind a message. A bot cannot read its chat's history, but a message it forwards comes back to it
     * with the file: forward it silently and take the copy away again.
     * @param {number} chatId
     * @param {number} messageId
     * @returns {Promise<string | undefined>}
     */
    async fileIdOf(chatId, messageId) {
      /** @type {DocumentMessage} */
      const copy = await call('forwardMessage', { chat_id: chatId, from_chat_id: chatId, message_id: messageId, disable_notification: true });
      await call('deleteMessage', { chat_id: chatId, message_id: copy.message_id }).catch(() => {});
      return copy.document?.file_id;
    },
    /** @param {string} fileId */
    async download(fileId) {
      /** @type {{ file_path?: string, file_size?: number }} */
      const file = await call('getFile', { file_id: fileId });
      if (!file.file_path) throw new TelegramError('bad');
      const bytes = await fetchFile(file.file_path);
      // a filtering page can answer in Telegram's place: never open that as the document
      if (file.file_size !== undefined && file.file_size !== bytes.length) throw new TelegramError('offline');
      return bytes;
    },
  };
}

module.exports = { createClient, TelegramError, kindOf, MAX_DOWNLOAD };
