/** how near an edge the page starts to move */
const ZONE = 32;
/** how far the pointer goes towards an edge before nearness counts: a line close to the edge can be selected in peace */
const TOWARDS = 12;
const SLOWEST = 60;
const FASTEST = 2400;

export interface Edges { top: number; bottom: number }

const speedAt = (depth: number): number => Math.min(FASTEST, SLOWEST + depth * depth / 4);

/**
 * How fast the page goes on, in pixels a second (below zero is up), while text is selected with the mouse:
 * the further the pointer is into the edge or past it, the faster. `pressed` is the height the selection began at.
 */
export function dragSpeed(y: number, pressed: number, { top, bottom }: Edges): number {
  const down = y - (bottom - ZONE);
  if (down > 0 && (y >= bottom || y - pressed >= TOWARDS)) return speedAt(down);
  const up = top + ZONE - y;
  if (up > 0 && (y <= top || pressed - y >= TOWARDS)) return -speedAt(up);
  return 0;
}
