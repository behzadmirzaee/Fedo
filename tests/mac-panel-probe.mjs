// TEMPORARY: when the panel for opening files comes. Removed before merging.
import { Fedo, wait } from './helpers/app.mjs';
import { ofSystem, press } from './helpers/mac.mjs';

const fedo = await Fedo.start({ files: { 'a.md': 'first\n' } });
const began = Date.now();
const say = (...words) => { console.info(`${((Date.now() - began) / 1000).toFixed(1)} s`, ...words); };
await fedo.app.evaluate(({ BrowserWindow, dialog }) => {
  globalThis.seen = [];
  const note = (what) => { globalThis.seen.push(`${what} ${Date.now()}`); };
  const [win] = BrowserWindow.getAllWindows();
  win.on('sheet-begin', () => { note('sheet'); });
  const show = dialog.showOpenDialog.bind(dialog);
  dialog.showOpenDialog = (...args) => { note(`asked ${JSON.stringify(args[1])}`); return show(...args); };
});
await fedo.page.evaluate(() => {
  globalThis.keys = [];
  document.addEventListener('keydown', (e) => { globalThis.keys.push(`${e.metaKey ? '⌘' : ''}${e.key} ${e.code}`); }, true);
});
await press(fedo, 'o', 'command');
for (let i = 0; i < 12; i++) {
  const seen = await Promise.race([fedo.app.evaluate(() => globalThis.seen), wait(3000).then(() => 'main does not answer')]);
  const keys = await Promise.race([fedo.page.evaluate(() => globalThis.keys), wait(3000).then(() => 'page does not answer')]);
  let windows;
  try { windows = ofSystem('get {name, role description} of UI elements of window 1 of (first process whose frontmost is true)'); } catch (error) { windows = error.message.split('\n').at(-2); }
  let front;
  try { front = ofSystem('get name of first process whose frontmost is true'); } catch (error) { front = error.message.split('\n').at(-2); }
  say(JSON.stringify({ seen, keys, front, windows: windows.slice(0, 300) }));
  await wait(4000);
}
process.exit(0);
