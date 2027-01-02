// The search behind the find card: what is looked for and where, the counter, and the steps from match to match.
import type { DocumentHost } from './document-host.js';
import { getView } from './editor.js';
import { nextDocWithMatches, overallPosition, stepLeavesDoc } from './find-scope.js';
import { t as tr } from './i18n.js';
import { buildRegex, cmEngine, pmEngine } from './search.js';
import type { Tab } from './types.js';
import { el, fa } from './ui.js';

const $ = (selector: string): HTMLElement | null => document.querySelector<HTMLElement>(selector);
/** the card's two fields */
export const findField = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>('#find-q');
export const replaceField = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>('#find-r');
export const findOpen = (): boolean => !$('#findbar').hidden;

/** the searching side of the editor a document is shown in */
export const engineFor = (t: Tab | null | undefined): ReturnType<typeof pmEngine> | ReturnType<typeof cmEngine> | null => {
  if (!t) return null;
  return t.mode === 'source' && t.cm ? cmEngine(t.cm) : pmEngine(getView(t.crepe));
};
export const countOf = (t: Tab): number => { try { return engineFor(t).info().count; } catch { return 0; } };
export const countInText = (text: string, regex: RegExp): number =>
  (text.match(new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g')) || []).length;

export type FindScope = 'doc' | 'all';
export interface FindSearch {
  options: { matchCase: boolean; wholeWord: boolean };
  scope: FindScope;
  /** the document the card belongs to */
  owner: Tab | null;
  /** that document, or the one in front */
  target(): Tab | undefined;
  searchedTabs(): readonly Tab[];
  run(): void;
  step(dir: 1 | -1): void;
  updateCount(): void;
  /** In «all open documents», each tab shows how many matches it has. */
  paintBadges(): void;
}

export interface FindParts {
  activateTab: (id: Tab['id'], options?: { keepFocus?: boolean }) => void;
  focusEditor: (t: Tab) => void;
  showLockedToast: () => void;
}

export function createFindSearch(host: Pick<DocumentHost, 'tabs' | 'active'>, parts: Pick<FindParts, 'activateTab'>): FindSearch {
  const search: FindSearch = {
    options: { matchCase: false, wholeWord: false }, scope: 'doc', owner: null,
    target: () => search.owner || host.active(),
    searchedTabs, run: runFind, step: findStep, updateCount: updateFindCount, paintBadges: paintFindBadges,
  };

  function searchedTabs(): readonly Tab[] {
    return search.scope === 'all' ? host.tabs() : search.owner ? [search.owner] : [];
  }
  function updateFindCount(): void {
    const owner = search.target();
    const q = findField().value;
    const box = $('#find-count'), fld = $('#find-fld'), other = $('#find-other');
    other.hidden = true;
    let total = 0, pos = 0, capped = false;
    if (owner && q) {
      const info = engineFor(owner).info();
      capped = info.capped;
      if (search.scope === 'all') {
        const counts = host.tabs().map(countOf);
        total = counts.reduce((a, b) => a + b, 0);
        pos = overallPosition(counts, host.tabs().indexOf(owner), info.current);
      } else { total = info.count; pos = info.current + 1; }
    }
    box.textContent = !q ? '' : total ? (pos ? tr('find.countShort', { cur: fa(pos), total: fa(total), cap: capped ? '+' : '' }) : fa(total)) : tr('find.nothingFound');
    box.classList.toggle('none', !!q && !total);
    fld.classList.toggle('bad', !!q && !total);
    document.querySelectorAll('#findbar [id^="find-next"], #findbar [id^="find-prev"]').forEach((b) => b.classList.toggle('dis', !total));
    // nothing here but the same words are in other open documents: offer to look there
    const regex = q && !total && search.scope === 'doc' ? buildRegex({ text: q, ...search.options }) : null;
    if (regex) {
      const n = host.tabs().filter((t) => t !== owner).reduce((a, t) => a + countInText(t.md || '', regex), 0);
      if (n) { other.hidden = false; other.textContent = tr('find.otherDocs', { n: fa(n) }); }
    }
    paintFindBadges();
  }
  function paintFindBadges(): void {
    document.querySelectorAll('.tab .find-bd').forEach((n) => n.remove());
    if (!findOpen() || search.scope !== 'all' || !findField().value) return;
    for (const t of host.tabs()) {
      const n = countOf(t);
      if (!n) continue;
      document.querySelectorAll(`#tabs .tab[data-id="${t.id}"] .t-title, #vtabs-list .tab[data-id="${t.id}"] .t-title`)
        .forEach((title) => title.after(el('span', { class: 'find-bd' }, el('span', { 'data-ink': 'latin' }, fa(n)))));
    }
  }
  function runFind(): void {
    const t = host.active();
    if (!t || !findOpen()) return;
    if (!search.owner || !host.tabs().includes(search.owner)) search.owner = t;
    const regex = buildRegex({ text: findField().value, ...search.options });
    const searched = new Set(searchedTabs());
    for (const x of host.tabs()) {
      try {
        const e = engineFor(x);
        if (regex && searched.has(x)) e.setQuery(regex, x === search.owner); else e.clear();
      } catch {}
    }
    updateFindCount();
  }
  function findStep(dir: 1 | -1): void {
    const owner = search.target();
    const e = engineFor(owner);
    if (!e) return;
    if (!e.info().count && search.scope === 'doc') runFind();
    const { count, current } = e.info();
    if (search.scope === 'all' && stepLeavesDoc(count, current, dir)) {
      const counts = host.tabs().map(countOf);
      const next = nextDocWithMatches(counts, host.tabs().indexOf(owner), dir);
      if (next != null) {
        const t = host.tabs()[next];
        search.owner = t;
        parts.activateTab(t.id, { keepFocus: true });
        engineFor(t).goTo(dir > 0 ? 0 : -1);
        updateFindCount();
        return;
      }
    }
    e.step(dir);
    updateFindCount();
  }

  return search;
}
