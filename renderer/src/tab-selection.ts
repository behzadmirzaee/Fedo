// Several tabs selected with Ctrl / Shift + click.
import type { TabId } from './ids.js';
import type { Tab } from './types.js';

interface SelectionHost {
  tabs: () => readonly Tab[];
  active: () => Tab | undefined;
  /** the tab bar has to be drawn again */
  changed: () => void;
}

export interface TabSelection {
  isTabSelected(t: Tab): boolean;
  severalSelected(): boolean;
  /** in the order of the tab bar; empty while nothing is selected */
  selectedTabs(): Tab[];
  selectClick(t: Tab, e: Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>): void;
  clearTabSel(): void;
  /** clears it without drawing the tab bar: the caller does that */
  forgetTabSel(): void;
  dropClosedFromSel(): void;
}

export function createTabSelection({ tabs, active, changed }: SelectionHost): TabSelection {
  const tabSel = new Set<TabId>(); // a selection counts from two tabs up
  const severalSelected = (): boolean => tabSel.size > 1;
  const isTabSelected = (t: Tab): boolean => severalSelected() && tabSel.has(t.id);
  const selectedTabs = (): Tab[] => (severalSelected() ? tabs().filter((t) => tabSel.has(t.id)) : []);
  const forgetTabSel = (): void => { tabSel.clear(); };
  function clearTabSel(): void { if (tabSel.size) { tabSel.clear(); changed(); } }
  function selectClick(t: Tab, e: Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>): void {
    const a = active();
    if (e.shiftKey && a) {
      // everything between the active tab and this one; Ctrl+Shift adds the range to what was selected
      const i = tabs().indexOf(a), j = tabs().indexOf(t);
      if (!(e.ctrlKey || e.metaKey)) tabSel.clear();
      for (const x of tabs().slice(Math.min(i, j), Math.max(i, j) + 1)) tabSel.add(x.id);
    } else {
      if (!tabSel.size && a) tabSel.add(a.id);
      // the active tab stays selected: it is the document on screen
      if (tabSel.has(t.id) && t.id !== a?.id) tabSel.delete(t.id); else tabSel.add(t.id);
    }
    if (tabSel.size < 2) tabSel.clear();
    changed();
  }
  function dropClosedFromSel(): void {
    for (const id of [...tabSel]) if (!tabs().some((t) => t.id === id)) tabSel.delete(id);
    if (tabSel.size < 2) tabSel.clear();
  }
  return { isTabSelected, severalSelected, selectedTabs, selectClick, clearTabSel, forgetTabSel, dropClosedFromSel };
}
