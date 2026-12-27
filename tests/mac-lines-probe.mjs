// TEMPORARY: where the caret goes on a Mac after ⌘→ and ↓, with playwright's keys and with real ones
import { Fedo, wait } from './helpers/app.mjs';
import { ofSystem } from './helpers/mac.mjs';
const fedo = await Fedo.start({ files: { 'a.md': 'one\\\ntwo\\\n\\\nfour\\\nfive\n\nnext\n' } });
const where = () => fedo.page.evaluate(() => {
  const { focusNode: n, focusOffset: o } = getSelection();
  const block = (n instanceof Element ? n : n.parentElement).closest('p, h2');
  const range = document.createRange(); range.setStart(block, 0); range.setEnd(n, o);
  return `${n.nodeName}${n.nodeValue ? `(${n.nodeValue})` : ''}@${o} line ${range.cloneContents().querySelectorAll('br').length} of ${block.textContent.slice(0, 4)}`;
});
console.info(await fedo.page.evaluate(() => document.querySelector('.pane.active .ProseMirror > p').innerHTML));
await fedo.page.evaluate(() => { window.seen = []; for (const phase of [true, false]) addEventListener('keydown', (e) => window.seen.push(`${phase ? 'down' : 'after'} ${e.metaKey ? '⌘' : ''}${e.ctrlKey ? '⌃' : ''}${e.key}${e.defaultPrevented ? ' prevented' : ''}`), phase); });
const cdp = { 'cmd-right': 'Meta+ArrowRight', 'ctrl-e': 'Control+e', down: 'ArrowDown', up: 'ArrowUp' };
const real = { 'cmd-right': 'key code 124 using command down', 'ctrl-e': 'keystroke "e" using control down', down: 'key code 125', up: 'key code 126' };
const raw = Object.getPrototypeOf(fedo.page.keyboard).press.bind(fedo.page.keyboard);
for (const [name, press] of [['cdp', (k) => raw(cdp[k])], ['real', async (k) => { ofSystem(real[k]); }]]) for (const pause of [0, 400]) for (const end of ['cmd-right', 'ctrl-e']) {
  await fedo.app.evaluate(({ app }) => { app.focus({ steal: true }); });
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ position: { x: 4, y: 12 } });
  await wait(300);
  console.info(`== ${name}, pause ${pause}, ${end}: starts at ${await where()}`);
  for (let i = 0; i < 4; i++) for (const k of [end, 'down']) { await press(k); if (k === 'down' || pause) await wait(400); console.info(`${k}: ${await where()}`); }
}
console.info((await fedo.page.evaluate(() => window.seen)).slice(0, 24).join(' | '));
await fedo.quit();
