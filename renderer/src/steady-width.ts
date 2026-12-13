/**
 * Sets the text of a status chip without letting it shrink, so changing counts don't nudge the
 * items beside it. `release` lets it fit its text again (selection cleared, tab switched).
 */
export function setSteadyText(node: HTMLElement, text: string, release = false): void {
  if (release) node.style.minWidth = '';
  node.textContent = text;
  if (!text) { node.style.minWidth = ''; return; }
  const held = parseFloat(node.style.minWidth) || 0;
  const now = node.getBoundingClientRect().width;
  if (now > held) node.style.minWidth = `${Math.ceil(now)}px`;
}
