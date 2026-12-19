// Editor wrapper: WYSIWYG (Milkdown Crepe) + source mode (CodeMirror)
import { Crepe } from '@milkdown/crepe';
import { autoPair, pairBackspace, pasteBehaviour, ltrIslands, changedBlocks } from './typing.js';
import { pmSearchPlugin, cmSearchExtension } from './search.js';
import { tableCellSchema, tableHeaderSchema } from '@milkdown/kit/preset/gfm';
import { syncHeadingIdPlugin } from '@milkdown/kit/preset/commonmark';
import { imageBlockSchema, imageBlockConfig } from '@milkdown/kit/component/image-block';
import { textColorPlugins } from './textcolor.js';
import { caretAfterTableDelete } from './table-selection.js';
import { tableToolsConfig } from './table-tools.js';
import { listOrderAfterUiEvents } from './list-order.js';
import { ICON, fa } from './ui.js';
import { slashMenuPlacement } from './slash-placement.js';
import { GOOGLE_ICON, TRANSLATE_ICON } from './translate.js';
import { t as tr } from './i18n.js';
import { splitFrontMatter, joinFrontMatter } from './front-matter.js';
import { frontMatterDocSchema, frontMatterView, docFrontMatter, setDocFrontMatter } from './front-matter-editor.js';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { EditorView as ProseView } from '@milkdown/kit/prose/view';
import { $prose, replaceAll, getHTML } from '@milkdown/kit/utils';
import {
  editorViewCtx, parserCtx, serializerCtx,
  ConfigReady, InitReady, SchemaReady, CommandsReady, KeymapReady, ParserReady, SerializerReady,
  EditorStateReady, PasteRulesReady, EditorViewReady,
} from '@milkdown/kit/core';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { closeHistory } from '@milkdown/kit/prose/history';
import { EditorView, keymap, drawSelection, highlightActiveLine, ViewPlugin, Decoration as CMDecoration } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { highlightSelectionMatches } from '@codemirror/search';
import { syntaxHighlighting, defaultHighlightStyle, HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

// Table cells with no alignment follow their text direction (right for Persian) instead of
// being forced to "left"; an alignment picked by the user is kept and written to the file.
const naturalAlign = (schema) => schema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, alignment: { default: null } },
    parseDOM: (base.parseDOM || []).map((rule) => ({
      ...rule,
      getAttrs: (dom) => ({ ...(rule.getAttrs ? rule.getAttrs(dom) : {}), alignment: dom.style.textAlign || null }),
    })),
    toDOM: (node) => {
      const out = base.toDOM(node);
      if (!node.attrs.alignment && out && out[1] && out[1].style) {
        const attrs = { ...out[1] };
        attrs.style = attrs.style.replace(/text-align:\s*\w+;?\s*/i, '').trim() || undefined;
        if (!attrs.style) delete attrs.style;
        return [out[0], attrs, ...out.slice(2)];
      }
      return out;
    },
  };
});

// Milkdown gives every startup stage 3 seconds and then rejects `create()`. Parsing and drawing a
// very large document (tens of thousands of blocks) takes longer than that, so the tab never opened.
// The limit only exists to catch a plugin that never finishes, so a generous one is safe.
for (const timer of [ConfigReady, InitReady, SchemaReady, CommandsReady, KeymapReady, ParserReady,
  SerializerReady, EditorStateReady, PasteRulesReady, EditorViewReady]) Object.assign(timer, { timeout: 5 * 60 * 1000 });

// Code blocks follow the app theme (colors come from CSS variables, so every theme works)
const codeTheme = EditorView.theme({
  '&': { color: 'var(--fg)', backgroundColor: 'transparent' },
  '.cm-content': { caretColor: 'var(--fg)', fontFamily: 'var(--font-code)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--fg)' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--fg) 5%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--fg)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--selection) !important' },
  '.cm-placeholder': { color: 'var(--muted)' },
});
const codeHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], color: 'var(--hl-keyword)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--hl-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--hl-number)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--hl-func)' },
  { tag: [t.typeName, t.className, t.tagName], color: 'var(--hl-type)' },
  { tag: [t.propertyName, t.attributeName], color: 'var(--hl-prop)' },
  { tag: [t.heading], color: 'var(--hl-keyword)', fontWeight: 'bold' },
  { tag: [t.link, t.url], color: 'var(--link)', textDecoration: 'underline' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: 'bold' },
]);
export const codeBlockTheme = [codeTheme, syntaxHighlighting(codeHighlight)];

// ---------- RTL: every block takes its direction from its first letter (code is ignored) ----------
// Blocks with no letters yet (an empty line) inherit the document's base direction.
const DIR_BLOCKS = new Set([
  'paragraph', 'heading', 'blockquote', 'bullet_list', 'ordered_list', 'list_item',
  'table', 'table_row', 'table_cell', 'table_header', 'table_header_row',
]);
export const PLAIN_LANGS = new Set(['', 'text', 'txt', 'plain', 'plaintext', 'plain text']);
const LTR_ONLY = new Set(['code_block', 'math_block', 'html', 'math_display']);
const RTL_RE = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LETTER_RE = /\p{L}/u;

