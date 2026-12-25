// Find & replace that works on the document itself (never the UI), with exact character matching.
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { Node } from '@milkdown/kit/prose/model';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { StateField, StateEffect } from '@codemirror/state';
import { EditorView, Decoration as CMDeco } from '@codemirror/view';
import type { FixRule } from './quick-fixes.js';
import { HIDDEN_PART, changeInWords } from './text-fixes.js';

const MAX_MATCHES = 20000;
const DIGIT_OF = (d) => { const c = d.charCodeAt(0); return c >= 0x06F0 ? c - 0x06F0 : c >= 0x0660 ? c - 0x0660 : c - 48; };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** spec: { text, matchCase, wholeWord } → RegExp or null */
export function buildRegex(spec) {
  if (!spec || !spec.text) return null;
  // a digit matches all its forms: «5» finds «۵» and «٥», and the other way round
  let src = escapeRe(spec.text).replace(/[0-9۰-۹٠-٩]/g, (d) => {
    const n = DIGIT_OF(d);
    return `[${n}${String.fromCharCode(0x06F0 + n)}${String.fromCharCode(0x0660 + n)}]`;
  });
  if (spec.wholeWord) src = `(?<![\\p{L}\\p{N}\\p{M}_‌])${src}(?![\\p{L}\\p{N}\\p{M}_‌])`;
  try { return new RegExp(src, 'gu' + (spec.matchCase ? '' : 'i')); } catch { return null; }
}

function scan(text, regex, base, out) {
  regex.lastIndex = 0;
  let m;
  while ((m = regex.exec(text)) && out.length < MAX_MATCHES) {
    if (!m[0].length) { regex.lastIndex++; continue; }
    out.push({ from: base + m.index, to: base + m.index + m[0].length });
  }
}

// ---------------------------------------------------------------- ProseMirror (live editing)
// Each textblock's text is rebuilt with one placeholder per non-text inline node, so string
// offsets map 1:1 to document positions.
function pmMatches(doc, regex) {
  const out = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return out.length < MAX_MATCHES;
    let text = '';
    node.forEach((ch) => { text += ch.isText ? ch.text : HIDDEN_PART.repeat(ch.nodeSize); });
    scan(text, regex, pos + 1, out);
    return false;
  });
  return out;
}

const pmKey = new PluginKey('nv-search');
export const pmSearchPlugin = $prose(() => new Plugin({
  key: pmKey,
  state: {
    init: () => ({ regex: null, matches: [], current: -1 }),
    apply(tr, s, _old, state) {
      const meta = tr.getMeta(pmKey);
      let next = s;
      if (meta) next = { ...s, ...meta };
      if (next.regex && (tr.docChanged || (meta && 'regex' in meta))) {
        next = { ...next, matches: pmMatches(state.doc, next.regex) };
        if (next.current >= next.matches.length) next.current = next.matches.length - 1;
      }
      if (!next.regex && s.matches.length) next = { ...next, matches: [], current: -1 };
      return next;
    },
  },
  props: {
    decorations(state) {
      const s = pmKey.getState(state);
      if (!s.matches.length) return null;
      return DecorationSet.create(state.doc, s.matches.map((m, i) =>
        Decoration.inline(m.from, m.to, { class: i === s.current ? 'nv-find nv-find-cur' : 'nv-find' })));
    },
  },
}));

