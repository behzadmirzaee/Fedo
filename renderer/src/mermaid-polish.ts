// Mermaid draws, this restyles: every diagram type gets the app's soft cards, thin lines and tints, for which
// Mermaid has no options. Works on the finished SVG; anything it doesn't recognise is left as Mermaid drew it.
import { polishChart } from './mermaid-chart.js';
import { softArchitecture, softFlow, softKanban, softMindmap, softSequence, softTables } from './mermaid-boxes.js';
import { rebuildJourney, rebuildTimeline } from './mermaid-columns.js';
import { softGantt, softGit, softPie, softQuadrant, softRadar, softSankey, softTreemap } from './mermaid-plots.js';
import type { SheetColors } from './mermaid-theme.js';

type Restyle = (svg: SVGSVGElement, c: SheetColors, palette: string[]) => void;

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
// letters and marks of the Arabic script need no help; anything else (Latin, digits, «», brackets) can land on the wrong side
const NOT_PERSIAN_LETTER = /[^\s\u200C\u0600-\u06FF]/;
const RLI = '\u2067', PDI = '\u2069';

/** Persian labels with Latin letters, digits or quotes in them read right to left, as the same line does in the document. */
function orderMixedText(svg: SVGSVGElement): void {
  const walker = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue ?? '';
    if (n.parentElement?.closest('style, title, desc, .nv-card') || !RTL.test(text) || !NOT_PERSIAN_LETTER.test(text)) continue;
    n.nodeValue = RLI + text + PDI;
  }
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
    if (type === 'xychart') { orderMixedText(svg); polishChart(svg, code, c, palette); }
    else { RESTYLE[type]?.(svg, c, palette); orderMixedText(svg); }
    return host.innerHTML;
  } catch (e) {
    console.warn('mermaid polish', e);
    return markup;
  } finally {
    host.remove();
  }
}