// Any Persian/Arabic letter makes the block right-to-left; only all-Latin text is left-to-right.
export function dirOfText(text) {
  if (RTL_RE.test(text)) return 'rtl';
  return LETTER_RE.test(text) ? 'ltr' : null;
}
const KBD_SIDE_TEXT = /^(\/[^\p{L}]*)?$/u;
const dirCache = new WeakMap(); // ProseMirror nodes are immutable, so caching by identity is safe
function dirOfNode(node) {
  if (dirCache.has(node)) return dirCache.get(node);
  let d = null;
  if (LTR_ONLY.has(node.type.name)) d = null;
  else if (node.isTextblock) {
    let text = '', html = '';
    node.forEach((child) => {
      if (child.type.name === 'html') { html += ' ' + String(child.attrs.value || ''); return; }
      if (!child.isText) return;
      if (child.marks.some((m) => m.type.name === 'inlineCode' || m.type.name === 'code_inline')) return;
      text += child.text;
    });
    // a line that is only raw HTML follows the words inside the tags; HTML source itself is left-to-right
    d = dirOfText(text) || (html ? dirOfText(html.replace(/<[^>]*>/g, ' ')) || 'ltr' : null);
  } else {
    // a list or table is right-to-left as soon as any part of it is
    node.forEach((child) => {
      if (d === 'rtl') return;
      const c = dirOfNode(child);
      if (c) d = c;
    });
  }
  dirCache.set(node, d);
  return d;
}

// Undo goes back one typed word at a time: starting a new word closes the current history group.
const wordUndo = $prose(() => new Plugin({
  props: {
    handleTextInput(view, from, _to, text) {
      if (!text || /^\s/.test(text)) return false;
      const $p = view.state.doc.resolve(from);
      const before = $p.parent.textBetween(Math.max(0, $p.parentOffset - 1), $p.parentOffset, undefined, '\ufffc');
      if (before === '' || /\s/.test(before)) view.dispatch(closeHistory(view.state.tr));
      return false;
    },
  },
}));
const dirKey = new PluginKey('nv-dir');
const dirChunkKey = new PluginKey('nv-dir-chunk');
// A tab can force one side ('rtl' / 'ltr'). Lines keep the automatic direction (so words keep their order
// exactly as in «خودکار»); only their alignment moves to that side, and lists, quotes and tables start there.
// Building one decoration set for every block costs time that grows with the square of the block count, so
// a big file is decorated top-down in small slices after it opens, and an edit only redoes the blocks it touched.
const DIR_SLICE = 400; // top-level blocks per slice
const BIG_DOC = 3000; // top-level blocks
const dirPlugin = $prose(() => new Plugin({
  key: dirKey,
  state: {
    init: (_, state) => ({ force: null, ...dirStart(state.doc, null) }),
    apply: (tr, old) => {
      const m = tr.getMeta(dirKey);
      const force = m !== undefined ? m : old.force;
      if (force !== old.force) return { force, ...dirStart(tr.doc, force) };
      let { set, done } = old;
      if (tr.docChanged) {
        set = set.map(tr.mapping, tr.doc);
        done = tr.mapping.map(done, 1);
        for (const [from, to] of changedBlocks(tr)) {
          if (from >= done) continue; // not decorated yet: its slice is still to come
          const end = Math.min(to, done);
          set = set.remove(set.find(from, end, () => true).filter((d) => d.from >= from && d.to <= end)).add(tr.doc, dirDecos(tr.doc, from, end, force));
        }
      }
      if (tr.getMeta(dirChunkKey) && done < tr.doc.content.size) {
        const next = sliceEnd(tr.doc, done);
        set = set.add(tr.doc, dirDecos(tr.doc, done, next, force));
        done = next;
      }
      return set === old.set && done === old.done ? old : { force, set, done };
    },
  },
  props: { decorations: (state) => dirKey.getState(state).set },
  // the remaining slices, one per idle moment, so the window keeps answering while they are drawn
  view: (view) => {
    let timer = null;
    const step = () => {
      timer = null;
      if (view.isDestroyed) return;
      const st = dirKey.getState(view.state);
      if (st.done < view.state.doc.content.size) view.dispatch(view.state.tr.setMeta(dirChunkKey, true).setMeta('addToHistory', false));
    };
    const plan = () => {
      // very long documents: blocks far off screen skip layout (see .nv-big in style.css)
      view.dom.classList.toggle('nv-big', view.state.doc.childCount > BIG_DOC);
      if (timer || view.isDestroyed) return;
      if (dirKey.getState(view.state).done >= view.state.doc.content.size) return;
      timer = window.requestIdleCallback ? window.requestIdleCallback(step, { timeout: 60 }) : window.setTimeout(step);
    };
    plan();
    return { update: plan, destroy: () => { if (timer) (window.cancelIdleCallback || clearTimeout)(timer); } };
  },
}));
/** end position of the next slice of top-level blocks starting at pos */
function sliceEnd(doc, pos) {
  const i = doc.resolve(pos).index(0);
  let end = pos;
  for (let k = i; k < Math.min(doc.childCount, i + DIR_SLICE); k++) end += doc.child(k).nodeSize;
  return Math.max(end, Math.min(pos + 1, doc.content.size));
}
function dirStart(doc, force) {
  const done = sliceEnd(doc, 0);
  return { set: DecorationSet.create(doc, dirDecos(doc, 0, done, force)), done };
}
/** align: 'rtl' | 'ltr' forces one side, anything else = automatic (by each block's text) */
export function setForcedDir(crepe, align) {
  const force = align === 'rtl' || align === 'ltr' ? align : null;
  try {
    const view = getView(crepe);
    if (dirKey.getState(view.state).force === force) return;
    view.dispatch(view.state.tr.setMeta(dirKey, force).setMeta('addToHistory', false));
  } catch { /* editor not ready yet */ }
}
/** direction decorations for the blocks between from and to (top-level block boundaries) */
function dirDecos(doc, from, to, force) {
  const decos = [];
  doc.nodesBetween(from, to, (node, pos) => {
    const t = node.type.name;
    if (LTR_ONLY.has(t)) {
      // plain-text blocks (no language) wrap and follow their text; real code keeps LTR + scrolling
      const plain = t === 'code_block' && PLAIN_LANGS.has(String(node.attrs.language || '').toLowerCase());
      decos.push(Decoration.node(pos, pos + node.nodeSize, plain ? { dir: 'ltr', class: 'nv-code-text' } : { dir: 'ltr' }));
      return false;
    }
    if (DIR_BLOCKS.has(t)) {
      const d = force && !node.isTextblock ? force : dirOfNode(node);
      const attrs: { dir?: string; class?: string } = d ? { dir: d } : {};
      // a short paragraph that is entirely bold works as a sub-heading: give it heading spacing
      if (t === 'paragraph' && node.childCount && node.textContent.trim().length && node.textContent.length < 140) {
        let allBold = true;
        node.forEach((ch) => { if (!ch.isText || !ch.marks.some((m) => m.type.name === 'strong')) { if (!(ch.isText && !ch.text.trim())) allBold = false; } });
        if (allBold) attrs.class = 'nv-pseudo-h';
      }
      // an empty block, or one holding only the «/» command, has no letters to set its side: it starts where the
      // empty line's placeholder was (the keyboard language), so «/» or a new empty list or heading made on an
      // English keyboard doesn't jump to the right
      if (!d && KBD_SIDE_TEXT.test(node.textContent)) attrs.class = 'nv-kbd-line';
      if (attrs.dir || attrs.class) decos.push(Decoration.node(pos, pos + node.nodeSize, attrs));
    }
    return !node.isTextblock;
  });
  return decos;
}

