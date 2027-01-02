// Typing helpers: auto-pairing, wrap-selection, paste behaviour
import { $prose } from '@milkdown/kit/utils';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { EditorState } from '@milkdown/kit/prose/state';
import { toggleMark } from '@milkdown/kit/prose/commands';
import { keymap } from '@milkdown/kit/prose/keymap';
import { rangesOf } from './pieces-selection.js';

/** switches set from Settings › نوشتن */
export const typingOpts = { autoPair: true, pasteLink: true, plainAfterPaste: true };

const PAIRS: Record<string, string> = { '"': '"', "'": "'", '(': ')', '[': ']', '{': '}', '«': '»', '“': '”' };
const CLOSERS = new Set(Object.values(PAIRS));
const SYMMETRIC = new Set(['"', "'"]);
const WORD = /[\p{L}\p{N}_]/u;
// typing one of these with text selected wraps it in a style instead of replacing it
const WRAP_MARKS: Record<string, string> = { '*': 'strong', _: 'emphasis', '~': 'strike_through', '`': 'inlineCode' };

function inCode(state: EditorState): boolean {
  const $f = state.selection.$from;
  if ($f.parent.type.spec.code) return true;
  const ic = state.schema.marks.inlineCode;
  return !!(ic && ic.isInSet(state.storedMarks || $f.marks()));
}
const charBefore = (state: EditorState, pos: number): string => (pos > state.selection.$from.start() ? state.doc.textBetween(pos - 1, pos, '\0', '\0') : '');
const charAfter = (state: EditorState, pos: number): string => (pos < state.selection.$from.end() ? state.doc.textBetween(pos, pos + 1, '\0', '\0') : '');

export const autoPair = $prose(() => new Plugin({
  key: new PluginKey('nv-autopair'),
  props: {
    handleTextInput(view, from, to, text) {
      const { state } = view;
      if (view.composing || text.length !== 1 || inCode(state)) return false;
      const sel = state.selection;

      // wrap a selection in a style: * bold, _ italic, ~ strikethrough, ` code
      const style = WRAP_MARKS[text];
      if (!sel.empty && style) {
        const mark = state.schema.marks[style];
        if (mark) return toggleMark(mark)(state, view.dispatch);
      }
      if (!typingOpts.autoPair) return false;
      // wrap a selection in a pair: (text) "text" «text»
      const closer = PAIRS[text];
      if (!sel.empty && closer && sel.ranges.length === 1) {
        const tr = state.tr.insertText(closer, to).insertText(text, from);
        tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1));
        view.dispatch(tr);
        return true;
      }
      if (!sel.empty) return false;

      const next = charAfter(state, from);
      // typing a closer that is already there just steps over it
      if (CLOSERS.has(text) && next === text) {
        view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from + 1)));
        return true;
      }
      if (!closer) return false;
      const prev = charBefore(state, from);
      // don't pair before a word, and don't pair quotes right after a letter (don't, "word")
      if (next && WORD.test(next)) return false;
      if (SYMMETRIC.has(text) && prev && WORD.test(prev)) return false;
      const tr = state.tr.insertText(text + closer, from, to);
      tr.setSelection(TextSelection.create(tr.doc, from + 1));
      view.dispatch(tr);
      return true;
    },
  },
}));

// Backspace between an empty pair removes both halves
export const pairBackspace = $prose(() => keymap({
  Backspace: (state, dispatch) => {
    const sel = state.selection;
    if (!typingOpts.autoPair || !sel.empty || inCode(state)) return false;
    const prev = charBefore(state, sel.from);
    const next = charAfter(state, sel.from);
    if (!prev || PAIRS[prev] !== next) return false;
    if (dispatch) dispatch(state.tr.delete(sel.from - 1, sel.from + 1));
    return true;
  },
}));

/** blocks an empty line cannot be joined to */
const NOT_JOINED = new Set(['hr', 'image-block', 'table']);

// Backspace in an empty line below a divider, a picture or a table takes the line away and selects that block (#253).
// Milkdown's own Backspace only selected the block, so the next one deleted it and left the line.
export const emptyLineBackspace = $prose(() => keymap({
  Backspace: (state, dispatch) => {
    const { $from, empty } = state.selection;
    if (!empty || $from.parent.type.name !== 'paragraph' || $from.parent.content.size) return false;
    const from = $from.before();
    const above = state.doc.resolve(from).nodeBefore;
    if (!above || !NOT_JOINED.has(above.type.name)) return false;
    if (dispatch) {
      const tr = state.tr.delete(from, $from.after());
      dispatch(tr.setSelection(NodeSelection.create(tr.doc, from - above.nodeSize)).scrollIntoView());
    }
    return true;
  },
}));

// After a paste, typing continues in plain style (Ctrl+B etc. turn styles back on)
const URL_RE = /^(https?:\/\/|mailto:|www\.)\S+$/i;
let justPasted = false;
export const pasteBehaviour = $prose(() => new Plugin({
  key: new PluginKey('nv-paste'),
  props: {
    // DOM handlers run before the editor's own paste handling, so this sees every paste
    handleDOMEvents: {
      paste(view, event) {
        // pasting a link onto selected text turns that text into a link
        const text = ((event.clipboardData && event.clipboardData.getData('text/plain')) || '').trim();
        const { state } = view;
        const link = state.schema.marks.link;
        // inline code can carry a link too (`[`code`](url)`); only a code block refuses it (#40)
        if (typingOpts.pasteLink && link && !state.selection.empty && URL_RE.test(text) && !state.selection.$from.parent.type.spec.code) {
          event.preventDefault();
          const href = /^www\./i.test(text) ? 'https://' + text : text;
          const ranges = rangesOf(state.selection);
          const to = ranges.at(-1)?.[1] ?? state.selection.to;
          const { tr } = state;
          for (const [from, end] of ranges) tr.addMark(from, end, link.create({ href }));
          // the selection must point into the changed document (tr.doc), not the old one: that threw and the link was never made (#40)
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, to)).setStoredMarks([]));
          return true;
        }
        if (!typingOpts.plainAfterPaste) return false;
        justPasted = true;
        setTimeout(() => { justPasted = false; }, 0);
        return false;
      },
    },
  },
  appendTransaction(trs, _old, state) {
    if (!justPasted || !trs.some((tr) => tr.docChanged)) return null;
    justPasted = false;
    if (!state.selection.empty) return null;
    return state.tr.setStoredMarks([]);
  },
}));
