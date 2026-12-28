// What is in a card, a menu or a button keeps its distance from the edge (#167).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fedo, until, wait } from '../helpers/app.mjs';
import { events, refuse, send, startService } from '../helpers/ai-service.mjs';

const LANGUAGES = ['en', 'fa'];
const PARAGRAPH = 'یک پاراگراف فارسی که در کارت چند خط می‌شود. '.repeat(4).trim();

/** the smallest distance between each side of `outer` and the text and pictures of the `inner` ones in it; below zero: outside */
const room = (fedo, outer, inner) => fedo.page.evaluate(([outerSelector, innerSelector]) => {
  const card = [...document.querySelectorAll(outerSelector)].at(-1);
  const edge = card.getBoundingClientRect();
  const rects = [...card.querySelectorAll(innerSelector)].flatMap((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [node.getBoundingClientRect(), ...range.getClientRects()];
  }).filter((rect) => rect.width > 0);
  if (!rects.length) throw new Error(`nothing matches ${innerSelector}`);
  return {
    left: Math.min(...rects.map((rect) => rect.left - edge.left)), right: Math.min(...rects.map((rect) => edge.right - rect.right)),
    bottom: Math.min(...rects.map((rect) => edge.bottom - rect.bottom)),
  };
}, [outer, inner]);
async function keepsAway(fedo, outer, inner, least) {
  const { left, right } = await room(fedo, outer, inner);
  assert.ok(left >= least && right >= least, `${inner} in ${outer}: ${left} left, ${right} right`);
}

const withAssistant = (uiLang, reply, run) => async () => {
  const service = await startService(reply);
  const fedo = await Fedo.start({ files: { 'a.md': `${PARAGRAPH}\n\nlast line\n` }, settings: { uiLang, aiProvider: 'oai', aiBaseUrl: service.base, aiOaiModel: 'm', aiNoticeOk: true } });
  try { await run(fedo, service); assert.deepEqual(fedo.errors, []); } finally { await fedo.quit(); service.stop(); }
};
async function openAssistant(fedo) {
  await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ clickCount: 3 });
  await fedo.key('Control+j');
  await fedo.page.locator('.fd-card.fd-menu').waitFor();
}
/** the submenus of the assistant's menu, one after the other */
async function eachSubmenu(fedo, look) {
  const items = fedo.page.locator('.fd-menu .fd-mi[aria-haspopup="menu"]');
  assert.ok(await items.count() > 0);
  for (let i = 0; i < await items.count(); i++) {
    await items.nth(i).hover();
    await until(() => items.nth(i).evaluate((item) => item.classList.contains('on')));
    await look();
  }
}
async function explain(fedo) {
  await openAssistant(fedo);
  await eachSubmenu(fedo, async () => {
    const start = fedo.page.locator('.fd-sub .fd-btn.primary.wide');
    if (await start.count()) await start.click();
  }).catch((error) => { if (!/fd-mi/.test(error.message)) throw error; }); // the menu closes with the click
  await fedo.page.locator('.fd-answer .fd-foot input').waitFor();
  await wait(100);
}