// ---------- a click or a drag-selection never scrolls the page by itself ----------
let lastPointer = 0;
let pointerHeld = false;
const releasePointer = () => { if (pointerHeld) lastPointer = Date.now(); pointerHeld = false; };
// a mouseup outside the window may never arrive, so a key press or leaving the window also ends the drag
for (const type of ['mouseup', 'pointercancel', 'keydown']) document.addEventListener(type, releasePointer, true);
window.addEventListener('blur', releasePointer);
/**
 * Raw HTML that isn't a colour (e.g. «<h1 class="x">…</h1>») is a single atom node in the editor, so any
 * drag selected all of it (#36). It is drawn as its own small text field instead: part of it can be
 * selected and copied, and it can be edited; the change goes into the document on Enter, Esc or leaving it.
 */
class RawHtmlView {
  declare node: ProseNode;
  declare view: ProseView;
  declare getPos: () => number | undefined;
  declare dom: HTMLSpanElement;
  declare inner: HTMLSpanElement;

  constructor(node: ProseNode, view: ProseView, getPos: () => number | undefined) {
    this.node = node; this.view = view; this.getPos = getPos;
    this.dom = document.createElement('span');
    this.dom.className = 'nv-raw-html';
    this.dom.dataset.type = 'html';
    this.dom.contentEditable = 'false';
    this.inner = document.createElement('span');
    this.inner.className = 'nv-raw-html-t';
    this.inner.contentEditable = String(view.editable);
    this.inner.spellcheck = false;
    this.inner.dir = 'ltr';
    this.inner.textContent = node.attrs.value;
    this.dom.append(this.inner);
    this.inner.addEventListener('keydown', (e) => this.key(e));
    this.inner.addEventListener('blur', () => this.commit());
    // a paste inside the field is plain text: the field holds HTML source, not formatted content
    this.inner.addEventListener('paste', (e) => {
      e.preventDefault();
      const txt = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
      document.execCommand('insertText', false, txt.replace(/\r?\n/g, ' '));
    });
  }
  key(e) {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); this.leave(1); return; }
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
    const len = this.inner.textContent.length;
    const off = sel.anchorNode && this.inner.contains(sel.anchorNode) ? sel.anchorOffset : -1;
    if (e.key === 'ArrowRight' && off === len) { e.preventDefault(); this.leave(1); }
    else if (e.key === 'ArrowLeft' && off === 0) { e.preventDefault(); this.leave(-1); }
  }
  commit() {
    const pos = this.getPos();
    if (typeof pos !== 'number') return;
    const value = this.inner.textContent;
    const cur = this.view.state.doc.nodeAt(pos);
    if (!cur || cur.type !== this.node.type || cur.attrs.value === value) return;
    const tr = value.trim() ? this.view.state.tr.setNodeMarkup(pos, null, { ...cur.attrs, value }) : this.view.state.tr.delete(pos, pos + cur.nodeSize);
    this.view.dispatch(tr);
  }
  /** back into the text, after (1) or before (-1) the field */
  leave(side) {
    this.commit();
    const pos = this.getPos();
    if (typeof pos !== 'number') return;
    const cur = this.view.state.doc.nodeAt(pos);
    const at = side > 0 && cur ? pos + cur.nodeSize : pos;
    this.view.focus();
    try { this.view.dispatch(this.view.state.tr.setSelection(TextSelection.near(this.view.state.doc.resolve(at), side))); } catch { /* keep the selection */ }
  }
  update(node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.inner.contentEditable = String(this.view.editable);
    if (document.activeElement !== this.inner && this.inner.textContent !== node.attrs.value) this.inner.textContent = node.attrs.value;
    return true;
  }
  selectNode() { this.dom.classList.add('ProseMirror-selectednode'); }
  deselectNode() { this.dom.classList.remove('ProseMirror-selectednode'); }
  // everything inside the field (typing, selecting, copying) belongs to the field, not to the editor
  stopEvent(e) { return !!(e.target && this.inner.contains(e.target)) && !(e.type === 'dragstart'); }
  ignoreMutation() { return true; }
}
const rawHtmlView = $prose(() => new Plugin({
  key: new PluginKey('nv-raw-html'),
  props: { nodeViews: { html: (node, view, getPos) => new RawHtmlView(node, view, getPos) } },
}));

