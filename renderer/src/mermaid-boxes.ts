// Diagrams made of boxes and arrows: flowcharts, states, sequences, class/ER/requirement tables, mind maps, architecture.
import { mix } from './contrast.js';
import { orderText } from './ltr-isolate.js';
import { moveOf, num, setBox, shape, softPolygon } from './svg-tools.js';
import type { SheetColors } from './mermaid-theme.js';

const CORNER = 12;

/** a square standing on its corner: every point sits in the middle of a side of its frame */
function isDiamond(points: readonly (readonly [number, number])[]): boolean {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  return points.length === 4 && points.every(([x, y]) => Math.abs(x - mx) < 1 || Math.abs(y - my) < 1);
}

/** decisions and other angled shapes: soft corners, and a light tint that sets them apart from plain steps */
export function softFlow(svg: SVGSVGElement, c: SheetColors): void {
  svg.querySelectorAll('.node polygon').forEach((poly) => {
    const v = (poly.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
    const points: [number, number][] = [];
    for (let i = 0; i + 1 < v.length; i += 2) points.push([v[i] ?? 0, v[i + 1] ?? 0]);
    if (points.length < 3 || v.some(Number.isNaN)) return;
    const path = shape('path', { d: softPolygon(points, CORNER) });
    for (const name of ['class', 'transform', 'style']) { const val = poly.getAttribute(name); if (val) path.setAttribute(name, val); }
    if (isDiamond(points) && !poly.getAttribute('style')) path.setAttribute('style', `fill: ${mix(c.accent, 12, c.panel)}; stroke: ${mix(c.accent, 45, c.panel)}`);
    poly.replaceWith(path);
  });
}

const PERSON_TOP = 26;
/** people are drawn as a small portrait instead of a stick figure */
export function softSequence(svg: SVGSVGElement, c: SheetColors): void {
  svg.querySelectorAll('g.actor-man').forEach((man) => {
    const text = man.querySelector('text');
    const head = man.querySelector('circle');
    if (!text || !head) return;
    const x = num(text, 'x'), y = num(text, 'y') - PERSON_TOP;
    man.querySelectorAll('line, circle').forEach((e) => { e.remove(); });
    man.prepend(
      shape('circle', { cx: x, cy: y - 2, r: 17, style: `fill: ${mix(c.accent, 14, c.panel)}; stroke: none` }),
      shape('circle', { cx: x, cy: y - 7, r: 5, style: `fill: ${c.accent}; stroke: none` }),
      shape('path', { d: `M${String(x - 9)},${String(y + 8)} a9,8 0 0 1 18,0 z`, style: `fill: ${c.accent}; stroke: none` }),
    );
  });
}

/** class, ER and requirement boxes: a card with a tinted header above its first divider */
export function softTables(svg: SVGSVGElement, c: SheetColors): void {
  // <<stereotypes>> in their proper marks
  svg.querySelectorAll('.node p, .edgeLabel p').forEach((p) => { 
    const name = /^<<(.+)>>$/.exec(p.textContent)?.[1];
    if (!name || p.children.length) return;
    p.textContent = `«${name}»`;
    const box = p.closest<HTMLElement>('foreignObject > div');
    if (box) { box.style.display = 'block'; box.style.textAlign = 'center'; }
  });
  const line = mix(c.fg, 16, c.panel), head = mix(c.accent, 12, c.panel);
  svg.querySelectorAll<SVGGElement>('.node').forEach((node) => {
    const outer = node.querySelector<SVGGraphicsElement>(':scope > .outer-path');
    const plain = node.querySelector<SVGGraphicsElement>(':scope > rect.label-container');
    const frame = outer ?? plain;
    if (!frame) return;
    // the writer's own colours (classDef, style) win
    const fill = outer?.querySelector('path')?.getAttribute('fill') ?? '';
    if (frame.getAttribute('style') || (outer && fill.toLowerCase() !== c.bg.toLowerCase())) return;
    const b = frame.getBBox();
    const box = { x: b.x, y: b.y, width: b.width, height: b.height, rx: CORNER };
    const dividers = [...node.querySelectorAll<SVGGraphicsElement>('.divider')].map((d) => ({ d, at: d.getBBox() })).filter((o) => o.at.width > b.width / 2);
    const first = dividers.length ? Math.min(...dividers.map((o) => o.at.y + o.at.height / 2)) - b.y : b.height;
    const r = CORNER, w = b.width;
    const band = first >= b.height - 1
      ? shape('rect', { ...box, style: `fill: ${head}` })
      : shape('path', { d: `M${String(b.x)},${String(b.y + first)} v${String(r - first)} q0,-${String(r)} ${String(r)},-${String(r)} h${String(w - 2 * r)} q${String(r)},0 ${String(r)},${String(r)} v${String(first - r)} z`, style: `fill: ${head}; stroke: none` });
    node.querySelectorAll('.row-rect-odd, .row-rect-even').forEach((e) => { e.remove(); });
    dividers.forEach(({ d, at }) => {
      const y = at.y + at.height / 2;
      const flat = at.height < 3;
      d.replaceWith(flat
        ? shape('line', { x1: b.x, x2: b.x + w, y1: y, y2: y, style: `stroke: ${line}; stroke-width: 1` })
        : d);
    });
    node.querySelectorAll<SVGGraphicsElement>('.divider path').forEach((d) => { d.setAttribute('style', `stroke: ${line}; stroke-width: 1`); });
    frame.replaceWith(shape('rect', { ...box, style: `fill: ${c.bg}; stroke: none` }), band, shape('rect', { ...box, style: `fill: none; stroke: ${line}; stroke-width: 1` }));
  });
}

/** topics as pills joined by thin branches */
export function softMindmap(svg: SVGSVGElement): void {
  svg.querySelectorAll<SVGGraphicsElement>('.mindmap-node > path.node-bkg').forEach((path) => {
    const b = path.getBBox();
    const rect = shape('rect', { x: b.x, y: b.y, width: b.width, height: b.height, rx: Math.min(b.height / 2, 18), class: path.getAttribute('class') ?? '' });
    path.replaceWith(rect);
  });
  svg.querySelectorAll('.mindmap-node > line').forEach((l) => { l.remove(); });
}

/** columns as panels, and each card's text on the side its language starts from */
export function softKanban(svg: SVGSVGElement): void {
  svg.querySelectorAll<HTMLElement>('.items foreignObject > div').forEach((d) => {
    if (!d.textContent.trim()) return;
    const card = d.closest('.node')?.querySelector('rect.basic');
    const label = d.closest('g.label'), box = d.parentElement;
    const at = label && moveOf(label);
    if (!card || !box || !at || at.x >= 0) return;
    const room = num(card, 'width') - 2 * Math.abs(at.x - num(card, 'x'));
    box.setAttribute('width', String(room));
    d.style.display = 'block';
    d.style.maxWidth = 'none';
    d.querySelectorAll<HTMLElement>('p').forEach((p) => { orderText(p); p.style.textAlign = 'start'; });
    d.querySelectorAll<HTMLElement>('span').forEach((s) => { s.style.display = 'block'; });
  });
}

const TILE = 80;
/** soft tiles with a coloured icon; the group is a quiet panel behind them, and lines pass behind names */
export function softArchitecture(svg: SVGSVGElement, c: SheetColors): void {
  const groups = svg.querySelector('.architecture-groups');
  const edges = svg.querySelector('.architecture-edges');
  if (groups && edges) edges.before(groups);
  const ground = mix(c.fg, 4, c.panel), tile = mix(c.accent, 15, c.panel);
  svg.querySelectorAll('.architecture-groups > rect').forEach((r) => {
    r.setAttribute('rx', '20');
    r.setAttribute('style', `fill: ${ground}; stroke: ${mix(c.fg, 12, c.panel)}; stroke-width: 1; stroke-dasharray: none`);
  });
  svg.querySelectorAll<SVGElement>('svg [style*="#fff" i]').forEach((e) => { e.setAttribute('style', (e.getAttribute('style') ?? '').replace(/#fff(fff)?/gi, c.accent)); });
  svg.querySelectorAll('svg svg > g > rect:first-child').forEach((r) => {
    if (num(r, 'width') < TILE) return;
    r.setAttribute('rx', '20');
    r.setAttribute('style', `fill: ${tile}`);
  });
  svg.querySelectorAll('.architecture-service').forEach((s) => {
    const at = moveOf(s);
    const inside = !!at && [...svg.querySelectorAll('.architecture-groups > rect')].some((g) => at.x > num(g, 'x') && at.x < num(g, 'x') + num(g, 'width') && at.y > num(g, 'y') && at.y < num(g, 'y') + num(g, 'height'));
    s.querySelectorAll<SVGTextElement>('text').forEach((t) => { t.setAttribute('style', `stroke: ${inside ? ground : c.panel}`); });
  });
  // the group's own icon and name, a little in from its corner
  svg.querySelectorAll('.architecture-groups > g').forEach((g) => {
    const inset = shape('g', { transform: 'translate(10, 10)' });
    g.replaceWith(inset);
    inset.append(g);
  });
  // Mermaid leaves the room of an icon around the picture
  const b = svg.getBBox();
  setBox(svg, b.x - 10, b.y - 10, b.width + 20, b.height + 20);
}