for (const uiLang of LANGUAGES) {
  test(`the answer card keeps the bubbles and the face away from its edges, in ${uiLang} (#167)`, withAssistant(uiLang, (_question, response) => { send(response, events(PARAGRAPH)); }, async (fedo) => {
    await explain(fedo);
    await keepsAway(fedo, '.fd-answer', '.bub, .fd-msg .fc', 12);
    const { bottom } = await room(fedo, '.fd-answer .fd-body', '.bub');
    assert.ok(bottom >= 12, `${bottom} under the last bubble`);

    const head = fedo.page.locator('.fd-answer .fd-chd');
    await keepsAway(fedo, '.fd-answer .fd-chd', '.fc, .cv', 6);
    await head.click();
    await keepsAway(fedo, '.fd-chmenu', '.ft > *', 12);
  }));

  test(`an error in the answer card is as wide as the bubbles, in ${uiLang} (#167)`, withAssistant(uiLang, (_question, response) => { refuse(response, 'something is wrong'); }, async (fedo) => {
    await explain(fedo);
    const { left, right } = await room(fedo, '.fd-answer', '.fd-notice');
    assert.ok([left, right].every((side) => side >= 12 && side <= 14), `${left} left, ${right} right`);
  }));

  test(`no text comes out of the assistant’s submenus, in ${uiLang} (#167)`, withAssistant(uiLang, (_question, response) => { send(response, events('x')); }, async (fedo) => {
    await openAssistant(fedo);
    await eachSubmenu(fedo, () => keepsAway(fedo, '.fd-sub', '.fd-mi > *, .fd-hint, .fd-mh, .fd-lv button', 6));
    await fedo.key('Escape');
    await fedo.key('Control+Shift+j');
    await eachSubmenu(fedo, () => keepsAway(fedo, '.fd-sub', '.fd-mi > *, .fd-hint, .fd-mh, .fd-lv button', 6));
  }));

  test(`in a narrow window a submenu is whole, and a click on its item stays with the item, in ${uiLang} (#171)`, withAssistant(uiLang, (_question, response) => { send(response, events('x')); }, async (fedo, service) => {
    const { page } = fedo;
    const items = page.locator('.fd-menu .fd-mi[aria-haspopup="menu"]');
    for (const width of [420, 600, 680]) {
      await fedo.app.evaluate(({ BrowserWindow }, w) => { BrowserWindow.getAllWindows()[0].setContentSize(w, 640); }, width);
      await until(() => page.evaluate((w) => innerWidth === w, width));
      for (const keys of ['Control+j', 'Control+Shift+j']) for (let i = 0; i < (keys === 'Control+j' ? 2 : 4); i++) {
        await fedo.key('Escape');
        await page.locator('.pane.active .ProseMirror > p').first().click({ clickCount: 3 });
        await fedo.key(keys);
        await page.locator('.fd-card.fd-menu').waitFor();
        const { x, y, width: wide, height } = await items.nth(i).boundingBox();
        // straight there: on a slow computer a rest on the item above opens its submenu, which lies over this one
        await page.mouse.move(x + wide / 2, y + height / 2);
        await page.locator('.fd-sub').waitFor();
        const inside = await page.locator('.fd-sub').evaluate((menu) => { const box = menu.getBoundingClientRect(); return Math.min(box.left, box.top, innerWidth - box.right, innerHeight - box.bottom); });
        assert.ok(inside >= 0, `${width} ${keys} ${i}: ${inside}`);
        await page.mouse.click(x + wide / 2, y + height / 2);
        await wait(60);
        assert.equal(await items.nth(i).evaluate((item) => item.classList.contains('on')), true, `${width} ${keys} ${i}`);
      }
    }
    assert.equal(service.asked.length, 0);
  }));

  test(`the update window, the translator and the character names keep their distance, in ${uiLang} (#167)`, async () => {
    const fedo = await Fedo.start({ files: { 'a.md': `${PARAGRAPH}\n` }, settings: { uiLang } });
    try {
      await fedo.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.send('update-state', { status: 'available', version: '10.12.10', current: '3.6.0' }); });
      await fedo.page.locator('#upd-pill').click();
      await keepsAway(fedo, '.upd-menu', '.btn', 14);
      await fedo.key('Escape');

      await fedo.answer('translate:text', () => ({ ok: true, text: 'A translation', src: 'fa', alts: [] }));
      await fedo.page.locator('.pane.active .ProseMirror > p').first().click({ clickCount: 3 });
      await fedo.key('Alt+t');
      await fedo.page.locator('.tr-out').waitFor();
      await keepsAway(fedo, '.tr-lg', '.nm, .cv', 8);
      await fedo.key('Escape');

      await fedo.key('Control+,');
      await fedo.page.locator('.pref-nav-row[data-id="ai"]').click();
      await fedo.page.locator('.pref-hero .pref-btn').first().click();
      await fedo.page.locator('.pref-characters').waitFor();
      await keepsAway(fedo, '.pref-characters', '.pref-character > span:last-child', 12);
      assert.deepEqual(fedo.errors, []);
    } finally { await fedo.quit(); }
  });
}