const noPointerScroll = $prose(() => new Plugin({
  key: new PluginKey('nv-no-pointer-scroll'),
  props: {
    handleDOMEvents: { mousedown: () => { lastPointer = Date.now(); pointerHeld = true; return false; } },
    // ProseMirror scrolls the caret into view after a selection change; skip that when the change
    // came from the mouse, also during a long drag-selection (it threw the page back to where the drag began)
    handleScrollToSelection: () => pointerHeld || Date.now() - lastPointer < 600,
  },
}));

// ---------- Backspace at the start of a heading ----------
// default: lowers the level (h2 → h1 gets bigger), then turns it into text. Instead:
// empty line above → remove that line; otherwise → heading becomes normal text in one step.
export function headingBackspace(view) {
  const { state } = view;
  const sel = state.selection;
  if (!sel.empty) return false;
  const $f = sel.$from;
  if ($f.parent.type.name !== 'heading' || $f.parentOffset !== 0) return false;
  const start = $f.before();
  const $start = state.doc.resolve(start);
  const prev = $start.nodeBefore;
  if (prev && prev.type.name === 'paragraph' && prev.content.size === 0) {
    view.dispatch(state.tr.delete(start - prev.nodeSize, start).scrollIntoView());
    return true;
  }
  if (!prev) return true; // first line of the document: nothing above to move into
  view.dispatch(state.tr.setBlockType(start, start + $f.parent.nodeSize, state.schema.nodes.paragraph));
  return true;
}

// ---------- mermaid preview (loaded lazily) ----------
// Mermaid sizes every label box for the font it is given, so it gets the document's own font (and waits
// for it to load); style.css keeps the editor's text styles (line height, wrapping…) out of the diagram.
let mermaidP = null;
let mermaidDark = false;
let mermaidSeq = 0;
const MMD_SIZE = 16;
export function setMermaidDark(d) {
  mermaidDark = d;
}
/** render one diagram with the current theme and document font; resolves to { svg } (also used by export) */
export async function mermaidSVG(id, content, dark = mermaidDark) {
  if (!mermaidP) mermaidP = import('mermaid').then((m) => m.default);
  const m = await mermaidP;
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim() || "'Vazirmatn', 'Segoe UI', sans-serif";
  await document.fonts.load(`${MMD_SIZE}px ${font}`, 'آب ab').catch(() => {});
  m.initialize({
    startOnLoad: false, theme: dark ? 'dark' : 'default', securityLevel: 'strict',
    fontFamily: font, themeVariables: { fontFamily: font, fontSize: MMD_SIZE + 'px' },
  });
  return m.render(id, content);
}
function renderMermaid(content, apply) {
  mermaidSVG('nv-mmd-' + ++mermaidSeq, content)
    .then(({ svg }) => apply(svg))
    .catch((e) => apply(`<pre class="nv-mmd-err">${String(e.message || e).replace(/</g, '&lt;')}</pre>`));
}
// mermaid blocks open showing only the diagram («ویرایش» brings the code back). Milkdown mounts a code block
// only near the screen and unmounts it again off screen, so this runs on every mount (its new «.tools» bar).
// A block mounted empty is one the user is writing: it keeps its code in view.
function mermaidPreviewOnly(root) {
  const done = new WeakSet();
  const fold = (block, tries = 0) => {
    if (!block.isConnected) return;
    const tools = block.querySelector(':scope > .tools');
    if (!tools) {
      // still the plain placeholder: the mount will come back here through the observer
      if (!block.querySelector(':scope > .milkdown-code-block-placeholder') && tries < 30) requestAnimationFrame(() => fold(block, tries + 1));
      return;
    }
    if (done.has(tools)) return;
    const lang = tools.querySelector('.language-button');
    const code = block.querySelector(':scope > .codemirror-host .cm-content');
    const btn = tools.querySelector('.preview-toggle-button');
    if (lang && (lang.firstChild?.textContent || '').trim().toLowerCase() !== 'mermaid') { done.add(tools); return; }
    if (code && !code.textContent.trim()) { done.add(tools); return; }
    if (!lang || !code || !btn) { if (tries < 30) requestAnimationFrame(() => fold(block, tries + 1)); return; }
    done.add(tools);
    if (!block.contains(document.activeElement) && !block.querySelector(':scope > .codemirror-host.hidden')) btn.click();
  };
  const scan = (n) => {
    if (n.nodeType !== 1) return;
    if (n.classList.contains('milkdown-code-block')) fold(n);
    else if (n.classList.contains('tools') && n.parentElement?.classList.contains('milkdown-code-block')) fold(n.parentElement);
    else if (n.firstElementChild) n.querySelectorAll('.milkdown-code-block').forEach((b) => fold(b));
  };
  scan(root);
  new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach(scan); }).observe(root, { childList: true, subtree: true });
}

