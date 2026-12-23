// Timeline and journey, drawn anew from what Mermaid read: its own columns are so wide that their text
// shrinks to nothing on a page. Here a column takes its share of the page's width and its text wraps.
import { mix } from './contrast.js';
import { orderText } from './ltr-isolate.js';
import { moveOf, num, round, setBox, shape } from './svg-tools.js';
import type { SheetColors } from './mermaid-theme.js';

const PAGE = 660;
const MIN_COLUMN = 112;
const MAX_COLUMN = 190;
const GAP = 12;
const TITLE_ROOM = 40;

interface Column { x: number; section: number; name: string; cards: string[] }

const clean = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const nodeText = (g: Element): string => [...g.querySelectorAll('tspan')].map((t) => t.textContent).join(' ').replace(/\s+/g, ' ').trim();
const columnWidth = (count: number): number => Math.min(MAX_COLUMN, Math.max(MIN_COLUMN, (PAGE - GAP * (count - 1)) / count));

/** a block of wrapped text; returns the height it took */
function card(parent: Element, x: number, y: number, w: number, text: string, css: string, minHeight = 0): number {
  const div = document.createElement('div');
  div.className = 'nv-card';
  // the card is a flex box: the marks inside the text must not become boxes of their own
  const words = document.createElement('span');
  words.textContent = text;
  div.append(orderText(words));
  div.style.cssText = `box-sizing: border-box; width: ${String(round(w))}px; min-height: ${String(minHeight)}px; display: flex; align-items: center; justify-content: center; text-align: center; overflow-wrap: anywhere; line-height: 1.5; ${css}`;
  const box = shape('foreignObject', { x, y, width: w, height: 400 }, div);
  parent.append(box);
  const h = div.offsetHeight;
  box.setAttribute('height', String(h));
  return h;
}

function start(svg: SVGSVGElement, title: string, width: number, c: SheetColors): SVGElement {
  [...svg.children].forEach((e) => { if (!['style', 'title', 'desc'].includes(e.tagName.toLowerCase())) e.remove(); });
  const g = shape('g', {});
  svg.append(g);
  if (title) g.append(shape('text', { x: width / 2, y: 18, 'text-anchor': 'middle', style: `font-size: 17px; font-weight: 600; fill: ${c.fg}` }, title));
  return g;
}

/** names of sections, each over the columns it holds; returns the room they took */
function sections(g: Element, columns: Column[], names: Map<number, string>, w: number, y: number, c: SheetColors, palette: string[]): number {
  if (!names.size) return 0;
  let tallest = 0;
  for (let i = 0; i < columns.length;) {
    const section = columns[i]?.section ?? 0;
    let end = i;
    while (columns[end + 1]?.section === section) end++;
    const color = palette[section % palette.length] ?? c.accent;
    const width = (end - i + 1) * w + (end - i) * GAP;
    tallest = Math.max(tallest, card(g, i * (w + GAP), y, width, names.get(section) ?? '', `padding: 4px 12px; font-size: 13px; font-weight: 600; color: ${mix(color, 70, c.fg)}; background: ${mix(color, 16, c.panel)}; border-radius: 10px;`));
    i = end + 1;
  }
  return tallest + GAP;
}

export function rebuildTimeline(svg: SVGSVGElement, c: SheetColors, palette: string[]): void {
  const title = [...svg.children].find((e) => e.tagName === 'text');
  const columns: Column[] = [];
  const names = new Map<number, string>();
  let section = -1;
  for (const g of svg.querySelectorAll<SVGGElement>(':scope > g')) {
    const at = moveOf(g);
    if (!at || !g.querySelector('.timeline-node')) continue;
    if (g.classList.contains('eventWrapper')) columns.find((col) => col.x === at.x)?.cards.push(nodeText(g));
    else if (g.classList.contains('taskWrapper')) columns.push({ x: at.x, section: Math.max(0, section), name: nodeText(g), cards: [] });
    else names.set(++section, nodeText(g));
  }
  if (!columns.length) return;
  const w = columnWidth(columns.length);
  const width = columns.length * (w + GAP) - GAP;
  const name = clean(title);
  const g = start(svg, name, width, c);
  let y = name ? TITLE_ROOM : 0;
  y += sections(g, columns, names, w, y, c, palette);
  const colorOf = (col: Column, i: number): string => palette[(names.size ? col.section : i) % palette.length] ?? c.accent;
  const heights = columns.map((col, i) => card(g, i * (w + GAP), y, w, col.name, `font-size: 15px; font-weight: 600; color: ${mix(colorOf(col, i), 80, c.fg)};`));
  y += Math.max(...heights) + 16;
  g.append(shape('line', { x1: 0, x2: width, y1: y, y2: y, style: `stroke: ${mix(c.fg, 18, c.panel)}; stroke-width: 2; stroke-linecap: round` }));
  let bottom = y + 10;
  columns.forEach((col, i) => {
    const x = i * (w + GAP), color = colorOf(col, i);
    let top = y + 24;
    if (col.cards.length) g.append(shape('line', { x1: x + w / 2, x2: x + w / 2, y1: y, y2: top, style: `stroke: ${mix(color, 50, c.panel)}; stroke-width: 1.5` }));
    g.append(shape('circle', { cx: x + w / 2, cy: y, r: 6, style: `fill: ${color}; stroke: ${c.panel}; stroke-width: 3` }));
    for (const text of col.cards) top += card(g, x, top, w, text, `padding: 8px 10px; font-size: 13px; color: ${c.fg}; background: ${c.bg}; border: 1px solid ${mix(color, 32, c.panel)}; border-radius: 10px;`) + 8;
    bottom = Math.max(bottom, top);
  });
  setBox(svg, -8, -4, width + 16, bottom + 4);
}

