// Shortcuts that belong to macOS itself, where ⌘ does the work of Ctrl.

export const IS_MAC = navigator.platform.startsWith('Mac');

type Pressed = Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey'>;

/** quit, hide, minimise and the ⌃⌘ keys (full screen, emoji): the page leaves them alone, so the menu bar gets them */
export function isMacMenuKey({ code, metaKey, ctrlKey, shiftKey }: Pressed, isMac = IS_MAC): boolean {
  if (!isMac || !metaKey) return false;
  return ctrlKey || (!shiftKey && ['KeyQ', 'KeyH', 'KeyM'].includes(code));
}