const colorIcon = () => `<svg viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="15.5" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor" font-family="Vazirmatn, Segoe UI, sans-serif">${tr('color.glyph')}</text><rect x="5" y="18.5" width="14" height="3" rx="1.5" fill="var(--nv-last-color, #D93A3A)"/></svg>`;

// the slash menu («/») uses the same Iconly Light outlines as the rest of the app
function slashConfig() {
  return {
    placeholder: tr('editor.placeholder'),
    textGroup: {
      label: tr('editor.slash.text'), text: { label: tr('editor.slash.plainText'), icon: ICON.paragraph },
      h1: { label: tr('editor.heading', { n: fa(1) }), icon: ICON.h1 }, h2: { label: tr('editor.heading', { n: fa(2) }), icon: ICON.h2 },
      h3: { label: tr('editor.heading', { n: fa(3) }), icon: ICON.h3 }, h4: { label: tr('editor.heading', { n: fa(4) }), icon: ICON.h4 },
      h5: { label: tr('editor.heading', { n: fa(5) }), icon: ICON.h5 }, h6: { label: tr('editor.heading', { n: fa(6) }), icon: ICON.h6 },
      quote: { label: tr('editor.slash.quote'), icon: ICON.quote }, divider: { label: tr('editor.slash.divider'), icon: ICON.hr },
    },
    listGroup: {
      label: tr('editor.slash.list'),
      bulletList: { label: tr('editor.slash.bulletList'), icon: ICON.ul },
      orderedList: { label: tr('editor.slash.orderedList'), icon: ICON.ol },
      taskList: { label: tr('editor.slash.taskList'), icon: ICON.tickSquare },
    },
    advancedGroup: {
      label: tr('editor.slash.advanced'),
      image: { label: tr('editor.slash.image'), icon: ICON.image },
      codeBlock: { label: tr('editor.slash.codeBlock'), icon: ICON.code },
      table: { label: tr('editor.slash.table'), icon: ICON.table },
      math: { label: tr('editor.slash.math'), icon: ICON.formula },
    },
  };
}

// ---------- image blocks keep their alt text ----------
// Milkdown reads an image block's alt text as its size ratio and writes the ratio back as the alt text:
// `![808](a.jpg)` was drawn 808 times taller than the picture (the rest of the file vanished under it) and
// `![chart](a.png)` was saved as `![1.00](a.png)`. Here the alt text is kept as alt text; only a value that
// looks like a ratio Fedo itself saved (e.g. 0.75) is read as one.
const SAVED_RATIO = /^\d{1,2}\.\d{2}$/;
// the empty image block's card (patches/@milkdown+components): texts Crepe's own options don't cover
function imageCardLabels(ctx) {
  ctx.update(imageBlockConfig.key, (prev) => ({
    ...prev,
    nvLabels: {
      title: tr('editor.image.cardTitle'), hint: tr('editor.image.cardHint'), drop: tr('editor.image.cardDrop'),
      loading: tr('editor.image.cardLoading'), saved: tr('editor.image.cardSaved'), or: tr('editor.image.or'),
      remove: tr('editor.image.removeBlock'), bad: tr('editor.image.badUrl'),
    },
  }));
}
/** The card's ✕ button or Esc in its empty link field removes the empty image block. */
function removeImageBlockOn(root: HTMLElement, view: () => ProseView) {
  root.addEventListener('nv-image-remove', (e) => {
    const v = view();
    const blk = e.target instanceof Element ? e.target.closest('.milkdown-image-block') : null;
    if (!blk) return;
    let pos: number;
    try { pos = v.posAtDOM(blk, 0); } catch { return; }
    const $p = v.state.doc.resolve(pos);
    const at = $p.nodeAfter && $p.nodeAfter.type.name === 'image-block' ? pos : $p.before();
    const node = v.state.doc.nodeAt(at);
    if (!node || node.type.name !== 'image-block') return;
    const tr0 = v.state.tr.delete(at, at + node.nodeSize);
    v.dispatch(tr0.setSelection(TextSelection.near(tr0.doc.resolve(Math.max(0, at - 1)), -1)).scrollIntoView());
    v.focus();
  });
}
function keepImageAlt(ctx) {
  ctx.update(imageBlockSchema.key, (prev) => (c) => {
    const base = prev(c);
    return {
      ...base,
      attrs: { ...base.attrs, alt: { default: '', validate: 'string' } },
      parseDOM: [{
        ...base.parseDOM[0],
        getAttrs: (dom) => ({ ...base.parseDOM[0].getAttrs(dom), alt: dom.getAttribute('alt') || '' }),
      }],
      parseMarkdown: {
        match: base.parseMarkdown.match,
        runner: (state, node, type) => {
          const alt = String(node.alt || '').trim();
          const r = Number(alt);
          const isRatio = SAVED_RATIO.test(alt) && r >= 0.1 && r <= 10;
          state.addNode(type, { src: node.url, caption: node.title || '', ratio: isRatio ? r : 1, alt: isRatio ? '' : alt });
        },
      },
      toMarkdown: {
        match: base.toMarkdown.match,
        runner: (state, node) => {
          const { src, caption, alt } = node.attrs;
          const r = Number.parseFloat(node.attrs.ratio);
          // a resized picture without alt text keeps its size in Milkdown's format; alt text always wins
          const text = alt || (Number.isFinite(r) && Math.abs(r - 1) >= 0.005 ? r.toFixed(2) : '');
          state.openNode('paragraph');
          state.addNode('image', undefined, undefined, { title: caption, url: src, alt: text });
          state.closeNode();
        },
      },
    };
  });
}