interface Step extends Column { score: number; who: number[] }
const STEP_ROOM = 24;
const BEST = 5;
const FACE = 13;

/** a face for a score from 1 (sad) to 5 (happy) */
function face(x: number, y: number, score: number, color: string, c: SheetColors): SVGElement {
  const bend = (score - 3) * 2.2;
  const dot = (dx: number) => shape('circle', { cx: x + dx, cy: y - 3, r: 1.5, style: `fill: ${color}; stroke: none` });
  return shape('g', {},
    shape('circle', { cx: x, cy: y, r: FACE, style: `fill: ${mix(color, 20, c.panel)}; stroke: ${color}; stroke-width: 1.5` }), dot(-4), dot(4),
    shape('path', { d: `M${String(round(x - 5))},${String(round(y + 5 - bend / 2))} q5,${String(round(bend))} 10,0`, style: `fill: none; stroke: ${color}; stroke-width: 1.6; stroke-linecap: round` }));
}

export function rebuildJourney(svg: SVGSVGElement, c: SheetColors, palette: string[]): void {
  const title = [...svg.children].find((e) => e.tagName === 'text' && !e.classList.contains('legend'));
  const actorOf = (e: Element): number => Number(/actor-(\d+)/.exec(e.getAttribute('class') ?? '')?.[1] ?? 0);
  const label = (g: Element | null | undefined): string => clean(g?.querySelector('.label'));
  const people = [...svg.querySelectorAll('text.legend')].map(clean);
  const heads = [...svg.querySelectorAll('rect.journey-section')];
  const names = new Map(heads.map((r, i) => [i, label(r.parentElement)]));
  const steps: Step[] = [...svg.querySelectorAll('rect.task')].map((r) => {
    const g = r.parentElement, x = num(r, 'x');
    const mood = g?.querySelector('circle.face');
    return {
      x, name: label(g), cards: [], who: [...(g?.querySelectorAll('circle[class^="actor-"]') ?? [])].map(actorOf),
      section: Math.max(0, heads.findIndex((h) => x >= num(h, 'x') - 1 && x < num(h, 'x') + num(h, 'width'))),
      // Mermaid puts the face of the best score at 300 and each lower one 30 below
      score: mood ? BEST - (num(mood, 'cy') - 300) / 30 : 3,
    };
  });
  if (!steps.length) return;
  const w = columnWidth(steps.length);
  const width = steps.length * (w + GAP) - GAP;
  const name = clean(title);
  const g = start(svg, name, width, c);
  let y = name ? TITLE_ROOM : 0;
  y += sections(g, steps, names, w, y, c, palette);
  const css = (s: Step): string => `padding: 8px 10px; font-size: 13px; color: ${c.fg}; background: ${c.bg}; border: 1px solid ${mix(palette[s.section % palette.length] ?? c.accent, 32, c.panel)}; border-radius: 10px;`;
  const tallest = Math.max(...steps.map((s, i) => card(g, i * (w + GAP), y, w, s.name, css(s))));
  // all cards in a row are as tall as the tallest
  g.querySelectorAll<HTMLElement>('.nv-card').forEach((d) => {
    const box = d.parentElement;
    if (box && num(box, 'y') === round(y)) { d.style.minHeight = `${String(tallest)}px`; box.setAttribute('height', String(tallest)); }
  });
  const top = y + tallest + 40;
  const mid = (i: number): number => i * (w + GAP) + w / 2;
  const at = (s: Step): number => top + (BEST - s.score) * STEP_ROOM;
  const bottom = top + (BEST - 1) * STEP_ROOM;
  for (let s = 1; s <= BEST; s += 2) g.append(shape('line', { x1: 0, x2: width, y1: top + (BEST - s) * STEP_ROOM, y2: top + (BEST - s) * STEP_ROOM, style: `stroke: ${mix(c.fg, 9, c.panel)}` }));
  g.append(shape('path', { d: steps.map((s, i) => {
    const prev = steps[i - 1];
    if (!prev) return `M${String(round(mid(i)))},${String(at(s))}`;
    const half = (mid(i - 1) + mid(i)) / 2;
    return `C${String(round(half))},${String(at(prev))} ${String(round(half))},${String(at(s))} ${String(round(mid(i)))},${String(at(s))}`;
  }).join(' '), style: `fill: none; stroke: ${mix(c.fg, 28, c.panel)}; stroke-width: 2` }));
  const moods = c.dark ? ['#FF8A80', '#E3B341', '#6FD08C'] : ['#C92A2A', '#A86A00', '#1A7F3C'];
  steps.forEach((s, i) => {
    g.append(face(mid(i), at(s), s.score, moods[s.score < 2.5 ? 0 : s.score < 3.5 ? 1 : 2] ?? c.accent, c));
    if (people.length > 1) s.who.forEach((n, k) => { g.append(shape('circle', { cx: mid(i) + (k - (s.who.length - 1) / 2) * 13, cy: y + tallest + 12, r: 4.5, style: `fill: ${palette[n % palette.length] ?? c.accent}; stroke: none` })); });
  });
  let end = bottom + FACE + 8;
  if (people.length) {
    people.forEach((who, i) => {
      const each = Math.min(120, width / people.length);
      const x = width / 2 + (i - (people.length - 1) / 2) * each;
      g.append(shape('circle', { cx: x - 24, cy: end + 14, r: 4.5, style: `fill: ${palette[i % palette.length] ?? c.accent}; stroke: none` }), shape('text', { x: x - 14, y: end + 18, style: `font-size: 13px; fill: ${c.muted}; text-anchor: start` }, who));
    });
    end += 28;
  }
  setBox(svg, -8, -4, width + 16, end + 4);
}
