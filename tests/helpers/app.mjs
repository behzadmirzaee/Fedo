// Runs the built app (`npm run build` first) with its own empty profile and folder. With FEDO_APP, the path of an
// installed Fedo's own program, that one is run instead.
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { _electron } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INSTALLED = process.env.FEDO_APP;
const PROGRAM = INSTALLED ?? createRequire(import.meta.url)('electron');
/** settings of someone who has seen every first-run window; the English interface, so tests can name its buttons */
export const SETTLED = { langChosen: true, logoChosen: true, welcomed: true, memeLogosOffered: true, uiLang: 'en' };
/** the editor reports typing about 200 ms later */
export const SETTLE = 350;

/** a new folder by its real name: on a Mac the one for temporary files goes by another, which Electron does not use */
export const newFolder = (start) => realpathSync(mkdtempSync(join(tmpdir(), start)));

export const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** asks again until the answer is right, and gives the last answer when time is up */
export async function until(ask, isRight = Boolean, timeout = 8000) {
  const end = Date.now() + timeout;
  for (;;) {
    const answer = await ask();
    if (isRight(answer) || Date.now() > end) return answer;
    await wait(60);
  }
}

/** keys of the tests that have another place on a Mac, where ⌘ does the rest of what Ctrl does elsewhere */
const MAC_KEYS = {
  'Control+Home': 'Meta+ArrowUp', 'Control+Shift+ArrowLeft': 'Alt+Shift+ArrowLeft', 'Control+h': 'Alt+Meta+f',
};
const isRtl = (page) => page.evaluate(() => {
  const at = document.activeElement?.closest('input, textarea') ?? getSelection().focusNode;
  const box = at instanceof Element ? at : at?.parentElement;
  return !!box && getComputedStyle(box).direction === 'rtl';
});
/** the ends of a line are ⌘← and ⌘→ there, and a Persian line starts on the right */
async function lineEnd(page, name) {
  const [, shift = '', end] = /^(Shift\+)?(Home|End)$/.exec(name);
  return `Meta+${shift}${(end === 'End') === (await isRtl(page)) ? 'ArrowLeft' : 'ArrowRight'}`;
}
const keyOnMac = async (page, name) => {
  if (/^(Shift\+)?(Home|End)$/.test(name)) return lineEnd(page, name);
  return MAC_KEYS[name] ?? (name.endsWith('Tab') ? name : name.replace('Control', 'Meta'));
};
const adapted = new WeakSet();
function pressAsHere(page) {
  if (process.platform !== 'darwin' || adapted.has(page)) return;
  adapted.add(page);
  const press = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (name, options) => press(await keyOnMac(page, name), options);
}

export class Fedo {
  /** @param files name → text or bytes, written to the test's folder before the app starts */
  static async start({ files = {}, open = Object.keys(files), settings = {}, profile, folder } = {}) {
    const dir = folder ?? newFolder('fedo-test-');
    const fedo = new Fedo(dir, profile ?? join(dir, 'profile'));
    for (const [name, content] of Object.entries(files)) fedo.write(name, content);
    mkdirSync(fedo.profile, { recursive: true });
    if (!profile) writeFileSync(join(fedo.profile, 'settings.json'), JSON.stringify({ ...SETTLED, lastSaveDir: dir, ...settings }));
    fedo.app = await _electron.launch({
      executablePath: PROGRAM,
      args: ['--no-sandbox', `--user-data-dir=${fedo.profile}`, ...(INSTALLED ? [] : [ROOT]), ...open.map((name) => fedo.path(name))],
    });
    fedo.app.on('window', pressAsHere);
    fedo.process = fedo.app.process();
    fedo.page = await fedo.app.firstWindow();
    pressAsHere(fedo.page);
    fedo.errors = [];
    fedo.page.on('pageerror', (error) => fedo.errors.push(error.message));
    await fedo.page.waitForFunction(() => window.__nvReady, null, { timeout: 30000 });
    await wait(400);
    return fedo;
  }

  constructor(dir, profile) { this.dir = dir; this.profile = profile; }

  path(name) { return join(this.dir, ...name.split('/')); }
  read(name) { return readFileSync(this.path(name), 'utf8'); }
  write(name, content) {
    mkdirSync(dirname(this.path(name)), { recursive: true });
    writeFileSync(this.path(name), content);
  }

