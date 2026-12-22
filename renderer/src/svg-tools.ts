// Small helpers for reading and drawing SVG shapes.
const NS = 'http://www.w3.org/2000/svg';

export const round = (v: number): number => Math.round(v * 100) / 100;

export function shape(tag: string, attrs: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === 'number' ? String(round(v)) : v);
  e.append(...children);
  return e;
}

export const num = (e: Element, name: string): number => Number(e.getAttribute(name)) || 0;

/** where `transform="translate(x, y)"` puts an element */
export function moveOf(e: Element): { x: number; y: number } | null {
  const m = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(e.getAttribute('transform') ?? '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

export function setBox(svg: SVGSVGElement, x: number, y: number, w: number, h: number): void {
  svg.setAttribute('viewBox', [x, y, w, h].map((v) => Math.round(v)).join(' '));
  svg.removeAttribute('height');
  svg.style.maxWidth = `${String(Math.round(w))}px`;
}

/** a closed outline through these points, with soft corners */
export function softPolygon(points: readonly (readonly [number, number])[], radius: number): string {
  const n = points.length;
  return points.map((p, i) => {
    const prev = points[(i + n - 1) % n] ?? p, next = points[(i + 1) % n] ?? p;
    const toward = (q: readonly [number, number]): string => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = Math.min(radius, d / 2) / d;
      return `${String(round(p[0] + (q[0] - p[0]) * k))},${String(round(p[1] + (q[1] - p[1]) * k))}`;
    };
    return `${i ? 'L' : 'M'}${toward(prev)} Q${String(round(p[0]))},${String(round(p[1]))} ${toward(next)}`;
  }).join(' ') + ' Z';
}
