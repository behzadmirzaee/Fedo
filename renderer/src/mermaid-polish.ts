// Finishing touches Mermaid has no options for, made on the drawn SVG: chart bars with a round top and a
// strong edge, dots on lines, guide lines, axis labels that turn when they don't fit, and mixed
// Persian/English labels in the right order. Anything it doesn't recognise is left as Mermaid drew it.
import type { SheetColors } from './mermaid-theme.js';

const NS = 'http://www.w3.org/2000/svg';
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
// letters and marks of the Arabic script need no help; anything else (Latin, digits, «», brackets) can land on the wrong side
const NOT_PERSIAN_LETTER = /[^\s\u200C\u0600-\u06FF]/;
const RLI = '\u2067', PDI = '\u2069';

function shape(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === 'number' ? String(Math.round(v * 100) / 100) : v);
  return e;
}
const num = (e: Element, name: string): number => Number(e.getAttribute(name)) || 0;

/** Persian labels with Latin letters, digits or quotes in them read right to left, as the same line does in the document. */
export function orderMixedText(svg: SVGSVGElement): void {
  const walker = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue ?? '';
    if (n.parentElement?.closest('style, title, desc') || !RTL.test(text) || !NOT_PERSIAN_LETTER.test(text)) continue;
    n.nodeValue = RLI + text + PDI;
  }
}

