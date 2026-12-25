// A window whose page has crashed or hangs: the page comes back by itself, and × always closes.
// Tabs come back from the session, unsaved text from the drafts.

/** crashing this often within this time: the person is asked instead of trying for ever */
const TOO_OFTEN = { times: 3, within: 60000 };
/** a page that is busy this long after × may be stuck */
const ANSWERS_WITHIN = 5000;

/**
 * @param {{
 *   win: import('electron').BrowserWindow, dialog: Pick<import('electron').Dialog, 'showMessageBox'>,
 *   isEnglish: () => Promise<boolean>, isQuitting: () => boolean, lost: () => void,
 * }} parts `lost` is called when the window closes without the page having put its documents away
 */
function keepAnswering({ win, dialog, isEnglish, isQuitting, lost }) {
  const page = win.webContents;
  /** @type {number[]} */
  let crashes = [];
  let asking = false;
  const isGone = () => page.isDestroyed() || page.isCrashed();
  const close = () => { lost(); if (!win.isDestroyed()) win.destroy(); };

  /** @param {{ title: [string, string], text: [string, string], stay: [string, string] }} words Persian and English */
  async function askToClose({ title, text, stay }) {
    if (asking || win.isDestroyed()) return false;
    asking = true;
    try {
      const i = await isEnglish() ? 1 : 0;
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning', title: 'Fedo', message: title[i], detail: text[i], buttons: [stay[i], i ? 'Close' : 'بستن'], defaultId: 0, cancelId: 0, noLink: true,
      });
      return response === 1;
    } finally { asking = false; }
  }

  page.on('render-process-gone', (_e, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return;
    if (isQuitting()) { close(); return; }
    const now = Date.now();
    crashes = [...crashes.filter((time) => now - time < TOO_OFTEN.within), now];
    if (crashes.length < TOO_OFTEN.times) { page.reload(); return; }
    void askToClose({
      title: ['فدو چند بار پشت سر هم از کار افتاد', 'Fedo stopped working several times in a row'],
      text: ['نوشته‌های ذخیره‌نشده نگه داشته شده‌اند.', 'Your unsaved writing has been kept.'], stay: ['بارگذاری دوباره', 'Load again'],
    }).then((yes) => { crashes = []; if (yes) close(); else if (!win.isDestroyed()) page.reload(); });
  });

  /** after ×: the page may be waiting for an answer about unsaved work, and that is fine. A page that hangs is not. */
  function checkAnswering() {
    const answered = page.executeJavaScript('true').then(() => true, () => true);
    const tooLate = new Promise((done) => { setTimeout(() => { done(false); }, ANSWERS_WITHIN); });
    void Promise.race([answered, tooLate]).then(async (alive) => {
      if (alive || win.isDestroyed()) return;
      if (await askToClose({
        title: ['این پنجره جواب نمی‌دهد', 'This window is not responding'],
        text: ['می‌توانید کمی صبر کنید. اگر ببندید، نوشته‌های ذخیره‌نشده دفعه‌ی بعد برمی‌گردند.', 'You can wait a little. If you close it, unsaved writing comes back next time.'], stay: ['صبر می‌کنم', 'Wait'],
      })) close();
    });
  }
  return { isGone, checkAnswering };
}

module.exports = { keepAnswering };