export function pmEngine(view) {
  const st = () => pmKey.getState(view.state);
  const setMeta = (meta, extra?) => {
    let tr = view.state.tr.setMeta(pmKey, meta);
    if (extra) tr = extra(tr);
    view.dispatch(tr);
  };
  const select = (i) => {
    const m = st().matches[i];
    setMeta({ current: i }, m ? (tr) => tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView() : null);
    if (m) {
      // keep the hit comfortably inside the window, not glued to the edge
      requestAnimationFrame(() => {
        const dom = view.dom.querySelector('.nv-find-cur');
        if (dom) dom.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
    }
  };
  return {
    /** pick: also select the match nearest the caret (false for documents searched in the background) */
    setQuery(regex, pick = true) {
      setMeta({ regex, current: -1 });
      const ms = st().matches;
      if (!ms.length || !pick) return;
      const from = view.state.selection.from;
      const i = ms.findIndex((m) => m.from >= from);
      select(i < 0 ? 0 : i);
    },
    clear() { if (st().regex) setMeta({ regex: null, current: -1 }); },
    info() { const s = st(); return { count: s.matches.length, current: s.current, capped: s.matches.length >= MAX_MATCHES }; },
    step(dir) {
      const s = st();
      if (!s.matches.length) return;
      const n = s.matches.length;
      select(s.current < 0 ? (dir > 0 ? 0 : n - 1) : (s.current + dir + n) % n);
    },
    /** select match i (-1 = the last one) */
    goTo(i) {
      const n = st().matches.length;
      if (n) select(i < 0 ? n - 1 : Math.min(i, n - 1));
    },
    replaceCurrent(rep) {
      const s = st();
      const m = s.matches[s.current];
      if (!m) return false;
      const tr = view.state.tr;
      if (rep) tr.insertText(rep, m.from, m.to); else tr.delete(m.from, m.to);
      view.dispatch(tr);
      const ms = st().matches;
      const after = m.from + rep.length;
      const i = ms.findIndex((x) => x.from >= after);
      if (ms.length) select(i < 0 ? 0 : i); else setMeta({ current: -1 });
      return true;
    },
    replaceAll(rep) {
      const ms = st().matches;
      if (!ms.length) return 0;
      const tr = view.state.tr;
      for (let i = ms.length - 1; i >= 0; i--) {
        if (rep) tr.insertText(rep, ms[i].from, ms[i].to); else tr.delete(ms[i].from, ms[i].to);
      }
      view.dispatch(tr);
      return ms.length;
    },
  };
}

/** Every place a ready-made fix would change. Text inside code, inline code and links is never touched. */
export function pmCollectEdits(view, rule: FixRule) {
  const edits = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    let blockText = '', block = '';
    const isOpen = (ch: Node): boolean => ch.isText && !ch.marks.some((mk) => /code|link/i.test(mk.type.name));
    node.forEach((ch) => {
      if (ch.isText) blockText += ch.text;
      block += isOpen(ch) ? ch.text : HIDDEN_PART.repeat(ch.nodeSize);
    });
    if (rule.when && !rule.when(blockText)) return false;
    node.forEach((ch, offset) => {
      if (!isOpen(ch)) return;
      rule.regex.lastIndex = 0;
      let m;
      while ((m = rule.regex.exec(ch.text))) {
        if (!m[0].length) { rule.regex.lastIndex++; continue; }
        const rep = rule.replace(m, { block, at: offset + m.index });
        if (rep == null || rep === m[0]) continue;
        const from = pos + 1 + offset + m.index;
        edits.push({ from, to: from + m[0].length, text: rep });
      }
    });
    return false;
  });
  return edits;
}
/** the first few different changes, with the words around them */
export function pmSamples(view, edits, most = 3) {
  const samples = new Map();
  for (const { from, to, text } of edits) {
    const $from = view.state.doc.resolve(from);
    const inBlock = $from.parent.textBetween(0, $from.parent.content.size, null, HIDDEN_PART);
    const at = $from.parentOffset;
    const change = changeInWords(inBlock, at, at + to - from, text);
    samples.set(change.from, change);
    if (samples.size === most) break;
  }
  return [...samples.values()];
}
export function pmApplyEdits(view, edits) {
  const tr = view.state.tr;
  for (let i = edits.length - 1; i >= 0; i--) {
    const e = edits[i];
    if (e.text) tr.insertText(e.text, e.from, e.to); else tr.delete(e.from, e.to);
  }
  view.dispatch(tr);
}

// ---------------------------------------------------------------- CodeMirror (source mode)
interface CmSearch {
  regex: RegExp | null;
  matches: { from: number; to: number }[];
  current: number;
}
const setCm = StateEffect.define<Partial<CmSearch>>();
const cmField = StateField.define<CmSearch>({
  create: () => ({ regex: null, matches: [], current: -1 }),
  update(s, tr) {
    let next = s;
    for (const e of tr.effects) if (e.is(setCm)) next = { ...next, ...e.value };
    if (next.regex && (tr.docChanged || tr.effects.some((e) => e.is(setCm) && 'regex' in e.value))) {
      const out = [];
      scan(tr.state.doc.toString(), next.regex, 0, out);
      next = { ...next, matches: out };
      if (next.current >= out.length) next.current = out.length - 1;
    }
    if (!next.regex && s.matches.length) next = { ...next, matches: [], current: -1 };
    return next;
  },
  provide: (f) => EditorView.decorations.from(f, (s) => {
    if (!s.matches.length) return CMDeco.none;
    return CMDeco.set(s.matches.map((m, i) => CMDeco.mark({ class: i === s.current ? 'nv-find nv-find-cur' : 'nv-find' }).range(m.from, m.to)));
  }),
});
export const cmSearchExtension = cmField;

export function cmEngine(view) {
  const st = () => view.state.field(cmField);
  const select = (i) => {
    const m = st().matches[i];
    view.dispatch({
      effects: [setCm.of({ current: i }), ...(m ? [EditorView.scrollIntoView(m.from, { y: 'center' })] : [])],
      selection: m ? { anchor: m.from, head: m.to } : undefined,
    });
  };
  return {
    setQuery(regex, pick = true) {
      view.dispatch({ effects: setCm.of({ regex, current: -1 }) });
      const ms = st().matches;
      if (!ms.length || !pick) return;
      const from = view.state.selection.main.from;
      const i = ms.findIndex((m) => m.from >= from);
      select(i < 0 ? 0 : i);
    },
    clear() { if (st().regex) view.dispatch({ effects: setCm.of({ regex: null, current: -1 }) }); },
    info() { const s = st(); return { count: s.matches.length, current: s.current, capped: s.matches.length >= MAX_MATCHES }; },
    step(dir) {
      const s = st();
      if (!s.matches.length) return;
      const n = s.matches.length;
      select(s.current < 0 ? (dir > 0 ? 0 : n - 1) : (s.current + dir + n) % n);
    },
    /** select match i (-1 = the last one) */
    goTo(i) {
      const n = st().matches.length;
      if (n) select(i < 0 ? n - 1 : Math.min(i, n - 1));
    },
    replaceCurrent(rep) {
      const s = st();
      const m = s.matches[s.current];
      if (!m) return false;
      view.dispatch({ changes: { from: m.from, to: m.to, insert: rep } });
      const ms = st().matches;
      const after = m.from + rep.length;
      const i = ms.findIndex((x) => x.from >= after);
      if (ms.length) select(i < 0 ? 0 : i);
      return true;
    },
    replaceAll(rep) {
      const ms = st().matches;
      if (!ms.length) return 0;
      view.dispatch({ changes: ms.map((m) => ({ from: m.from, to: m.to, insert: rep })) });
      return ms.length;
    },
  };
}
