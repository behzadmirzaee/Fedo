// What this window changed in the settings since it last sent or got them. The other half is electron/settings-store.js.

export type Settings = Record<string, unknown>;
export interface Entries {
  put: [id: string, value: unknown][];
  drop: string[];
}
export interface SettingsChange {
  fill: Settings;
  set: Settings;
  entries: Record<string, Entries>;
}

/** how this window looks right now: other windows keep their own */
const OWN = new Set(['zoom', 'sidebar', 'sideView', 'sideOutline', 'sideFiles', 'sideSplit', 'outlineAll', 'folder']);
/** nothing on the screen changes with these */
const UNSEEN = new Set(['positions', 'blockWidths', 'saveMemory', 'draftMeta', 'locked', 'recent', 'lastSaveDir', 'lastSavePlace', 'uiLang', 'persianFixes']);

const samePlace = (path: string): string => path.replace(/\\/g, '/').toLowerCase();
const isMap = (value: unknown): value is Settings => typeof value === 'object' && value !== null && !Array.isArray(value);
/** the entries of a collection, by what tells them apart; null for a setting that is one value */
function entriesOf(key: string, value: unknown): Map<string, unknown> | null {
  if (key === 'recent' && Array.isArray(value)) return new Map(value.filter((file: unknown): file is { path: string } => isMap(file) && typeof file.path === 'string').map((file) => [samePlace(file.path), file]));
  if (key === 'locked' && Array.isArray(value)) return new Map(value.map((id: unknown) => [String(id), id]));
  if (['positions', 'blockWidths', 'saveMemory', 'draftMeta'].includes(key) && isMap(value)) return new Map(Object.entries(value));
  return null;
}
const text = (value: unknown): string | undefined => JSON.stringify(value);

export class SettingsSync {
  /** each setting as the other side has it */
  private readonly known = new Map<string, string | undefined>();

  private readonly defaults: Settings;

  constructor(stored: Settings, defaults: Settings) {
    this.defaults = defaults;
    for (const [key, value] of Object.entries(stored)) this.known.set(key, text(value));
  }

  private changeOf(settings: Settings): SettingsChange | null {
    const change: SettingsChange = { fill: {}, set: {}, entries: {} };
    let any = false;
    for (const key of new Set([...Object.keys(settings), ...this.known.keys()])) {
      const value = settings[key];
      const before = this.known.get(key);
      if (text(value) === before) continue;
      any = true;
      const was = entriesOf(key, before === undefined ? undefined : JSON.parse(before));
      const now = entriesOf(key, value);
      if (!this.known.has(key) && text(value) === text(this.defaults[key])) change.fill[key] = value;
      else if (was && now) {
        change.entries[key] = {
          put: [...now].filter(([id, entry]) => text(entry) !== text(was.get(id))),
          drop: [...was.keys()].filter((id) => !now.has(id)),
        };
      } else change.set[key] = value;
    }
    return any ? change : null;
  }

  /** sends what is new, if anything is; when it does not arrive, it goes along next time */
  async send(settings: Settings, post: (change: SettingsChange) => Promise<unknown>): Promise<void> {
    const change = this.changeOf(settings);
    if (!change) return;
    const before = new Map(this.known);
    for (const key of new Set([...Object.keys(settings), ...before.keys()])) this.known.set(key, text(settings[key]));
    try { await post(change); } catch (error) {
      for (const key of [...Object.keys(change.fill), ...Object.keys(change.set), ...Object.keys(change.entries)]) {
        if (before.has(key)) this.known.set(key, before.get(key)); else this.known.delete(key);
      }
      throw error;
    }
  }

  /** Takes over what another window changed; what was changed here and not sent yet stays. Gives the settings to show again. */
  take(settings: Settings, news: Settings): { taken: string[]; toShow: string[] } {
    const taken: string[] = [];
    for (const [key, value] of Object.entries(news)) {
      if (OWN.has(key) || text(settings[key]) !== this.known.get(key)) continue;
      settings[key] = value;
      this.known.set(key, text(value));
      taken.push(key);
    }
    return { taken, toShow: taken.filter((key) => !UNSEEN.has(key)) };
  }
}
