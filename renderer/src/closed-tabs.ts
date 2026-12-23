// Closed tabs and windows that Ctrl+Shift+T can bring back. The list itself lives in the main process
// (electron/closed.js), because it is shared by all windows and outlives them.
import * as z from 'zod/mini';
import { t as tr } from './i18n.js';
import { DraftId, GroupId } from './ids.js';

const ClosedTab = z.object({
  /** where its unsaved text waits */
  draft: z.nullish(DraftId),
  path: z.nullish(z.string()),
  /** the text itself, for a document without a file whose draft is gone */
  content: z.nullish(z.string()),
  title: z.nullish(z.string()),
  index: z.number(),
  mode: z.nullish(z.string()),
  align: z.nullish(z.string()),
  group: z.nullish(z.object({ id: GroupId, name: z.string(), color: z.string() })),
  telegramId: z.nullish(z.string()),
  fromTelegram: z.nullish(z.boolean()),
  lightImages: z.nullish(z.boolean()),
});
export type ClosedTab = z.infer<typeof ClosedTab>;

export function parseClosedTab(raw: unknown): ClosedTab | null {
  const read = ClosedTab.safeParse(raw);
  return read.success ? read.data : null;
}

const ClosedState = z.object({ count: z.number(), window: z.boolean() });
let state: z.infer<typeof ClosedState> = { count: 0, window: false };

/** what the main process says about its list */
export function setClosedState(raw: unknown): void {
  const read = ClosedState.safeParse(raw);
  if (read.success) state = read.data;
}

/** the menu item; it says whether a tab or a whole window comes back */
export const reopenMenuItem = (): { icon: string; label: string; key: string; disabled: boolean; run: () => void } => ({
  icon: '', label: tr(state.window ? 'tabs.reopenWindow' : 'tabs.reopenClosed'), key: 'Ctrl+Shift+T', disabled: !state.count,
  run: () => { void window.api.reopenClosed(); },
});
