// A click on an empty place takes the selection away (#256). In the margin beside the text the caret also lands in the
// nearest line; the editor does not see that click itself, as the margin is outside it.
import { Selection, TextSelection } from '@milkdown/kit/prose/state';
import type { EditorState } from '@milkdown/kit/prose/state';
import type { ResolvedPos } from '@milkdown/kit/prose/model';
import { CellSelection } from '@milkdown/kit/prose/tables';
import type { EditorView } from '@milkdown/kit/prose/view';
import { codeBlockAt } from './code-block.js';
import { closestFrom } from './dom.js';

/** the editor that holds an element, if any */
type FindEditor = (node: Node) => { view: EditorView } | null;

const MARGIN = '.pane, .wysiwyg, .milkdown';
const AROUND_PAGE = '#sidebar, #vtabs, #statusbar, .st-mini';
const NOT_BLANK = 'button, a, input, textarea, select, label, [role="separator"], .tab, .tgroup, .vgroup, .chip, .tree-item';
const CODE_BLOCK = '.milkdown-code-block';
/** the pointer may tremble this much during a click */
const STILL = 4;
/** a place on the very edge of a box belongs to what is beside it */
const INSET = 2;

const clamp = (value: number, from: number, to: number): number => Math.max(from, Math.min(value, Math.max(from, to)));
const isCode = ($pos: ResolvedPos): boolean => !!$pos.parent.type.spec.code;

/** the nearest place in ordinary text on one side; code has a caret of its own */
function textBeside(state: EditorState, pos: number, side: -1 | 1): Selection | null {
  let found = Selection.findFrom(state.doc.resolve(pos), side, true);
  while (found && isCode(found.$from)) {
    found = Selection.findFrom(state.doc.resolve(side < 0 ? found.$from.before() : found.$from.after()), side, true);
  }
  return found;
}

/** how far the line of a caret is from a height on the screen */
function distance(view: EditorView, { from }: Selection, y: number): number {
  const { top, bottom } = view.coordsAtPos(from);
  return Math.max(top - y, y - bottom, 0);
}

function caretNear(view: EditorView, x: number, y: number): Selection | null {
  const box = view.dom.getBoundingClientRect();
  const hit = view.posAtCoords({ left: clamp(x, box.left + INSET, box.right - INSET), top: clamp(y, box.top + INSET, box.bottom - INSET) });
  if (!hit) return null;
  const $hit = view.state.doc.resolve(hit.pos);
  if ($hit.parent.inlineContent && !isCode($hit)) return TextSelection.create(view.state.doc, hit.pos);
  const [above, below] = [textBeside(view.state, hit.pos, -1), textBeside(view.state, hit.pos, 1)];
  if (!above || !below) return above ?? below;
  return distance(view, above, y) <= distance(view, below, y) ? above : below;
}

/** puts the caret in the code at this height; a drawn formula or diagram stays closed */
function caretInCode(view: EditorView, x: number, y: number): boolean {
  const beside = [...view.dom.querySelectorAll(CODE_BLOCK)].find((block) => {
    const { top, bottom } = block.getBoundingClientRect();
    return y >= top && y <= bottom;
  });
  return !!beside && !!codeBlockAt(beside)?.caretAt(x, y);
}

/** a caret where the selection ends, in the same cell when cells are selected */
function collapsed(state: EditorState): Selection | null {
  const { selection } = state;
  if (selection instanceof TextSelection) return selection.empty || isCode(selection.$head) ? null : TextSelection.create(state.doc, selection.head);
  if (selection instanceof CellSelection) return textBeside(state, selection.$headCell.pos + 1, 1);
  // the text of one cell is selected as a whole
  if (selection.$from.nodeAfter?.isTextblock && !selection.$from.nodeAfter.type.spec.code) return textBeside(state, selection.from, 1);
  return textBeside(state, selection.from, -1) ?? textBeside(state, selection.to, 1);
}

function select(view: EditorView, selection: Selection | null): void {
  if (selection && !selection.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(selection));
}

/** code keeps a selection of its own, which stayed painted after a click elsewhere */
function collapseCode(except: Element | null): void {
  for (const block of document.querySelectorAll(`.pane ${CODE_BLOCK}`)) {
    if (block !== except) codeBlockAt(block)?.collapseSelection();
  }
}

function clickInMargin(view: EditorView, { clientX: x, clientY: y }: MouseEvent): void {
  if (caretInCode(view, x, y)) return;
  select(view, caretNear(view, x, y));
  view.focus();
}

export function installBlankClicks(editorAround: FindEditor): void {
  const visibleEditors = (): EditorView[] => [...document.querySelectorAll('.pane')]
    .flatMap((pane) => editorAround(pane)?.view ?? []).filter((view) => view.editable && view.dom.getClientRects().length > 0);

  const clicked = (press: MouseEvent): void => {
    const { target } = press;
    if (!(target instanceof Element) || !target.isConnected) return;
    const inText = target.closest('.pane .ProseMirror'), around = target.closest(AROUND_PAGE);
    const isBlank = !!around && !closestFrom(target, NOT_BLANK);
    const isMargin = target.matches(MARGIN);
    if (!inText && !isBlank && !isMargin) return;
    const views = visibleEditors();
    collapseCode(target.closest(CODE_BLOCK));
    if (isBlank) for (const view of views) select(view, collapsed(view.state));
    // below the last line the press has already made a new line there
    if (!isMargin || press.defaultPrevented) return;
    const view = views.find((one) => target.contains(one.dom));
    if (view) clickInMargin(view, press);
  };

  let press: MouseEvent | null = null;
  document.addEventListener('mousedown', (e) => { press = e.button === 0 && !e.shiftKey ? e : null; }, true);
  // on a scroll bar no click follows the press
  document.addEventListener('click', (e) => {
    const from = press;
    press = null;
    if (!from || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > STILL) return;
    clicked(from);
  }, true);
}
