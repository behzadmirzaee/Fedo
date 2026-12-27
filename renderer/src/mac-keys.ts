// Shortcuts that belong to macOS itself, where ⌘ does the work of Ctrl.

export const IS_MAC = navigator.platform.startsWith('Mac');

type Pressed = Pick<KeyboardEvent, 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey'>;

/** quit, hide, minimise and the ⌃⌘ keys (full screen, emoji): the page leaves them alone, so the menu bar gets them */
export function isMacMenuKey({ code, metaKey, ctrlKey, shiftKey }: Pressed, isMac = IS_MAC): boolean {
  if (!isMac || !metaKey) return false;
  return ctrlKey || (!shiftKey && ['KeyQ', 'KeyH', 'KeyM'].includes(code));
}

/** shortcuts that have other keys there, besides ⌘ for Ctrl; ⇧⌘3 takes a picture of the screen */
const OTHER_KEYS: Readonly<Record<string, readonly string[]>> = {
  'Ctrl+H': ['⌥', '⌘', 'F'],
  'Ctrl+Shift+3': ['⇧', '⌘', '2'],
  'Ctrl+Tab': ['⌃', 'Tab'],
  F11: ['⌃', '⌘', 'F'],
};
/** the signs of the held keys, in the order macOS writes them */
const SIGNS = new Map([['Alt', '⌥'], ['Shift', '⇧'], ['Ctrl', '⌘']]);

/** the keys of a shortcut written as on Windows ('Ctrl+Shift+O'), one entry for each key, as this system shows them */
export function keysHere(shortcut: string, isMac = IS_MAC): readonly string[] {
  const keys = shortcut.split(/\s*\+\s*(?=\S)/).filter(Boolean);
  if (!isMac) return keys;
  const held = [...SIGNS].filter(([name]) => keys.includes(name)).map(([, sign]) => sign);
  return OTHER_KEYS[shortcut] ?? [...held, ...keys.filter((key) => !SIGNS.has(key))];
}

/** the same in one piece, for a line of text or a tooltip */
export const shortcutText = (shortcut: string, isMac = IS_MAC): string => (isMac ? keysHere(shortcut, isMac).join('') : shortcut);
