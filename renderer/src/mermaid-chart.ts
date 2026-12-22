// Bar and line charts (xychart): round bars with a strong edge, dots on lines, guide lines, and axis labels that turn when they don't fit.
import { moveOf, num, shape } from './svg-tools.js';
import type { SheetColors } from './mermaid-theme.js';

const LABEL_GAP = 8;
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

export function polishChart(svg: SVGSVGElement, code: string, c: SheetColors, palette: string[]): void {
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

