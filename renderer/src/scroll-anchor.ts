// Keeps the block at the top of a document pane in place when the window is resized or moved to
// a screen with another scale: the text re-wraps, and the old scrollTop would point elsewhere.

interface Anchor { block: Element; offset: number }

const BLOCKS = ':scope > .wysiwyg .ProseMirror > *, :scope > .source .cm-content > .cm-line';
const anchors = new WeakMap<HTMLElement, Anchor>();

function isPane(node: EventTarget | null): node is HTMLElement {
  return node instanceof HTMLElement && node.classList.contains('pane');
}

/** the first block whose bottom is below the pane's top edge, with its distance from that edge */
function findAnchor(pane: HTMLElement): Anchor | null {
  const top = pane.getBoundingClientRect().top;
  for (const block of pane.querySelectorAll(BLOCKS)) {
    const r = block.getBoundingClientRect();
    if (r.height > 0 && r.bottom > top + 1) return { block, offset: r.top - top };
  }
  return null;
}

function remember(pane: HTMLElement): void {
  const a = findAnchor(pane);
  if (a) anchors.set(pane, a);
}

function restore(pane: HTMLElement): void {
  const a = anchors.get(pane);
  if (!a || !a.block.isConnected || !pane.contains(a.block)) return;
  const now = a.block.getBoundingClientRect().top - pane.getBoundingClientRect().top;
  const drift = now - a.offset;
  if (Math.abs(drift) >= 1) pane.scrollTop += drift;
}

function visiblePanes(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.pane')].filter((p) => p.offsetParent !== null);
}

let pending = 0;
function onResize(): void {
  cancelAnimationFrame(pending);
  // after the other resize handlers (narrow page, split view) have changed the layout
  pending = requestAnimationFrame(() => {
    for (const pane of visiblePanes()) { restore(pane); remember(pane); }
  });
}

/** changes the look of the documents while the text being read stays where it is */
export function keepPlace(change: () => void): void {
  const panes = visiblePanes();
  panes.forEach(remember);
  change();
  for (const pane of panes) { restore(pane); remember(pane); }
}

/** start keeping each document's top block in place across window resizes and display changes */
export function keepScrollAnchors(): void {
  document.addEventListener('scroll', (e) => { if (isPane(e.target)) remember(e.target); }, { capture: true, passive: true });
  // edits and clicks can move what sits at the top without a scroll
  for (const type of ['keyup', 'pointerup']) {
    document.addEventListener(type, () => { for (const pane of visiblePanes()) remember(pane); }, { capture: true, passive: true });
  }
  window.addEventListener('resize', onResize);
}
