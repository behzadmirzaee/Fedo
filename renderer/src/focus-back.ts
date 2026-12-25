// A window or a menu takes the caret from the text. When it closes, the caret goes back, so typing goes on where it was (#178).

let toText = (): void => {};
/** app.ts tells how the document in front gets its caret back */
export function setTextFocus(run: () => void): void { toText = run; }

/** a button pressed with the mouse only opened the window; a field, or a button reached with the keyboard, is where the person was */
const isWhereTheyWere = (node: HTMLElement): boolean => node.matches(':focus-visible') || node.closest('.overlay, [role="dialog"]') !== null;

function giveBack(home: HTMLElement | null, pressed: Element | null): void {
  const now = document.activeElement;
  if (now && now !== document.body && now !== pressed) return; // something else took it meanwhile, on purpose
  // the page finds its selection only through the editor; a code block and a field keep their own
  if (home?.isConnected && !home.matches('.ProseMirror')) home.focus({ preventScroll: true });
  else if (!document.querySelector('.overlay, .ie-root')) toText();
}

/** Call it when a window opens; the function it gives is for when that window is gone. */
export function keepFocus(): () => void {
  const { activeElement: at } = document;
  const from = at instanceof HTMLElement && at !== document.body ? at : null;
  const home = from && isWhereTheyWere(from) ? from : null;
  // a press outside closes a window and then takes the focus away itself: wait for that
  return () => { requestAnimationFrame(() => { giveBack(home, home ? null : from); }); };
}
