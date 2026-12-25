// Addresses of files on this computer as Markdown writes them: `assets/my%20photo.png`.

/** `a%20b` → `a b`. A `%` that is not a code stays as it is: names such as «50%.png» are common. */
export const decodeAddress = (address: string): string => address.replace(/(?:%[0-9a-f]{2})+/gi, (codes) => {
  try { return decodeURIComponent(codes); } catch { return codes; }
});

/** the computer in `//server/share/…`; '' for a file on this one */
export const serverOf = (path: string): string => /^[\\/]{2}([^\\/]*)/.exec(path)?.[1]?.toLowerCase() ?? '';

const encode = (letter: string): string => `%${letter.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`;

/** A relative path as an address: Persian stays readable, and only what would end or change the address is encoded. */
export const addressOf = (path: string): string => path.replace(/[%#?()<>"\s]|&(?=#?\w+;)/g, encode);

/** the address in `![…](address)` or `src="address"`, with the signs around it and the escapes in it gone */
export const plainAddress = (written: string): string => written.replace(/^<|>$/g, '').replace(/\\([!-/:-@[-`{-~])/g, '$1');

const PICTURE = /!\[(?:\\.|[^\]\\])*\]\(\s*(<[^>\n]+>|(?:\\.|[^)\s\\])+)(?:\s+["'][^"']*["'])?\s*\)|<img\b[^>]*?\bsrc=["']([^"']+)["']/gi;

/** the addresses of the pictures in a Markdown text, each once and as it is written there */
export const pictureAddresses = (md: string): string[] =>
  [...new Set([...md.matchAll(PICTURE)].map((match) => match[1] ?? match[2] ?? '').filter(Boolean))];