/**
 * Create one editor for one tab.
 * hooks: { onChange(md), onSelection(), resolveImage(url), uploadImage(file) }
 */
export async function createEditor(root, markdownText, hooks) {
  const SLASH = slashConfig();
  const { frontMatter, body } = splitFrontMatter(markdownText);
  const crepe = new Crepe({
    root,
    defaultValue: body,
    features: { [Crepe.Feature.AI]: false, [Crepe.Feature.TopBar]: false },
    featureConfigs: {
      [Crepe.Feature.Placeholder]: { text: SLASH.placeholder, mode: 'block' },
      // the virtual cursor assumes left-to-right text and breaks arrow keys in Persian
      [Crepe.Feature.Cursor]: { virtual: false },
      [Crepe.Feature.BlockEdit]: {
        textGroup: SLASH.textGroup, listGroup: SLASH.listGroup, advancedGroup: SLASH.advancedGroup,
        slashMenu: slashMenuPlacement(),
        // the drag handle sits on the start side of the block: right for Persian, left for English
        blockHandle: {
          getPlacement: ({ active, blockDom }) => {
            const el = active.el;
            const side = getComputedStyle(el).direction === 'rtl' ? 'right' : 'left';
            if (active.node.type.name === 'heading') return side;
            const st = getComputedStyle(el);
            const h = el.getBoundingClientRect().height - (parseInt(st.paddingTop, 10) || 0) - (parseInt(st.paddingBottom, 10) || 0);
            let n = 0;
            active.node.descendants((x) => { n += x.childCount; });
            return n > 2 || blockDom.getBoundingClientRect().height < h ? `${side}-start` : side;
          },
        },
      },
      [Crepe.Feature.ImageBlock]: {
        onUpload: hooks.uploadImage,
        inlineOnUpload: hooks.uploadImage,
        blockOnUpload: hooks.uploadImage,
        proxyDomURL: hooks.resolveImage,
        inlineUploadButton: tr('editor.image.upload'),
        inlineUploadPlaceholderText: tr('editor.image.pasteUrl'),
        inlineConfirmButton: tr('common.accept'),
        blockImageIcon: ICON.image,
        blockUploadButton: tr('editor.image.pickFile'),
        blockUploadPlaceholderText: tr('editor.image.urlPlaceholder'),
        blockCaptionPlaceholderText: tr('editor.image.caption'),
        blockConfirmButton: tr('editor.image.add'),
      },
      [Crepe.Feature.CodeMirror]: {
        theme: codeBlockExtras,
        searchPlaceholder: tr('editor.code.searchLang'),
        noResultText: tr('editor.code.noResult'),
        copyText: tr('common.copy'),
        previewToggleText: (only) => (only ? tr('editor.code.edit') : tr('editor.code.hide')),
        previewLabel: tr('editor.code.preview'),
        renderPreview: (language, content, apply) => {
          if ((language || '').toLowerCase() !== 'mermaid' || !content.trim()) return null;
          renderMermaid(content, apply);
          return undefined;
        },
      },
      [Crepe.Feature.Latex]: { katexOptions: { throwOnError: false } },
      // selection toolbar: a colour button (with the last colour as a bar under it) right after the text styles
      [Crepe.Feature.Toolbar]: {
        boldLabel: tr('editor.toolbar.bold'), italicLabel: tr('editor.toolbar.italic'), strikethroughLabel: tr('editor.toolbar.strike'),
        codeLabel: tr('editor.toolbar.code'), linkLabel: tr('editor.toolbar.link'), latexLabel: tr('editor.toolbar.latex'),
        buildToolbar: (b) => {
          if (hooks.colorMenu) {
            b.getGroup('formatting').addItem('nv-color', {
              icon: colorIcon(), label: tr('editor.toolbar.color'),
              active: () => false,
              onRun: () => hooks.colorMenu(root.querySelector('.milkdown-toolbar[data-show="true"] [data-toolbar-item="nv-color"]')),
            });
          }
          if (hooks.translate) {
            // Google search and translate sit in the middle: after the text styles, before code / formula / link
            const web = b.addGroup('nv-web', tr('editor.toolbar.web'));
            // the assistant (icon only; its name is the tooltip) sits right before Google
            if (hooks.ai) {
              web.addItem('nv-ai', { icon: hooks.aiIcon(), label: hooks.aiName ? hooks.aiName() : tr('ai.defaultName'), shortcut: 'Ctrl+J', active: () => false,
                onRun: () => hooks.ai(root.querySelector('.milkdown-toolbar[data-show="true"] [data-toolbar-item="nv-ai"]')) });
            }
            // up to three of the user's own prompts, filled in from the settings (unused ones are hidden)
            if (hooks.promptSlot) {
              for (let i = 0; i < 3; i++) {
                web.addItem('nv-p' + i, { icon: '', label: '', active: () => false,
                  onRun: () => hooks.promptSlot.run(i) });
              }
            }
            web.addItem('nv-google', { icon: GOOGLE_ICON, label: tr('editor.toolbar.google'), active: () => false, onRun: () => hooks.googleSearch() })
              .addItem('nv-translate', {
                icon: TRANSLATE_ICON, label: tr('editor.toolbar.translate'), shortcut: 'Alt+T', active: () => false,
                onRun: () => hooks.translate(root.querySelector('.milkdown-toolbar[data-show="true"] [data-toolbar-item="nv-translate"]')),
              });
            const groups = b.build();
            if (hooks.promptSlot) {
              const w = groups.find((g) => g.key === 'nv-web');
              for (const it of w.items) { const m = /^nv-p(\d)$/.exec(it.key); if (m) hooks.promptSlot.register(+m[1], it); }
            }
            const at = groups.findIndex((g) => g.key === 'formatting');
            groups.splice(at + 1, 0, groups.pop());
          }
        },
      },
    },
  });
  crepe.editor.use(wordUndo).use(dirPlugin).use(caretAfterTableDelete).use(listOrderAfterUiEvents).use(autoPair).use(pairBackspace).use(pasteBehaviour).use(ltrIslands).use(pmSearchPlugin).use(noPointerScroll).use(rawHtmlView)
    .use(naturalAlign(tableCellSchema)).use(naturalAlign(tableHeaderSchema)).use(textColorPlugins);
  crepe.editor.use(frontMatterDocSchema).use(frontMatterView(root));
  for (const p of hooks.plugins || []) crepe.editor.use(p);
  crepe.editor.config(keepImageAlt);
  crepe.editor.config(imageCardLabels);
  crepe.editor.config(tableToolsConfig);
  // Milkdown stores an id on every heading with one edit per heading, which freezes big files on open;
  // Fedo does not use the stored ids (headings still get one when drawn, from their text)
  await crepe.editor.remove(syncHeadingIdPlugin);
  crepe.on((api) => {
    api.markdownUpdated((ctx, md) => {
      if (!quietEditors.has(crepe)) hooks.onChange(joinFrontMatter(docFrontMatter(ctx.get(editorViewCtx).state), md));
    });
    api.selectionUpdated(() => hooks.onSelection && hooks.onSelection());
  });
  await crepe.create();
  quietly(crepe, () => setDocFrontMatter(getView(crepe), frontMatter, false));
  mermaidPreviewOnly(root);
  removeImageBlockOn(root, () => getView(crepe));
  return crepe;
}