  async quit({ keep = false } = {}) {
    await Promise.race([this.app.evaluate(({ app }) => app.exit(0)).then(() => this.app.close()).catch(() => {}), wait(5000)]);
    if (this.process.exitCode === null) this.process.kill('SIGKILL'); // after a crash the test tool may wait for a page that is gone
    if (!keep) rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  /** resolves when the app has ended */
  gone() { return new Promise((done) => { if (this.process.exitCode !== null) done(); else this.process.once('exit', done); }); }

  /** closes the window the way a person does, and waits until the app is gone */
  async closeWindow() {
    const gone = this.gone();
    await this.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {});
    await Promise.race([gone, wait(8000)]);
    await Promise.race([this.app.close().catch(() => {}), wait(3000)]);
  }

  // ---------- documents ----------
  /** opens a file as if it were double-clicked, and waits until its tab is in front */
  async open(name) {
    await this.app.evaluate(({ BrowserWindow }, path) => { BrowserWindow.getAllWindows()[0].webContents.send('open-path', path); }, this.path(name));
    await until(async () => (await this.tabs()).some((tab) => tab.active && tab.name === name.split('/').pop()));
    await wait(120);
  }

  tabs() {
    return this.page.evaluate(() => [...document.querySelectorAll('.tab')].map((tab) => ({
      name: tab.querySelector('.t-title')?.textContent.trim() ?? tab.innerText.trim(), active: tab.classList.contains('active'), dirty: tab.classList.contains('dirty'),
    })));
  }

  /** the text on the page, one line per block */
  text() {
    return this.page.evaluate(() => [...document.querySelector('.pane.active .ProseMirror').children].map((block) => block.innerText.replace(/\n+/g, ' ').trim()).join('\n').trimEnd());
  }

  count(selector) { return this.page.locator(`.pane.active .ProseMirror ${selector}`).count(); }
  html() { return this.page.evaluate(() => document.querySelector('.pane.active .ProseMirror').innerHTML); }

  /** the caret after the last letter of the first paragraph */
  async caretInFirst() {
    await this.page.locator('.pane.active .ProseMirror > p').first().click();
    await this.page.keyboard.press('End');
  }

  key(name) { return this.page.keyboard.press(name); }
  type(text) { return this.page.keyboard.type(text); }
  insert(text) { return this.page.keyboard.insertText(text); }

  async save() {
    await this.key('Control+s');
    await until(async () => !(await this.tabs()).some((tab) => tab.active && tab.dirty));
    await wait(120);
  }

  /** closes the file's tab and opens it again (another tab has to be open) */
  async reopen(name) {
    await this.open(name);
    await this.key('Control+w');
    await until(async () => !(await this.tabs()).some((tab) => tab.name === name));
    await this.open(name);
  }

  /** opens a file, saves it without a change and gives what is in it then */
  async resave(name, content) {
    this.write(name, content);
    await this.open(name);
    await this.save();
    return this.read(name);
  }

  // ---------- messages ----------
  toasts() { return this.page.evaluate(() => [...document.querySelectorAll('.toast')].map((toast) => toast.innerText.replace(/\n+/g, ' / '))); }
  dialog() { return this.page.evaluate(() => document.querySelector('.dialog')?.innerText.replace(/\n+/g, ' / ') ?? null); }
  async press(label) { await this.page.locator('.dialog button', { hasText: label }).last().click({ timeout: 4000 }); }

  /** answers one of the page's calls to Electron itself; `answer(extra, …what the page sent)` runs in the main process and may not use anything outside it */
  answer(channel, answer, extra) {
    return this.app.evaluate(({ ipcMain }, [name, source, value]) => {
      ipcMain.removeHandler(name);
      const run = new Function('require', `return (${source})`)(process.getBuiltinModule('module').createRequire(process.cwd() + '/'));
      ipcMain.handle(name, (_event, ...args) => run(value, ...args));
    }, [channel, String(answer), extra]);
  }
}

/** Ctrl+N, and the page of the window it opens */
export async function secondWindow(fedo) {
  const opens = fedo.app.waitForEvent('window');
  await fedo.key('Control+n');
  const page = await opens;
  await page.waitForFunction(() => window.__nvReady, null, { timeout: 20000 });
  await wait(500);
  return page;
}

/** the settings window at one of its pages */
export async function openSettings(fedo, page) {
  await fedo.key('Control+,');
  await fedo.page.locator(`.pref-nav-row[data-id="${page}"]`).click();
  await wait(150);
}

/** one test with its own app */
export const withFedo = (options, run) => async () => {
  const fedo = await Fedo.start(options);
  try { await run(fedo); } finally { await fedo.quit(); }
};
