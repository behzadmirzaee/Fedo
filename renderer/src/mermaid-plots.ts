// Diagrams that show amounts, dates or positions: pie, gantt, git graph, quadrants, radar, sankey, treemap.
import { mix } from './contrast.js';
import { moveOf, num, setBox, shape } from './svg-tools.js';
import type { SheetColors } from './mermaid-theme.js';

const at = (palette: string[], i: number, c: SheetColors): string => palette[i % palette.length] ?? c.accent;

const HOLE = 98;
const MIN_SHARE = 4;
/** a ring instead of a full disc; slices too thin for their number leave it to the legend */
export function softPie(svg: SVGSVGElement, c: SheetColors): void {
  const g = svg.querySelector('.pieOuterCircle')?.parentElement;
  const slices = [...svg.querySelectorAll('.pieCircle')];
  slices[slices.length - 1]?.after(shape('circle', { cx: 0, cy: 0, r: HOLE, style: `fill: ${c.panel}; stroke: none` }));
  if (!g) return;
  svg.querySelectorAll('text.slice').forEach((t) => { if (parseFloat(t.textContent) < MIN_SHARE) t.remove(); });
  svg.querySelectorAll('.legend').forEach((l) => {
    const box = l.querySelector('rect'), text = l.querySelector('text');
    for (const [k, v] of [['width', 12], ['height', 12], ['x', 3], ['y', 3], ['rx', 4]] as const) box?.setAttribute(k, String(v));
    if (text) text.textContent = text.textContent.replace(/\s*\[([^\]]*)\]$/, ' \u200F·\u200F $1');
  });
}

const LABEL_GAP = 8;
const TITLE_COLUMN = 72;
/** pale date lines, only the dates that have room, and «today» behind the bars */
export function softGantt(svg: SVGSVGElement, c: SheetColors): void {
  let end = -Infinity;
  svg.querySelectorAll('.grid .tick').forEach((tick) => {
    tick.querySelector('line')?.setAttribute('stroke', mix(c.fg, 9, c.panel));
    const label = tick.querySelector('text');
    const place = moveOf(tick);
    if (!label || !place) return;
    const half = label.getBBox().width / 2;
    if (place.x - half < end + LABEL_GAP) label.remove();
    else end = place.x + half;
  });
  // long section names push the chart aside instead of running under its bars
  const titles = [...svg.querySelectorAll<SVGTextElement>('.sectionTitle')];
  const over = Math.max(0, ...titles.map((t) => t.getBBox().width)) - TITLE_COLUMN;
  if (over > 0) {
    titles.forEach((t) => { [t, ...t.querySelectorAll('tspan')].forEach((e) => { e.setAttribute('x', String(num(e, 'x') - over)); }); });
    const v = svg.viewBox.baseVal;
    setBox(svg, v.x - over, v.y, v.width + over, v.height);
  }
  const first = svg.querySelector('rect.task');
  const today = svg.querySelector('g.today');
  const line = today?.querySelector('line');
  if (first && today && line) {
    first.before(today);
    const top = num(line, 'y1') + 16;
    line.setAttribute('y1', String(top));
    line.setAttribute('y2', String(num(line, 'y2') - 25));
    today.append(shape('circle', { cx: num(line, 'x1'), cy: top, r: 4, class: 'nv-today' }));
  }
}

/** thin branches, small ringed commits, names on soft tags */
export function softGit(svg: SVGSVGElement, c: SheetColors, palette: string[]): void {
  const numberOf = (e: Element, name: string): number => Number(new RegExp(`${name}(\\d+)`).exec(e.getAttribute('class') ?? '')?.[1] ?? 0);
  svg.querySelectorAll('.branchLabelBkg').forEach((r) => {
    r.setAttribute('rx', '12');
    r.setAttribute('style', `fill: ${mix(at(palette, numberOf(r, 'label'), c), 18, c.panel)}`);
  });
  svg.querySelectorAll('.branchLabel .label').forEach((l) => {
    const color = mix(at(palette, numberOf(l, 'branch-label'), c), 75, c.fg);
    l.querySelectorAll('text').forEach((t) => { t.setAttribute('style', `fill: ${color}`); });
  });
  svg.querySelectorAll('circle.commit').forEach((dot) => {
    const merge = dot.classList.contains('commit-merge');
    dot.setAttribute('r', merge ? '3' : '7');
  });
  svg.querySelectorAll('.commit-label-bkg').forEach((r) => { r.remove(); });
  const b = svg.getBBox();
  setBox(svg, b.x - 10, b.y - 10, b.width + 20, b.height + 20);
}