const moveOf = (text: Element): { x: number; y: number } | null => {
  const m = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/.exec(text.getAttribute('transform') ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};

const BAR_SHARE = 0.64;
const MAX_RADIUS = 20;

function roundBar(rect: Element, horizontal: boolean, zero: number | null): void {
  const color = rect.getAttribute('fill') ?? 'currentColor';
  const full = { x: num(rect, 'x'), y: num(rect, 'y'), w: num(rect, 'width'), h: num(rect, 'height') };
  // Mermaid lets bars run a little past the zero line, down to the axis frame (which is not drawn here)
  if (zero !== null && horizontal) { full.w += full.x - zero; full.x = zero; }
  if (zero !== null && !horizontal) full.h = zero - full.y;
  const thick = (horizontal ? full.h : full.w) * BAR_SHARE;
  const len = horizontal ? full.w : full.h;
  if (!(len > 0 && thick > 0)) return; // also a missing value, which Mermaid draws as NaN
  const r = Math.min(thick * 0.34, MAX_RADIUS, len);
  const cap = Math.min(thick * 0.1 + 1, 5, len);
  // drawn as an upright bar around its own origin (0,0 = middle of the base), then turned for a horizontal chart
  const l = -thick / 2, e = thick / 2, top = -len;
  const p = (...v: number[]): string => v.map((x) => Math.round(x * 100) / 100).join(',');
  const place = horizontal ? `translate(${p(full.x, full.y + full.h / 2)}) rotate(90)` : `translate(${p(full.x + full.w / 2, full.y + full.h)})`;
  const g = shape('g', { transform: place, class: 'nv-bar' });
  g.append(
    shape('path', { d: `M${p(l, 0)} V${top + r} Q${p(l, top)} ${p(l + r, top)} H${e - r} Q${p(e, top)} ${p(e, top + r)} V0 Z`, fill: color, 'fill-opacity': 0.22 }),
    shape('path', { d: `M${p(l, top + r)} Q${p(l, top)} ${p(l + r, top)} H${e - r} Q${p(e, top)} ${p(e, top + r)} Q${p(e, top + cap)} ${p(e - r, top + cap)} H${l + r} Q${p(l, top + cap)} ${p(l, top + r)} Z`, fill: color }),
  );
  rect.replaceWith(g);
}

function dotLine(path: Element, ring: string): void {
  const points = [...(path.getAttribute('d') ?? '').matchAll(/[ML]\s*([-\d.]+)[ ,]([-\d.]+)/g)];
  const color = path.getAttribute('stroke') ?? 'currentColor';
  path.setAttribute('stroke-width', '2.6');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('stroke-linecap', 'round');
  path.after(...points.map((m) => shape('circle', { cx: Number(m[1]), cy: Number(m[2]), r: 4.6, fill: color, stroke: ring, 'stroke-width': 2.4 })));
}

const MAX_VALUE_LABELS = 6;
const NICE = new Set([1, 2, 5]);
/** every how many value labels to keep: at most six of them, on round numbers when possible */
export function labelStep(count: number, unit: number): number {
  let step = 1;
  while (Math.floor((count - 1) / step) + 1 > MAX_VALUE_LABELS) step++;
  for (let s = step; s < step + 4 && s < count; s++) {
    const v = Math.abs(unit * s);
    if (v > 0 && NICE.has(Math.round(v / 10 ** Math.floor(Math.log10(v) + 1e-9) * 1e6) / 1e6)) return s;
  }
  return step;
}

/** faint guide lines at a few round values in place of the axis frame and its many ticks */
function guideLines(svg: SVGSVGElement, axis: Element, horizontal: boolean, color: string): void {
  const plot = svg.querySelector('.plot');
  const labels = [...axis.querySelectorAll('.label text')];
  const ticks = [...axis.querySelectorAll('.ticks path')];
  const line = /M\s*([-\d.]+)[ ,]([-\d.]+)\s*L\s*([-\d.]+)[ ,]([-\d.]+)/;
  const across = svg.querySelector(horizontal ? '.left-axis' : '.bottom-axis')?.querySelector('.axis-line path, .axisl-line path');
  const span = line.exec(across?.getAttribute('d') ?? '');
  if (!plot || !span || labels.length < 2 || labels.length !== ticks.length) return;
  const value = (e: Element | undefined): number => Number((e?.textContent ?? '').replace(/,/g, ''));
  const unit = value(labels[1]) - value(labels[0]);
  const step = labelStep(labels.length, unit);
  const zeroFirst = Math.abs(value(labels[0])) <= Math.abs(value(labels[labels.length - 1]));
  const guides = shape('g', { class: 'nv-guides' });
  labels.forEach((label, i) => {
    const fromZero = zeroFirst ? i : labels.length - 1 - i;
    if (fromZero % step) { label.remove(); return; }
    const at = line.exec(ticks[i]?.getAttribute('d') ?? '');
    if (!at) return;
    const ends = horizontal ? { x1: Number(at[1]), x2: Number(at[1]), y1: Number(span[2]), y2: Number(span[4]) } : { x1: Number(span[1]), x2: Number(span[3]), y1: Number(at[2]), y2: Number(at[2]) };
    guides.append(shape('line', { ...ends, stroke: color, 'stroke-width': 1 }));
  });
  plot.before(guides);
  svg.querySelectorAll('.axis-line, .axisl-line, .ticks').forEach((e) => { e.remove(); });
}

const TURN = 40;
const LABEL_GAP = 8;
/** when two neighbouring labels would touch, all of them turn and the chart grows by the room they need */
function fitLabels(svg: SVGSVGElement, axis: Element): void {
  const labels = [...axis.querySelectorAll<SVGTextElement>('.label text')];
  const spots = labels.map((t) => ({ t, at: moveOf(t), w: t.getBBox().width, h: t.getBBox().height }));
  const touches = spots.some((s, i) => {
    const next = spots[i + 1];
    return !!next?.at && !!s.at && Math.abs(next.at.x - s.at.x) < (s.w + next.w) / 2 + LABEL_GAP;
  });
  if (!touches) return;
  const rad = TURN * Math.PI / 180;
  let drop = 0, left = 0;
  for (const s of spots) {
    if (!s.at) continue;
    s.t.setAttribute('text-anchor', 'end');
    s.t.setAttribute('dominant-baseline', 'middle');
    s.t.setAttribute('transform', `translate(${String(s.at.x + 5)}, ${String(s.at.y + 5)}) rotate(-${String(TURN)})`);
    drop = Math.max(drop, s.w * Math.sin(rad) + s.h * 0.5 + 5 - s.h);
    left = Math.max(left, s.w * Math.cos(rad) - s.at.x);
  }
  const title = axis.querySelector('.title text');
  const at = title && moveOf(title);
  if (at) title.setAttribute('transform', `translate(${String(at.x)}, ${String(at.y + drop)})`);
  const box = svg.viewBox.baseVal;
  const grow = Math.max(0, left + 4);
  const size = { x: box.x - grow, w: box.width + grow, h: box.height + Math.max(0, drop) };
  svg.setAttribute('viewBox', [size.x, box.y, size.w, size.h].map((v) => Math.round(v)).join(' '));
  svg.style.maxWidth = `${String(Math.round(size.w))}px`;
}

/** bars and lines each start from the first colour: one bar series with one line share the theme's accent */
function pairColors(svg: SVGSVGElement, palette: string[]): void {
  const swap = (shapes: string, attr: 'fill' | 'stroke', legend: string): void => {
    const next = new Map<string, string>();
    svg.querySelectorAll(shapes).forEach((plot, i) => {
      const old = plot.firstElementChild?.getAttribute(attr) ?? '';
      const color = palette[i % palette.length];
      if (color) next.set(old, color);
    });
    svg.querySelectorAll(`${shapes} > *, ${legend}`).forEach((e) => {
      const color = next.get(e.getAttribute(attr) ?? '');
      if (color) e.setAttribute(attr, color);
    });
  };
  swap('.plot [class^="bar-plot"]', 'fill', '.legend .markers rect');
  swap('.plot [class^="line-plot"]', 'stroke', '.legend .markers path');
}

/** where the value axis has its zero, when the axis starts there */
function zeroLine(axis: Element | null, horizontal: boolean): number | null {
  const ticks = [...(axis?.querySelectorAll('.ticks path') ?? [])];
  const at = [...(axis?.querySelectorAll('.label text') ?? [])].findIndex((t) => Number(t.textContent) === 0);
  const m = /M\s*([-\d.]+)[ ,]([-\d.]+)/.exec(ticks[at]?.getAttribute('d') ?? '');
  return m ? Number(horizontal ? m[1] : m[2]) : null;
}

function polishChart(svg: SVGSVGElement, code: string, c: SheetColors, palette: string[]): void {
  const horizontal = /^\s*xychart(-beta)?\s+horizontal/m.test(code);
  const values = svg.querySelector(horizontal ? '.top-axis, .bottom-axis' : '.left-axis');
  const zero = zeroLine(values, horizontal);
  pairColors(svg, palette);
  svg.querySelectorAll('.plot [class^="bar-plot"] rect').forEach((r) => { roundBar(r, horizontal, zero); });
  svg.querySelectorAll('.plot [class^="line-plot"] path').forEach((l) => { dotLine(l, c.panel); });
  const names = svg.querySelector('.bottom-axis');
  if (!horizontal && names) fitLabels(svg, names);
  if (values) guideLines(svg, values, horizontal, `color-mix(in srgb, ${c.fg} 10%, transparent)`);
}

/** Sankey takes its colours from a fixed list: swap them, in order of appearance, for the theme's */
function recolorSankey(svg: SVGSVGElement, palette: string[], c: SheetColors): void {
  const map = new Map<string, string>();
  svg.querySelectorAll('.node rect').forEach((r) => {
    const old = r.getAttribute('fill') ?? '';
    const next = map.get(old) ?? palette[map.size % palette.length] ?? c.accent;
    map.set(old, next);
    r.setAttribute('fill', next);
  });
  svg.querySelectorAll('linearGradient stop').forEach((s) => {
    const next = map.get(s.getAttribute('stop-color') ?? '');
    if (next) s.setAttribute('stop-color', next);
  });
  svg.querySelectorAll('.node-labels text').forEach((t) => { t.setAttribute('fill', c.fg); });
  svg.querySelectorAll<SVGGElement>('.link').forEach((l) => { l.style.mixBlendMode = 'normal'; });
}

/** Gantt: pale date lines, and only the dates that have room */
function calmDates(svg: SVGSVGElement, c: SheetColors): void {
  let end = -Infinity;
  svg.querySelectorAll('.grid .tick').forEach((tick) => {
    const line = tick.querySelector('line');
    line?.setAttribute('stroke', `color-mix(in srgb, ${c.fg} 14%, transparent)`);
    const label = tick.querySelector('text');
    const at = moveOf(tick);
    if (!label || !at) return;
    const half = label.getBBox().width / 2;
    if (at.x - half < end + LABEL_GAP) label.remove();
    else end = at.x + half;
  });
}

const EDGE = 8;
/** these leave wide empty margins, which only make their small text smaller */
function trimMargins(svg: SVGSVGElement): void {
  const b = svg.getBBox();
  if (!b.width || !b.height) return;
  svg.setAttribute('viewBox', [b.x - EDGE, b.y - EDGE, b.width + EDGE * 2, b.height + EDGE * 2].map((v) => Math.round(v)).join(' '));
  svg.removeAttribute('height');
  svg.style.maxWidth = `${String(Math.round(b.width + EDGE * 2))}px`;
}

const ARCHITECTURE_BLUE = '#087ebf';
function recolorArchitecture(svg: SVGSVGElement, accent: string): void {
  svg.querySelectorAll<SVGElement>('[style*="fill"], [fill]').forEach((e) => {
    if ((e.getAttribute('fill') ?? '').toLowerCase() === ARCHITECTURE_BLUE) e.setAttribute('fill', accent);
    const style = e.getAttribute('style');
    if (style?.toLowerCase().includes(ARCHITECTURE_BLUE)) e.setAttribute('style', style.replace(new RegExp(ARCHITECTURE_BLUE, 'gi'), accent));
  });
}

/** Works on the string Mermaid returned; the SVG is on the page only while its labels are measured. */
export function polishMermaid(markup: string, code: string, c: SheetColors, palette: string[]): string {
  const host = document.createElement('div');
  host.className = 'nv-mmd-measure';
  host.setAttribute('aria-hidden', 'true');
  host.innerHTML = markup;
  const svg = host.querySelector('svg');
  if (!svg) return markup;
  document.body.append(host);
  try {
    orderMixedText(svg);
    const type = svg.getAttribute('aria-roledescription') ?? '';
    if (type === 'xychart') polishChart(svg, code, c, palette);
    else if (type === 'sankey') recolorSankey(svg, palette, c);
    else if (type === 'architecture') recolorArchitecture(svg, c.accent);
    else if (type === 'gantt') calmDates(svg, c);
    else if (type === 'timeline' || type === 'journey') trimMargins(svg);
    return host.innerHTML;
  } catch (e) {
    console.warn('mermaid polish', e);
    return markup;
  } finally {
    host.remove();
  }
}
