import { langDir } from './i18n.js';
import type { TextDir } from './text-direction.js';

const TABLE_NODES: ReadonlySet<string> = new Set(['table', 'table_header_row', 'table_row', 'table_header', 'table_cell']);

/** Whether an editor node is a table or one of its boxes (not the text inside a cell). */
export const isTableNode = (name: string): boolean => TABLE_NODES.has(name);

/** The side every table starts from in «خودکار»: the right in the Persian interface (#100); null = by its text. */
export const defaultTableDir = (): TextDir | null => (langDir() === 'rtl' ? 'rtl' : null);
