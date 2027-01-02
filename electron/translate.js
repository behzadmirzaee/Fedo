// The selection translator: Google Translate's public endpoint (no key). Runs here, not in the page, so the
// request uses Electron's network stack and with it the system proxy / VPN.
const { messageOf } = require('./error-message');

/** @typedef {{ sentences?: { trans?: string }[], dict?: { terms?: string[] }[], src?: string }} Answer */

/** @param {{ ipcMain: Electron.IpcMain, net: Electron.Net }} parts */
function setupTranslate({ ipcMain, net }) {
  ipcMain.handle('translate:text', async (_e, /** @type {string} */ text, /** @type {string | undefined} */ sl, /** @type {string | undefined} */ tl) => {
    text = String(text || '').slice(0, 5000);
    if (!text.trim()) return { ok: false, error: 'empty' };
    const u = new URL('https://translate.googleapis.com/translate_a/single');
    for (const [k, v] of [['client', 'gtx'], ['sl', sl || 'auto'], ['tl', tl || 'fa'], ['hl', 'fa'], ['dt', 't'], ['dt', 'bd'], ['dj', '1'], ['ie', 'UTF-8'], ['oe', 'UTF-8']]) u.searchParams.append(k, v);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15000);
    try {
      // long text goes in the body, so the address never gets too long
      const res = await net.fetch(u.toString(), {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: 'q=' + encodeURIComponent(text),
      });
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      /** @type {Answer} */
    const j = await res.json();
      const out = (j.sentences || []).map((x) => x.trans || '').join('');
      /** @type {string[]} */
    const alts = [];
      for (const d of j.dict || []) for (const term of d.terms || []) if (!alts.includes(term)) alts.push(term);
      return { ok: !!out, text: out, src: j.src || null, alts };
    } catch (e) {
      return { ok: false, offline: true, error: messageOf(e) };
    } finally { clearTimeout(timer); }
  });
  // spoken audio (MP3) of a short piece of text, for the translator's listen button
  ipcMain.handle('translate:speech', async (_e, /** @type {string} */ text, /** @type {string | undefined} */ lang) => {
    text = String(text || '').slice(0, 200);
    if (!text.trim()) return null;
    const u = new URL('https://translate.googleapis.com/translate_tts');
    for (const [k, v] of [['client', 'gtx'], ['ie', 'UTF-8'], ['tl', String(lang || 'en')], ['q', text]]) u.searchParams.append(k, v);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 10000);
    try {
      const res = await net.fetch(u.toString(), { signal: ac.signal });
      if (!res.ok) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      return buf.length ? buf : null;
    } catch {
      return null;
    } finally { clearTimeout(timer); }
  });
}

module.exports = { setupTranslate };