// editors whose own loading steps must not count as the user's changes
const quietEditors = new WeakSet<Crepe>();
function quietly(crepe: Crepe, run: () => void) {
  quietEditors.add(crepe);
  try { run(); } finally { quietEditors.delete(crepe); }
}

/** The whole file: front matter as it was read, then Milkdown's Markdown of the page */
export function documentMarkdown(crepe: Crepe): string {
  return joinFrontMatter(docFrontMatter(getView(crepe).state), crepe.getMarkdown());
}

export function getView(crepe) {
  return crepe.editor.ctx.get(editorViewCtx);
}

/** Markdown of part of the document: a range inside one paragraph (inline) or whole blocks */
export function markdownOf(crepe, from, to) {
  const view = getView(crepe);
  const { doc, schema } = view.state;
  const ser = crepe.editor.ctx.get(serializerCtx);
  const $a = doc.resolve(from);
  const $b = doc.resolve(to);
  let content;
  if ($a.parent === $b.parent && $a.parent.isTextblock) {
    content = schema.nodes.paragraph.create(null, doc.slice(from, to).content);
    return ser(schema.topNodeType.create(null, content)).trim();
  }
  content = doc.slice(from, to).content;
  try { return ser(schema.topNodeType.create(null, content)).trim(); } catch { return doc.textBetween(from, to, '\n\n', ' '); }
}
/** Markdown of one block node (from a parsed document) */
export function markdownOfNode(crepe, node) {
  const view = getView(crepe);
  const ser = crepe.editor.ctx.get(serializerCtx);
  return ser(view.state.schema.topNodeType.create(null, node)).trim();
}
/** a whole ProseMirror document → Markdown */
export function markdownOfDoc(crepe, doc) { return crepe.editor.ctx.get(serializerCtx)(doc).trim(); }
/** Markdown → a ProseMirror document (same schema as the editor) */
export function parseMarkdown(crepe, md) {
  return crepe.editor.ctx.get(parserCtx)(md);
}

