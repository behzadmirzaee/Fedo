// What the save window remembers for each file: its formats, and how its exports look. No DOM, no app state.
import { EXPORT_LAYOUTS, EXPORT_THEMES } from './export-options.js';
import type { ExportLook } from './export-options.js';

/** one file's last choices in the save window */
export interface SaveMemory extends ExportLook {
  formats: string[];
  zipPdf: boolean;
}

/** where the last new document went; the next one starts from there */
export type SavePlace = 'folder' | 'telegram' | 'both';

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** What was stored for a file, or null when there is nothing usable (the settings file can be edited by hand). */
export function readSaveMemory(stored: unknown): SaveMemory | null {
  if (!isRecord(stored) || !Array.isArray(stored.formats)) return null;
  const formats = stored.formats.filter((x): x is string => typeof x === 'string');
  const layout = EXPORT_LAYOUTS.find((x) => x === stored.layout);
  const theme = EXPORT_THEMES.find((x) => x === stored.theme);
  if (!formats.length || !layout || !theme) return null;
  return { formats, layout, theme, zipPdf: stored.zipPdf === true };
}

/** The remembered formats the window can offer now; `fallback` when none of them is (a zip needs pictures). */
export function offeredFormats(memory: SaveMemory | null, offered: readonly string[], fallback: string): string[] {
  const usable = memory?.formats.filter((x) => offered.includes(x)) ?? [];
  return usable.length ? usable : [fallback];
}

/** The document itself is always among the formats to start from, also when only exports were made last time. */
export function withDocument(memory: SaveMemory | null, documentFormat: string): SaveMemory | null {
  return memory && { ...memory, formats: [...new Set([documentFormat, ...memory.formats])] };
}
