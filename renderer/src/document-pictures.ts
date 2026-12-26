// The pictures a document points at: where they are, and keeping them beside its file.
import { addressOf, decodeAddress, pictureAddresses, plainAddress } from './local-address.js';
import { t as tr } from './i18n.js';
import { toast } from './toast.js';
import type { Tab } from './types.js';
import { dirname, fa } from './ui.js';

const api = window.api;

export function toFileURL(p: string): string {
  const norm = p.replace(/\\/g, '/');
  return 'file://' + (norm.startsWith('/') ? '' : '/') + encodeURI(norm).replace(/#/g, '%23').replace(/\?/g, '%3F');
}
/** a file's full address, safe inside `![](…)` */
export const fileAddress = (path: string): string => toFileURL(path).replace(/[()]/g, addressOf);
export function resolveImage(t: Tab, url: string): string {
  if (!url || /^(https?:|data:|blob:|file:)/i.test(url)) return url;
  if (/^[a-zA-Z]:[\\/]/.test(url) || url.startsWith('/')) return toFileURL(url);
  if (t.path) return toFileURL(dirname(t.path) + '/' + decodeAddress(url));
  return url;
}
/** pictures of the document that live on this computer: { raw (as written in the text), abs (its file, or null) } */
export function docImages(t: Tab, md = t.md): { raw: string; abs: string | null }[] {
  const out = [];
  for (const raw of pictureAddresses(md)) {
    const src = plainAddress(raw);
    if (/^(https?:|data:|blob:|mailto:)/i.test(src)) continue;
    let abs = null;
    if (/^file:/i.test(src)) abs = decodeAddress(src.replace(/^file:\/*/i, ''));
    else if (/^[a-zA-Z]:[\\/]/.test(src) || src.startsWith('/')) abs = decodeAddress(src);
    else if (t.path) abs = dirname(t.path) + '/' + decodeAddress(src);
    if (abs && !/^[a-zA-Z]:/.test(abs) && !abs.startsWith('/')) abs = '/' + abs;
    out.push({ raw, abs });
  }
  return out;
}
/** pictures pasted before the document had a file go beside it (#149) */
export const settlePictures = async (path: string, md: string): Promise<{ content: string; left: number }> =>
  (/[\\/]images[\\/]/.test(md) ? api.settleImages(path, md).catch(() => ({ content: md, left: 0 })) : { content: md, left: 0 });
/** «save as» into another folder: copy the pictures the text points at with relative paths (assets/…) next to the new file (#39) */
export async function carryImages(oldPath: string, newPath: string, md: string): Promise<void> {
  const rels = [];
  for (const raw of pictureAddresses(md)) {
    let src = plainAddress(raw);
    if (!src || /^([a-z][a-z0-9+.-]*:|\/|\\)/i.test(src)) continue; // web, data:, file:, C:\…, /abs
    src = decodeAddress(src.split(/[?#]/)[0]);
    if (!rels.includes(src)) rels.push(src);
  }
  if (!rels.length) return;
  const r = await api.copyRelative(dirname(oldPath), dirname(newPath), rels).catch(() => null);
  if (r && r.missing && r.missing.length) toast(tr('save.imagesNotCarried', { n: fa(r.missing.length) }), 'warn', { sub: tr('save.imagesNotCarriedHint') });
}