/** four soft tiles with their names in the corner, so a name never sits on a point */
export function softQuadrant(svg: SVGSVGElement, c: SheetColors): void {
  svg.querySelector('.border')?.remove();
  svg.querySelectorAll('.quadrant').forEach((q) => {
    const rect = q.querySelector('rect'), text = q.querySelector('text');
    if (!rect) return;
    const x = num(rect, 'x') + 3, y = num(rect, 'y') + 3;
    for (const [k, v] of [['x', x], ['y', y], ['width', num(rect, 'width') - 6], ['height', num(rect, 'height') - 6], ['rx', 16]] as const) rect.setAttribute(k, String(v));
    text?.setAttribute('transform', `translate(${String(x + 14)}, ${String(y + 14)})`);
    text?.setAttribute('text-anchor', 'start');
    text?.setAttribute('font-weight', '600');
  });
  svg.querySelectorAll('.data-point circle').forEach((p) => {
    p.parentElement?.querySelector('text')?.setAttribute('dy', String(Math.max(4, num(p, 'r') - 2)));
    if (p.getAttribute('stroke-width') === '0px') { p.setAttribute('stroke', c.panel); p.setAttribute('stroke-width', '2.5px'); }
  });
}

/** quiet rings, and curves with dots at their values */
export function softRadar(svg: SVGSVGElement): void {
  svg.querySelectorAll('[class^="radarLegendBox"]').forEach((r) => { r.setAttribute('rx', '4'); });
  const b = svg.getBBox();
  setBox(svg, b.x - 10, b.y - 6, b.width + 20, b.height + 16);
}

/** Sankey takes its colours from a fixed list: swap them, in order of appearance, for the theme's */
export function softSankey(svg: SVGSVGElement, c: SheetColors, palette: string[]): void {
  const map = new Map<string, string>();
  svg.querySelectorAll('.node rect').forEach((r) => {
    const old = r.getAttribute('fill') ?? '';
    const next = map.get(old) ?? at(palette, map.size, c);
    map.set(old, next);
    r.setAttribute('fill', next);
    r.setAttribute('rx', '4');
  });
  svg.querySelectorAll('linearGradient stop').forEach((s) => {
    const next = map.get(s.getAttribute('stop-color') ?? '');
    if (next) s.setAttribute('stop-color', next);
  });
  svg.querySelectorAll('.node-labels text').forEach((t) => { t.setAttribute('fill', c.fg); });
  // names belong above the ribbons
  const labels = svg.querySelector('.node-labels');
  labels?.parentElement?.append(labels);
  const b = svg.getBBox();
  setBox(svg, b.x - 10, b.y - 10, b.width + 20, b.height + 20);
  svg.querySelectorAll<SVGGElement>('.link').forEach((l) => { l.style.mixBlendMode = 'normal'; });
}

const MAX_TILE_TEXT = 19;
const ROOM_FOR_VALUE = 48;
/** tinted tiles without outlines, and text of one calm size */
export function softTreemap(svg: SVGSVGElement, c: SheetColors, palette: string[]): void {
  // a tile outside every section has no colour of its own
  svg.querySelectorAll('rect.treemapLeaf[fill="transparent"]').forEach((r, i) => { r.setAttribute('fill', mix(at(palette, i + 2, c), 28, c.panel)); });
  svg.querySelectorAll('rect.treemapSection').forEach((r) => { r.setAttribute('rx', '16'); });
  svg.querySelectorAll('.treemapLeafGroup').forEach((leaf) => {
    const rect = leaf.querySelector('rect.treemapLeaf');
    if (rect) {
      for (const [k, d] of [['width', 4], ['height', 4]] as const) rect.setAttribute(k, String(Math.max(0, num(rect, k) - d)));
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '2');
      rect.setAttribute('rx', '12');
    }
    const label = leaf.querySelector<SVGTextElement>('.treemapLabel'), value = leaf.querySelector<SVGTextElement>('.treemapValue');
    if (!label) return;
    label.style.fontSize = `${String(Math.min(MAX_TILE_TEXT, parseFloat(label.style.fontSize) || MAX_TILE_TEXT))}px`;
    if (value && rect && num(rect, 'height') >= ROOM_FOR_VALUE && label.style.display !== 'none') {
      value.style.display = '';
      label.setAttribute('y', String(num(label, 'y') - 8));
      value.setAttribute('y', String(num(label, 'y') + 14));
      value.style.fontSize = '13px';
    }
  });
}
