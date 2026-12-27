// What a document is called on the page: its file, the name it was given, or its first words.
import { t as tr } from './i18n.js';
import { inkOf } from './label-ink.js';
import { markedName } from './marked-text.js';
import { nameFromText } from './name-from-text.js';
import { dirOfText } from './text-direction.js';
import type { Tab } from './types.js';
import { basename, fa } from './ui.js';

/** while typing goes on, the tab keeps its width */
const NAME_PAUSE = 700;

export function tabTitle(t: Tab): string {
  if (t.path) return basename(t.path);
  if (t.title || t.textName) return t.title || t.textName;
  return t.untitledN === 1 ? tr('doc.untitled') : tr('doc.untitledN', { n: fa(t.untitledN) });
}

/** only the words change: drawing the tabs again would end a drag or a rename */
function paintTabName(t: Tab): void {
  const title = tabTitle(t);
  for (const node of document.querySelectorAll<HTMLElement>(`.tab[data-id="${t.id}"]`)) {
    const label = node.querySelector<HTMLElement>('.t-title');
    if (!label) continue;
    node.title = title;
    label.textContent = markedName(title);
    label.dir = dirOfText(title) ?? 'auto';
    label.dataset.ink = inkOf(title) ?? '';
  }
}

/** after a change of the text: once typing pauses, the tab gets the name the text gives now */
export function nameFollowsText(t: Tab, painted: () => void): void {
  if (t.path) return;
  clearTimeout(t.nameTimer);
  t.nameTimer = window.setTimeout(() => {
    const name = nameFromText(t.md);
    if (name === t.textName) return;
    t.textName = name;
    if (t.path || t.title) return;
    paintTabName(t);
    painted();
  }, NAME_PAUSE);
}
