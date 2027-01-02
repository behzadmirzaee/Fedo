// The keys that jump between headings: a heading's number from the outline, and the arrows.
import { docHeadings, headingTop } from './document-headings.js';
import { HEADING_DIGIT_GAP_MS, headingAfterStep, headingDigitFromCode, headingIndexAt, headingIndexForParts, headingNumbers, headingStepFromKey, isHeadingDot, nextHeadingSequence } from './heading-nav.js';
import type { HeadingDigitSeq, HeadingSeqKey } from './heading-nav.js';
import { outlineModel } from './outline-model.js';
import type { Heading } from './outline-model.js';
import { HEADING_ROOM, readingLine } from './outline.js';
import type { Outline } from './outline.js';
import type { Tab } from './types.js';

/** focus is in the outline, so number keys jump even while the document is unlocked */
export function outlineFocused(): boolean {
  const side = document.querySelector('#side-outline');
  return !!side && side.contains(document.activeElement);
}

/**
 * @param isTyping whether a text field has the keys
 * @returns handles one key and says whether it was for the headings; with `arrows`, left and right count too
 */
export function createHeadingKeys(outline: Outline, isTyping: () => boolean): (e: KeyboardEvent, t: Tab, arrows: boolean) => boolean {
  /** digits of the heading number still being typed, such as 2.1 */
  let typed: HeadingDigitSeq | null = null;

  /** a menu, a dialog or a text field owns the keys */
  const keysAreTaken = (): boolean => isTyping() || !!document.querySelector('.menu, .popover, .fd-card, .ie-root');
  const currentIndex = (t: Tab, headings: readonly Heading[]): number =>
    outline.chosenIn(t, headings.length) ?? headingIndexAt(headings.map((h) => headingTop(t, h)), readingLine(t));
  function go(t: Tab, index: number): void {
    const headings = docHeadings(t);
    const h = headings[index];
    if (!h) return;
    const y = headingTop(t, h);
    if (y != null) t.pane.scrollTo({ top: Math.max(0, t.pane.scrollTop + y - HEADING_ROOM) });
    else if (t.mode !== 'source' && h.dom instanceof Element) h.dom.scrollIntoView({ block: 'start' });
    outline.choose(t, headings.length, index);
  }
  function press(e: KeyboardEvent, t: Tab, arrows: boolean): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || keysAreTaken()) return false;
    const digit = headingDigitFromCode(e.code);
    const dot = digit == null && isHeadingDot(e.code, e.key);
    if (digit == null && !dot) {
      if (!arrows) return false;
      const step = headingStepFromKey(e.key);
      if (step == null) return false;
      e.preventDefault();
      e.stopPropagation();
      typed = null;
      const headings = docHeadings(t);
      const target = headingAfterStep(currentIndex(t, headings), headings.length, step);
      if (target != null) go(t, target);
      return true;
    }
    e.preventDefault();
    e.stopPropagation();
    // a held key repeats; that is not another digit of 11 or 2.1
    if (e.repeat) return true;
    const key: HeadingSeqKey = digit == null ? { kind: 'dot' } : { kind: 'digit', digit };
    const seq = nextHeadingSequence(typed, key, Date.now(), HEADING_DIGIT_GAP_MS);
    if (seq == null) return true;
    typed = seq;
    const index = headingIndexForParts(headingNumbers(outlineModel(docHeadings(t)).map((h) => h.parent)), seq.parts);
    if (index != null) go(t, index);
    return true;
  }
  return press;
}
