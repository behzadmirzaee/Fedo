import type { TabId } from './ids.js';
import type { SplitState, Tab } from './types.js';

/** Which of two chosen tabs keeps its place, and on which side the other one joins it. */
export function placePair(first: Tab, second: Tab, activeId: TabId | null, split: SplitState | null): { stay: Tab; join: Tab; side: 'left' | 'right' } {
  const [stay, join] = second.id === activeId ? [second, first] : [first, second];
  // the active document may already sit on the second side of another pair: it stays on that side
  const onSecondSide = stay.id === activeId && split?.b === stay.id;
  return { stay, join, side: onSecondSide ? 'right' : 'left' };
}
