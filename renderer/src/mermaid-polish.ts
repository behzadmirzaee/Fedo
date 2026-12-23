// Mermaid draws, this restyles: every diagram type gets the app's soft cards, thin lines and tints, for which
// Mermaid has no options. Works on the finished SVG; anything it doesn't recognise is left as Mermaid drew it.
import { polishChart } from './mermaid-chart.js';
import { softArchitecture, softFlow, softKanban, softMindmap, softSequence, softTables } from './mermaid-boxes.js';
import { rebuildJourney, rebuildTimeline } from './mermaid-columns.js';
import { softGantt, softGit, softPie, softQuadrant, softRadar, softSankey, softTreemap } from './mermaid-plots.js';
import { orderDrawnLine, orderText } from './ltr-isolate.js';
import type { SheetColors } from './mermaid-theme.js';
import { dirOfText } from './text-direction.js';

type Restyle = (svg: SVGSVGElement, c: SheetColors, palette: string[]) => void;

/** the lines of a drawn text: Mermaid gives every line, and in some diagrams every word, its own <tspan> */
function linesOf(text: Element): Element[] {
  const placed = [...text.children].filter((e) => e.tagName === 'tspan' && ['x', 'y', 'dy'].some((name) => e.hasAttribute(name)));
  return placed.length ? placed : [text];
}

/** Persian labels read right to left, as the same line does in the document. */
function orderLabels(svg: SVGSVGElement): void {
  svg.querySelectorAll('text').forEach((text) => { linesOf(text).forEach(orderDrawnLine); });
  svg.querySelectorAll<HTMLElement>('foreignObject p').forEach((p) => { if (dirOfText(p.textContent) === 'rtl') orderText(p); });
}

const RESTYLE: Readonly<Record<string, Restyle | undefined>> = {
  'flowchart-v2': softFlow,
  block: softFlow,
  stateDiagram: softFlow,
  sequence: softSequence,
  classDiagram: softTables,
  er: softTables,
  requirement: softTables,
  architecture: softArchitecture,
  mindmap: softMindmap,
  kanban: softKanban,
  timeline: rebuildTimeline,
  journey: rebuildJourney,
  gantt: softGantt,
  gitGraph: softGit,
  pie: softPie,
  quadrantChart: softQuadrant,
  radar: softRadar,
  sankey: softSankey,
  treemap: softTreemap,
};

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
    const type = svg.getAttribute('aria-roledescription') ?? '';
    // pies write their legend here first, so its order can be fixed with the rest
    if (type === 'xychart') { orderLabels(svg); polishChart(svg, code, c, palette); }
    else { RESTYLE[type]?.(svg, c, palette); orderLabels(svg); }
    return host.innerHTML;
  } catch (e) {
    console.warn('mermaid polish', e);
    return markup;
  } finally {
    host.remove();
  }
}
