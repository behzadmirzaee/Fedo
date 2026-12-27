// When opening the «About and updates» page looks for a new version.
import type { UpdateState } from './types.js';

/** opening the page again within this time shows the answer it already has */
const FRESH_MS = 60_000;

/** a download, one that stopped halfway and an update that is ready to install stay as they are */
export function checksOnOpen({ status, checkedAt, failedDownload }: UpdateState, now: number): boolean {
  switch (status) {
    case 'checking':
    case 'downloading':
    case 'downloaded': return false;
    case 'error': return !failedDownload;
    default: return now - (checkedAt ?? 0) >= FRESH_MS;
  }
}
