// Files that open in the system's own program, after a question where one is needed.
import { t as tr } from './i18n.js';
import { askOpenFile } from './questions.js';
import { toast } from './toast.js';
import { basename } from './ui.js';

const api = window.api;

/** `sure`: Fedo made this file, or the person has been asked */
export async function openOutside(path: string, options: { sure?: boolean; from?: string }): Promise<void> {
  const answer = await api.openExternal(path, options);
  if (answer === 'ask' || answer === 'ask-network') { if (await maySurelyOpen(path, answer)) await openOutside(path, { sure: true }); return; }
  if (answer === 'missing') toast(tr('toast.fileNotFound', { name: basename(path) }), 'err');
  else if (answer !== 'opened') toast(tr('toast.fileNotOpened', { name: basename(path) }), 'err', { sub: answer.error });
}
/** asks before a link opens something that can run, or that is on another computer */
export async function maySurelyOpen(path: string, why: 'ask' | 'ask-network'): Promise<boolean> {
  const answer = await askOpenFile(path, why === 'ask-network');
  if (answer === 'folder') api.reveal(path);
  return answer === 'open';
}