/** Replace the whole file (front matter included) */
export function setMarkdown(crepe, md) {
  const { frontMatter, body } = splitFrontMatter(md);
  // with front matter, only the second step (setting it back on the new document) reports the change
  if (frontMatter) quietly(crepe, () => crepe.editor.action(replaceAll(body, true)));
  else crepe.editor.action(replaceAll(body, true));
  setDocFrontMatter(getView(crepe), frontMatter, false);
}

export function getEditorHTML(crepe) {
  return crepe.editor.action(getHTML());
}

export function headingsFromView(crepe) {
  const view = getView(crepe);
  const out = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') out.push({ level: node.attrs.level, text: node.textContent, pos, dom: view.nodeDOM(pos) });
    return node.type.name !== 'heading';
  });
  return out;
}

export function jumpTo(crepe, pos) {
  const view = getView(crepe);
  const tr = view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos + 1)));
  view.dispatch(tr.scrollIntoView());
  view.focus();
  const dom = view.nodeDOM(pos);
  if (dom && dom.scrollIntoView) dom.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

// ---------- source mode ----------
export const readOnlyComp = new Compartment();
const lineDirs = ViewPlugin.fromClass(class {
  declare decorations: import('@codemirror/view').DecorationSet;
  constructor(view) { this.decorations = this.build(view); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(view) {
    const out = [];
    for (const { from, to } of view.visibleRanges) {
      for (let pos = from; pos <= to;) {
        const line = view.state.doc.lineAt(pos);
        const d = dirOfText(line.text.replace(/`[^`]*`/g, ''));
        if (d) out.push(CMDecoration.line({ attributes: { dir: d } }).range(line.from));
        pos = line.to + 1;
      }
    }
    return CMDecoration.set(out);
  }
}, { decorations: (v) => v.decorations });
// Code blocks: a line is right-to-left when Persian letters outnumber Latin ones (a Persian prompt
// with a few English words reads RTL; real code with a Persian comment stays LTR).
const FA_LETTER = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const EN_LETTER = /[A-Za-z]/g;
const majorityDir = (text) => {
  const fa = (text.match(FA_LETTER) || []).length;
  const en = (text.match(EN_LETTER) || []).length;
  if (!fa && !en) return null;
  return fa > en ? 'rtl' : 'ltr';
};
const codeLineDirs = ViewPlugin.fromClass(class {
  declare decorations: import('@codemirror/view').DecorationSet;
  constructor(view) { this.decorations = this.build(view); }
  update(u) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(view) {
    const out = [];
    const block = majorityDir(view.state.doc.toString()) || 'ltr';
    for (const { from, to } of view.visibleRanges) {
      for (let pos = from; pos <= to;) {
        const line = view.state.doc.lineAt(pos);
        const d = majorityDir(line.text) || block;
        if (d === 'rtl' || block === 'rtl') out.push(CMDecoration.line({ attributes: { dir: d, class: 'nv-line-' + d } }).range(line.from));
        pos = line.to + 1;
      }
    }
    return CMDecoration.set(out);
  }
}, { decorations: (v) => v.decorations });
export const codeBlockExtras = [codeBlockTheme, EditorView.perLineTextDirection.of(true), codeLineDirs];

export function createSource(parent, md, onChange, onSelect) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: md,
      extensions: [
        history(),
        EditorState.transactionExtender.of((tr) => {
          if (!tr.isUserEvent('input.type') || !tr.docChanged) return null;
          let boundary = false;
          tr.changes.iterChanges((fromA, _toA, _fromB, _toB, ins) => {
            const txt = ins.toString();
            if (!txt || /^\s/.test(txt)) return;
            const prev = fromA > 0 ? tr.startState.doc.sliceString(fromA - 1, fromA) : '';
            if (prev === '' || /\s/.test(prev)) boundary = true;
          });
          return boundary ? { annotations: isolateHistory.of('before') } : null;
        }),
        drawSelection(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        EditorView.lineWrapping,
        EditorView.perLineTextDirection.of(true),
        markdown(),
        codeBlockTheme,
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange(u.state.doc.toString());
          if (u.selectionSet && onSelect) { const r = u.state.selection.main; onSelect(r.empty ? '' : u.state.sliceDoc(r.from, r.to)); }
        }),
        EditorView.contentAttributes.of({ spellcheck: 'true' }),
        lineDirs,
        cmSearchExtension,
        readOnlyComp.of(EditorState.readOnly.of(false)),
      ],
    }),
  });
  return view;
}
export { sourceHeadings } from './heading-nav.js';
