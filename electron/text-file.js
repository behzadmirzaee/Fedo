// Reads the bytes of a text file. Old Persian files are often Windows-1256 or UTF-16: read as UTF-8 they are
// unreadable, and saving them that way destroys the text.

const UNREADABLE = '\uFFFD';
/** share of the odd bytes that are 0 (Latin, spaces) or 6 (Arabic letters) in UTF-16 text without a BOM */
const UTF16_SHARE = 0.9;

/** @param {Uint8Array} bytes */
function utf16WithoutBom(bytes) {
  if (bytes.length < 4 || bytes.length % 2) return null;
  const end = Math.min(bytes.length, 4096);
  /** @param {number} first */
  const share = (first) => {
    let high = 0;
    for (let i = first; i < end; i += 2) if (bytes[i] === 0 || bytes[i] === 6) high++;
    return high / (end / 2);
  };
  if (!bytes.subarray(0, end).includes(0)) return null;
  if (share(1) > UTF16_SHARE && share(0) < 0.1) return 'utf-16le';
  return share(0) > UTF16_SHARE && share(1) < 0.1 ? 'utf-16be' : null;
}
/** @param {string} text @param {RegExp} what */
const count = (text, what) => text.match(what)?.length ?? 0;

/**
 * `encoding` is 'utf-8' for the usual file; 'damaged' is UTF-8 in which some letters cannot be read.
 * @param {Uint8Array} bytes
 * @returns {{ content: string, encoding: 'utf-8' | 'utf-16' | 'windows-1256' | 'damaged' }}
 */
function readText(bytes) {
  const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : utf16WithoutBom(bytes);
  if (bom) return { content: new TextDecoder(bom).decode(bytes), encoding: 'utf-16' };
  // the BOM stays in the text: it goes back into the file on saving
  try { return { content: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), encoding: 'utf-8' }; } catch { /* not UTF-8, or not all of it */ }
  if (bytes.includes(0)) throw new Error('ENOTTEXT: not a text file');
  const content = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  // eslint-disable-next-line no-control-regex -- everything above ASCII
  const letters = count(content, /[^\x00-\x7F]/g);
  if (letters > 2 * count(content, new RegExp(UNREADABLE, 'g'))) return { content, encoding: 'damaged' };
  return { content: new TextDecoder('windows-1256').decode(bytes), encoding: 'windows-1256' };
}

module.exports = { readText };
