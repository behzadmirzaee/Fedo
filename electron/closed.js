// What Ctrl+Shift+T brings back: closed tabs and closed windows of all windows, in the order they were closed.
// Kept in a file, so it still works after Fedo itself was closed.

const LIMIT = 25;

/**
 * @typedef {{ draft?: string | null, path?: string | null, [key: string]: unknown }} ClosedTab
 * @typedef {{ tabs: { draft?: string }[], [key: string]: unknown }} WindowEntry
 * @typedef {{ kind: 'tab', win: number | null, tab: ClosedTab }} TabItem
 * @typedef {{ kind: 'window', win: number | null, entry: WindowEntry, last: ClosedTab | null }} WindowItem `last`: closing this tab closed the window
 * @typedef {TabItem | WindowItem} ClosedItem `win`: the window it was closed in, null when that window is from an earlier run
 */

/**
 * @param {{
 *   read: () => Promise<unknown>,
 *   write: (items: ClosedItem[]) => Promise<void>,
 *   changed: () => void,
 * }} deps
 */
function setupClosed({ read, write, changed }) {
  /** @type {ClosedItem[]} */
  let items = [];
  /** @type {Promise<void>} */
  let writing = Promise.resolve();
  function save() {
    const now = [...items];
    writing = writing.then(() => write(now)).catch(() => {});
    changed();
    return writing;
  }
  return {
    async load() {
      const saved = await read();
      items = (Array.isArray(saved) ? saved : [])
        .filter((item) => item && (item.kind === 'tab' ? item.tab : item.kind === 'window' && Array.isArray(item.entry?.tabs)))
        .map((item) => ({ ...item, win: null }));
    },
    /** @param {ClosedItem} item */
    push(item) {
      items = [...items, item].slice(-LIMIT);
      return save();
    },
    take() {
      const item = items.at(-1) ?? null;
      if (item) { items = items.slice(0, -1); void save(); }
      return item;
    },
    /**
     * these documents came back another way
     * @param {string[]} drafts
     */
    forget(drafts) {
      const left = items.filter((item) => item.kind !== 'tab' || !item.tab.draft || !drafts.includes(item.tab.draft));
      if (left.length === items.length) return;
      items = left;
      void save();
    },
    /**
     * a window came back under a new id: tabs closed in it earlier still belong to it
     * @param {number | null} from
     * @param {number} to
     */
    moveTo(from, to) {
      if (from !== null) items = items.map((item) => (item.win === from ? { ...item, win: to } : item));
    },
    state: () => ({ count: items.length, window: items.at(-1)?.kind === 'window' }),
  };
}

module.exports = { setupClosed };
