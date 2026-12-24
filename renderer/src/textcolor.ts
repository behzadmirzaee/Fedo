// Built-in extension "text colour": a mark kept in the Markdown file as inline HTML,
//   <span style="color:#D93A3A;background:#FFF3B0">text</span>
// so the colour survives saving, shows in any Markdown viewer that renders HTML, and reaches HTML/PDF export.
// The mark is always part of the schema: turning the extension off only hides the colours and the tools,
// it never strips the spans from a file.
import { $markSchema, $remark, $command } from '@milkdown/kit/utils';
import { t } from './i18n.js';
import { rangesOf } from './pieces-selection.js';
import type { EditorState } from '@milkdown/kit/prose/state';
import type { Handle } from 'mdast-util-to-markdown';
import type { Parent, PhrasingContent } from 'mdast';

type ColorAttrs = { color?: string | null; bg?: string | null };

interface TextColorNode extends Parent, ColorAttrs {
  type: 'textColor';
  children: PhrasingContent[];
}

declare module 'mdast' {
  interface PhrasingContentMap { textColor: TextColorNode }
  interface RootContentMap { textColor: TextColorNode }
}

const swatch = (c: string, key: string) => ({ c, get name() { return t(key); } });
export const TEXT_COLORS = [
  swatch('#D93A3A', 'color.red'), swatch('#D9730D', 'color.orange'), swatch('#B7791F', 'color.darkYellow'), swatch('#2F9E5A', 'color.green'),
  swatch('#2F6FDD', 'color.blue'), swatch('#8E5BD9', 'color.purple'), swatch('#D6407F', 'color.pink'), swatch('#6E6E78', 'color.gray'),
];
export const BG_COLORS = [
  swatch('#FFF3B0', 'color.yellow'), swatch('#FFE6CC', 'color.orange'), swatch('#D6F5DF', 'color.green'),
  swatch('#DCEBFF', 'color.blue'), swatch('#FDE1EC', 'color.pink'), swatch('#ECECF0', 'color.gray'),
];

const HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;
const OPEN = /^<span\s+style\s*=\s*(["'])([^"']*)\1\s*>$/i;
const CLOSE = /^<\/span\s*>$/i;
const SPAN_ANY = /^<span[\s>]/i;

/** "color:#abc; background:#fff" → { color, bg } or null when the style holds anything else */
export function parseStyle(style: string): ColorAttrs | null {
  let color: string | null = null, bg: string | null = null;
  for (const part of style.split(';')) {
    if (!part.trim()) continue;
    const m = part.match(/^\s*(color|background|background-color)\s*:\s*(#[0-9a-f]{3,6})\s*$/i);
    const [, property, value] = m || [];
    if (!property || !value || !HEX.test(value)) return null;
    if (property.toLowerCase() === 'color') color = value.toUpperCase(); else bg = value.toUpperCase();
  }
  return color || bg ? { color, bg } : null;
}
export const styleOf = ({ color, bg }: ColorAttrs) => [color && `color:${color}`, bg && `background:${bg}`].filter(Boolean).join(';');

// ---- Markdown → tree: merge <span style="…"> … </span> (separate inline-HTML nodes) into one node ----
interface MarkdownNode extends ColorAttrs {
  type: string;
  value?: unknown;
  children?: MarkdownNode[];
}
function mergeSpans(node: MarkdownNode): void {
  if (!node.children) return;
  for (const c of node.children) mergeSpans(c);
  const kids = node.children;
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (k?.type !== 'html') continue;
    const style = String(k.value).match(OPEN)?.[2];
    const attrs = style === undefined ? null : parseStyle(style);
    if (!attrs) continue;
    let depth = 0, end = -1;
    for (let j = i + 1; j < kids.length; j++) {
      const kid = kids[j];
      const v = kid?.type === 'html' ? String(kid.value) : '';
      if (SPAN_ANY.test(v)) depth++;
      else if (CLOSE.test(v)) { if (!depth) { end = j; break; } depth--; }
    }
    if (end < 0) continue;
    const inner = kids.slice(i + 1, end);
    const merged = { type: 'textColor', color: attrs.color, bg: attrs.bg, children: inner };
    mergeSpans(merged);
    kids.splice(i, end - i + 1, merged);
  }
}

// ---- tree → Markdown: write the node back as a span ----
const textColorHandler: Handle = (node: TextColorNode, _parent, state, info) => {
  const tracker = state.createTracker(info);
  const open = `<span style="${styleOf(node)}">`;
  let value = tracker.move(open);
  value += tracker.move(state.containerPhrasing(node, { before: value, after: '<', ...tracker.current() }));
  value += tracker.move('</span>');
  return value;
};

export const textColorRemark = $remark('nvTextColor', () => function nvTextColor() {
  const data = this.data();
  (data.toMarkdownExtensions || (data.toMarkdownExtensions = [])).push({ handlers: { textColor: textColorHandler } });
  return (tree) => { mergeSpans(tree); };
});

const stringOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);
/** the mark's attributes, which ProseMirror leaves untyped */
const colorsOf = (attrs: Record<string, unknown>) => ({ color: stringOrNull(attrs.color), bg: stringOrNull(attrs.bg) });

export const textColorSchema = $markSchema('textColor', () => ({
  attrs: { color: { default: null }, bg: { default: null } },
  inclusive: false,
  parseDOM: [{
    tag: 'span[style]',
    getAttrs: (dom) => {
      const c = dom.style.color, b = dom.style.backgroundColor;
      if (!c && !b) return false;
      const hex = (v: string) => {
        if (!v) return null;
        if (v.startsWith('#')) return v.toUpperCase();
        const m = v.match(/\d+/g);
        return m && m.length >= 3 ? '#' + m.slice(0, 3).map((n: string) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase() : null;
      };
      // only colours from Fedo's own spans; pasted web pages keep their text but not their styling
      if (!dom.hasAttribute('data-nv-color')) return false;
      return { color: hex(c), bg: hex(b) };
    },
  }],
  // data-c / data-bg let dark themes show each palette colour's dark twin (the browser rewrites the style text)
  toDOM: (mark) => {
    const { color, bg } = colorsOf(mark.attrs);
    return ['span', { 'data-nv-color': '', class: 'nv-color' + (bg ? ' has-bg' : ''), 'data-c': color || undefined, 'data-bg': bg || undefined, style: styleOf({ color, bg }) }, 0];
  },
  parseMarkdown: {
    match: (node) => node.type === 'textColor',
    runner: (state, node, markType) => {
      state.openMark(markType, { color: node.color || null, bg: node.bg || null });
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === 'textColor',
    runner: (state, mark) => { state.withMark(mark, 'textColor', undefined, colorsOf(mark.attrs)); },
  },
}));

/**
 * Set or clear colours on the selection. attrs: { color?, bg? }; a key set to null removes that part,
 * a missing key keeps what is already there. { clear: true } removes both.
 */
export const setTextColorCommand = $command('NvSetTextColor', (ctx) => (attrs: ColorAttrs & { clear?: boolean } = {}) => (state, dispatch) => {
  const type = textColorSchema.type(ctx);
  if (state.selection.empty) return false;
  if (!dispatch) return true;
  const tr = state.tr;
  // walk the selection so every run keeps the half (text or background) that is not being changed
  for (const [from, to] of rangesOf(state.selection)) state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;
    const a = Math.max(from, pos), b = Math.min(to, pos + node.nodeSize);
    const cur = type.isInSet(node.marks);
    const kept = cur ? colorsOf(cur.attrs) : { color: null, bg: null };
    const next = attrs.clear ? { color: null, bg: null } : {
      color: 'color' in attrs ? attrs.color : kept.color,
      bg: 'bg' in attrs ? attrs.bg : kept.bg,
    };
    tr.removeMark(a, b, type);
    if (next.color || next.bg) tr.addMark(a, b, type.create(next));
  });
  dispatch(tr.scrollIntoView());
  return true;
});

/** colours on the selection (first text run), for the menu */
export function colorAt(state: EditorState): ColorAttrs {
  const { from, to } = state.selection;
  const found: ColorAttrs[] = [];
  state.doc.nodesBetween(from, Math.max(to, from + 1), (node) => {
    if (found.length || !node.isText) return;
    const m = node.marks.find((x) => x.type.name === 'textColor');
    found.push(m ? colorsOf(m.attrs) : { color: null, bg: null });
  });
  return found[0] || { color: null, bg: null };
}

export const textColorPlugins = [textColorRemark, textColorSchema, setTextColorCommand].flat();
