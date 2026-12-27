// Locks what must not be readable in Fedo's files (API keys, the bot's token) with the key store of the system.

/**
 * @typedef {{ enc: boolean, v: string }} Locked  `v` is base64; `enc` is false where the system could not lock it
 * @typedef {{ text: string, renewed: Locked | null }} Opened  `renewed` replaces what is kept: the system changed its own key
 * @typedef {Pick<Electron.SafeStorage, 'isAsyncEncryptionAvailable' | 'encryptStringAsync' | 'decryptStringAsync'>} KeyStore
 */

/** @param {KeyStore} safeStorage */
function createSecrets(safeStorage) {
  /** @param {string} text @returns {Promise<Locked>} */
  async function lock(text) {
    const enc = await safeStorage.isAsyncEncryptionAvailable();
    const bytes = enc ? await safeStorage.encryptStringAsync(text) : Buffer.from(text, 'utf8');
    return { enc, v: bytes.toString('base64') };
  }
  /**
   * @param {Locked} saved also one that the methods before Electron 45 locked
   * @returns {Promise<Opened | null>} null when it cannot be opened now: keep it, it may open later
   */
  async function open(saved) {
    try {
      const bytes = Buffer.from(saved.v, 'base64');
      if (!saved.enc) return { text: bytes.toString('utf8'), renewed: null };
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(bytes);
      return { text: result, renewed: shouldReEncrypt ? await lock(result).catch(() => null) : null };
    } catch { return null; }
  }
  return { lock, open };
}

module.exports = { createSecrets };
