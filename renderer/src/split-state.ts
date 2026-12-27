// Which two documents are side by side.
import type { TabId } from './ids.js';
import type { SplitState, Tab } from './types.js';

interface SplitTabs {
  tabs: () => readonly Tab[];
  activeId: () => TabId | null;
  /** the same tabs, in this order */
  orderTabs: (list: readonly Tab[]) => void;
}
/** `a` is the document on the right, `b` the one on the left */
export type SplitSide = 'a' | 'b';

export interface SplitPair {
  splitPair(): SplitState | null;
  setPair(pair: SplitState | null): void;
  tabById(id: TabId | null | undefined): Tab | undefined;
  sideTab(side: SplitSide): Tab | undefined;
  /** the tab is one of a complete pair */
  inSplit(t: Tab | undefined): boolean;
  /** the active document is on one of the two sides */
  pairActive(): boolean;
  /** the document beside this one */
  mateOf(t: Tab): Tab | undefined;
  /** the two documents of the pair stay next to each other in the tab bar, in the same group */
  normalizeSplit(): void;
}

export function createSplitPair({ tabs, activeId, orderTabs }: SplitTabs): SplitPair {
  let split: SplitState | null = null;
  const tabById = (id: TabId | null | undefined): Tab | undefined => tabs().find((t) => t.id === id);
  const sideTab = (side: SplitSide): Tab | undefined => tabById(split?.[side]);
  const isSide = (id: TabId | null): boolean => !!split && (id === split.a || id === split.b);
  function normalizeSplit(): void {
    if (!split) return;
    const a = sideTab('a'), b = sideTab('b');
    if (!a || (split.b != null && !b)) { split = null; return; }
    if (!b) return;
    b.groupId = a.groupId;
    if (tabs().indexOf(b) === tabs().indexOf(a) + 1) return;
    const list = tabs().filter((t) => t !== b);
    list.splice(list.indexOf(a) + 1, 0, b);
    orderTabs(list);
  }
  return {
    splitPair: () => split,
    setPair: (pair) => { split = pair; },
    tabById, sideTab, normalizeSplit,
    inSplit: (t) => !!t && split?.b != null && isSide(t.id),
    // no active document (null) is not the side still being chosen (null too)
    pairActive: () => activeId() != null && isSide(activeId()),
    mateOf: (t) => (split && isSide(t.id) ? tabById(t.id === split.a ? split.b : split.a) : undefined),
  };
}
