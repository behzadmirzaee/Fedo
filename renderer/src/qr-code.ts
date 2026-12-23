// A QR code as SVG. Always dark on white, also in dark themes: phone cameras read that best.
import { encode } from 'uqr';

export function qrSvg(text: string, label: string): string {
  const { data, size } = encode(text, { ecc: 'M', border: 0 });
  const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return `<svg viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="${label}"><path fill="#1d1d1f" d="${path}"/></svg>`;
}
