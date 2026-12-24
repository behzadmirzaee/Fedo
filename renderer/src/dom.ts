// Narrowing helpers for DOM event targets.

/** true when the event target is `container` or sits inside it */
export const isInside = (container: Node, target: EventTarget | null): boolean =>
  target instanceof Node && container.contains(target);

/** the nearest element matching `selector`, starting at the event target */
export const closestFrom = (target: EventTarget | null, selector: string): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(selector) : null;

/** adds `paint` to `listeners` until `node`, once shown, has left the page */
export function whileOnPage(listeners: Set<() => void>, node: HTMLElement, paint: () => void): void {
  let shown = false;
  const run = (): void => {
    shown ||= node.isConnected;
    if (shown && !node.isConnected) listeners.delete(run); else paint();
  };
  listeners.add(run);
}
