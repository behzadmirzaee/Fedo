// ProseMirror takes the mouse selection over from the browser, and with it goes the browser's own scrolling at
// the edges of the page (#158). The page is moved here, and the editor gets the same pointer again.
import type { Selection } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import { dragSpeed } from './drag-speed.js';

interface Page { view: EditorView; pane: HTMLElement }
interface Drag extends Page {
  before: Selection;
  pressed: number;
  x: number;
  y: number;
  /** where the page was left; it keeps the parts of a pixel that scrollTop drops */
  top: number;
  time: number | null;
  frame: number;
}

/** after a pause in drawing the page goes on from where it was, without a jump */
const LONGEST_FRAME = 100;

const within = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** the pointer as the editor should see it: on the nearest line in sight, also when it is past the edge or in the margin */
function movePointer({ view, pane, x, y }: Drag): void {
  const text = view.dom.getBoundingClientRect(), page = pane.getBoundingClientRect();
  const clientX = within(x, text.left + 1, text.right - 1);
  const clientY = within(y, Math.max(text.top, page.top) + 1, Math.min(text.bottom, page.bottom) - 1);
  const target = document.elementFromPoint(clientX, clientY) ?? view.dom;
  target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true, view: window, clientX, clientY, buttons: 1 }));
}

/** `find` gives the document a press landed in */
export function installDragScroll(find: (target: Element) => Page | null): void {
  let drag: Drag | null = null;

  const stop = (): void => {
    if (drag) cancelAnimationFrame(drag.frame);
    drag = null;
  };
  const step = (now: number): void => {
    if (!drag) return;
    const { view, pane } = drag;
    drag.frame = 0;
    const speed = dragSpeed(drag.y, drag.pressed, pane.getBoundingClientRect());
    const { selection } = view.state;
    // resizing a picture and the like is no selecting: the selection stays as it was before the press
    if (!speed || selection.empty || selection.eq(drag.before)) { drag.time = null; return; }
    const passed = drag.time === null ? 0 : Math.min(LONGEST_FRAME, now - drag.time);
    const end = pane.scrollHeight - pane.clientHeight;
    const movedByOthers = drag.time !== null && Math.abs(pane.scrollTop - drag.top) > 1; // in a table the browser scrolls by itself
    if (drag.time === null || movedByOthers) drag.top = pane.scrollTop;
    else pane.scrollTop = drag.top = within(drag.top + speed * passed / 1000, 0, end);
    drag.time = now;
    movePointer(drag);
    if (speed > 0 ? drag.top < end : drag.top > 0) drag.frame = requestAnimationFrame(step);
    else drag.time = null;
  };

  document.addEventListener('mousedown', (e) => {
    stop();
    if (e.button !== 0 || !(e.target instanceof Element) || !e.target.closest('.milkdown .ProseMirror') || e.target.closest('.cm-editor')) return;
    const page = find(e.target);
    if (page) drag = { ...page, before: page.view.state.selection, pressed: e.clientY, x: e.clientX, y: e.clientY, top: 0, time: null, frame: 0 };
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (!drag || !e.isTrusted) return;
    if (!(e.buttons & 1)) { stop(); return; }
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.frame) drag.frame = requestAnimationFrame(step);
  }, true);
  for (const type of ['mouseup', 'dragstart', 'blur']) window.addEventListener(type, stop, true);
}
