// The look Mermaid's own variables can't reach, as CSS inside each diagram: thin lines, soft corners, calm weights.
import { mix } from './contrast.js';
import type { SheetColors } from './mermaid-theme.js';

const SECTIONS = 11;

export function mermaidCss(c: SheetColors, palette: string[]): string {
  const line = mix(c.fg, 16, c.panel);
  const pale = mix(c.fg, 10, c.panel);
  const tint = (color: string, pct: number): string => mix(color, pct, c.panel);
  const color = (i: number): string => palette[i % palette.length] ?? c.accent;
  // text that a line may cross stands on a strip of the block's own colour
  const halo = `paint-order: stroke; stroke: ${c.panel}; stroke-width: 6px; stroke-linejoin: round;`;
  const perSection = Array.from({ length: SECTIONS }, (_, i) => `
.section-${String(i)} > .node-bkg, .section-${String(i)} > rect.node-bkg { fill: ${tint(color(i + 1), 18)} !important; stroke: none !important; }
.section-edge-${String(i)} { stroke: ${tint(color(i + 1), 55)} !important; stroke-width: 2.5px !important; }
.cluster.section-${String(i + 1)} .cluster-label p { color: ${mix(color(i), 75, c.fg)}; font-weight: 600; font-size: 14px; }`).join('');
  return `
.node, .node *, .cluster rect, .actor, .note, rect, polygon { filter: none !important; }
.node rect.basic, .cluster rect, rect.actor, rect.note { rx: 12px; ry: 12px; }
.node rect.basic, .node circle.basic, .node path.label-container { stroke-width: 1px; }
.flowchart-link, .edge-thickness-normal.transition, .relation, .relationshipLine { stroke-width: 1.5px !important; }
.labelBkg { background: ${c.panel} !important; box-shadow: 0 0 0 4px ${c.panel}; border-radius: 4px; }
.edgeLabel p { font-size: 14px; background: none !important; }
.state-start { fill: ${c.accent} !important; stroke: none !important; }
rect.actor { stroke-width: 1px; } text.actor > tspan { font-weight: 600; }
.actor-line { stroke: ${line} !important; stroke-width: 1px !important; stroke-dasharray: 4 5; }
.messageText { ${halo} } .messageLine0, .messageLine1 { stroke-width: 1.5px !important; }
rect.note { stroke: none !important; } .labelBox { fill: ${tint(c.accent, 14)} !important; stroke: none !important; } .labelText, .labelText > tspan { font-size: 13px; font-weight: 600; } .loopText, .loopText > tspan { ${halo} font-size: 13px; } .loopLine { stroke: ${line} !important; stroke-width: 1.2px !important; }
.sequenceNumber { fill: ${c.bg} !important; font-weight: 600; }
.mindmap-node .labelBkg { background: none !important; box-shadow: none; }
.node .label.name p, .node .label.name .nodeLabel { font-weight: 600; }
.architecture-service text { font-size: 14px; paint-order: stroke; stroke-width: 8px; stroke-linejoin: round; }
.architecture-groups text { font-size: 14px; font-weight: 600; }
.architecture-edges .edge { stroke-width: 2px !important; stroke: ${mix(c.muted, 70, c.panel)}; } .architecture-edges .arrow { fill: ${mix(c.muted, 70, c.panel)}; }
rect.task { rx: 8px; ry: 8px; stroke-width: 1px !important; } rect.task.milestone { rx: 5px; ry: 5px; fill: ${c.accent} !important; stroke: none !important; }
[class*="taskTextOutside"] { ${halo} stroke-width: 5px; } .milestoneText { font-style: normal !important; }
rect.section { fill: none !important; } .sectionTitle { font-weight: 600; } .grid .tick text { fill: ${c.muted}; font-size: 11px; } .grid path { stroke: none; }
line.today { stroke-width: 1.5px !important; } .nv-today { fill: ${c.dark ? '#FF8A80' : '#B4251B'}; }
.main > .title text, .chart-title text { font-weight: 600; }
.titleText, .pieTitleText, .radarTitle { font-weight: 600; font-size: 17px !important; }
.pieCircle { stroke-width: 3px !important; } .slice { font-weight: 600; font-size: 14px !important; }
.commit-arrows .arrow { stroke-width: 2.5px !important; } line.branch { stroke: ${pale} !important; stroke-dasharray: none !important; }
.branchLabel text { font-size: 13px; font-weight: 600; } .commit-label { ${halo} font-size: 12px !important; } .commit-merge { fill: ${c.panel} !important; stroke: ${c.panel} !important; }
.section-root .label-container { stroke: none; } .section-root .nodeLabel { font-weight: 600; }
.cluster[class*="section-"] rect { fill: ${mix(c.fg, 4, c.panel)} !important; stroke: none !important; rx: 14px; ry: 14px; }
.items .node rect.basic { rx: 10px; ry: 10px; fill: ${c.bg} !important; stroke: ${line} !important; } .items .nodeLabel { font-size: 14px; }
.packetBlock { fill: ${c.bg} !important; stroke: ${line} !important; stroke-width: 1px !important; rx: 8px; } .packetLabel { font-size: 14px !important; fill: ${c.fg} !important; } .packetByte { font-size: 11px !important; fill: ${c.muted} !important; }
.radarGraticule { fill: none !important; stroke: ${pale} !important; } .radarAxisLine { stroke: ${pale} !important; stroke-width: 1px !important; } .radarAxisLabel, .radarLegendText { font-size: 13px !important; fill: ${c.fg}; }
${[0, 1, 2, 3, 4, 5].map((i) => `.radarCurve-${String(i)} { fill: ${color(i)} !important; stroke: ${color(i)} !important; fill-opacity: 0.16 !important; stroke-width: 2px !important; } .radarLegendBox-${String(i)} { fill: ${color(i)} !important; stroke: none !important; fill-opacity: 1 !important; }`).join('\n')}
.node-labels text { font-weight: 500; } .links path { stroke-opacity: 0.3 !important; }
rect.treemapSection { stroke: none !important; fill-opacity: 0.35 !important; } rect.treemapLeaf { stroke: none !important; fill-opacity: 0.75 !important; } .treemapSectionLabel { font-weight: 600 !important; font-size: 13px !important; } .treemapLabel { font-weight: 600; } .treemapSectionValue { font-style: normal !important; }
${perSection}`;
}
