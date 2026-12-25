// A document with pictures travels as one ZIP: its Markdown and an images folder the text points at.
// Here it is packed for Telegram, and unpacked again when it is opened from there.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const { zipSync, unzipSync, strToU8, strFromU8 } = require('fflate');
const { MAX_DOWNLOAD } = require('./client');
const { imageRefs, imagePath, pointImages } = require('./images');

const fsp = fs.promises;
const FOLDER = 'images/';
/** room for the ZIP's own lists beside what is in it */
const LIMIT = MAX_DOWNLOAD - 256 * 1024;
/** nothing Fedo packs is larger than this once unpacked */
const UNPACKED_MAX = 64 * 1024 * 1024;

/**
 * @typedef {import('./shrink').Copy} Copy
 * @typedef {{ name: string, raw: string, small: boolean }} PackedImage `raw` is its address in the document, `small` a reduced copy
 * @typedef {{ name: string, why: 'missing' | 'unreadable' | 'space' }} SkippedImage
 * @typedef {{ zip: Uint8Array<ArrayBuffer> | null, print: string, images: PackedImage[], skipped: SkippedImage[] }} Bundle
 *   `zip` is null when no picture could go along; `print` changes with anything inside
 */

/** @param {string | Uint8Array} data */
const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');
/** @param {string} file */
const isFile = (file) => fsp.stat(file).then((stat) => stat.isFile(), () => false);
/**
 * @param {string} name
 * @param {(name: string) => boolean} isTaken
 */
function freeName(name, isTaken) {
  const { name: stem, ext } = path.parse(name);
  let free = name;
  for (let n = 2; isTaken(free); n++) free = `${stem}-${n}${ext}`;
  return free;
}

/**
 * The document's picture files, each once, with the first address that names it.
 * @param {string} md
 * @param {string | null} folder
 */
function picturesOf(md, folder) {
  /** @type {Map<string, string>} */
  const found = new Map();
  for (const { raw } of imageRefs(md)) {
    const file = imagePath(raw, folder);
    if (file && !found.has(file)) found.set(file, raw);
  }
  return found;
}

/**
 * @param {{ md: string, name: string, folder: string | null, shrink: (file: string) => Promise<Copy> }} doc
 * @returns {Promise<Bundle | null>} null for a document without pictures of its own
 */
async function pack({ md, name, folder, shrink }) {
  const pictures = picturesOf(md, folder);
  if (!pictures.size) return null;
  /** @type {SkippedImage[]} */
  const skipped = [];
  /** @type {(PackedImage & { file: string, bytes: Buffer })[]} */
  let images = [];
  for (const [file, raw] of pictures) {
    if (!await isFile(file)) { skipped.push({ name: path.basename(file), why: 'missing' }); continue; }
    /** @type {Copy} */
    let copy;
    try { copy = await shrink(file); } catch (e) {
      // the system's own errors have a code: the file is locked, not allowed, or only in the cloud. Anything else ends the work.
      if (!(e instanceof Error && 'code' in e)) throw e;
      skipped.push({ name: path.basename(file), why: 'unreadable' });
      continue;
    }
    const stem = path.parse(file).name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'image';
    const free = freeName(stem + copy.ext, (x) => images.some((im) => im.name.toLowerCase() === (FOLDER + x).toLowerCase()));
    images.push({ name: FOLDER + free, raw, small: copy.small, file, bytes: copy.bytes });
  }
  let total = Buffer.byteLength(md) + images.reduce((sum, im) => sum + im.bytes.length, 0);
  while (total > LIMIT && images.length) {
    const largest = images.reduce((a, b) => (b.bytes.length > a.bytes.length ? b : a));
    images = images.filter((im) => im !== largest);
    total -= largest.bytes.length;
    skipped.push({ name: path.basename(largest.file), why: 'space' });
  }
  const nameFor = new Map(images.map((im) => [im.file, im.name]));
  const text = pointImages(md, ({ raw }) => nameFor.get(imagePath(raw, folder) ?? '') ?? null);
  const print = sha1([text, ...images.map((im) => im.name + sha1(im.bytes))].join('\0'));
  /** @type {Record<string, [Uint8Array, { level: 0 | 6 }]>} */
  const entries = { [name]: [strToU8(text), { level: 6 }] };
  for (const im of images) entries[im.name] = [new Uint8Array(im.bytes), { level: 0 }];
  return { zip: images.length ? new Uint8Array(zipSync(entries)) : null, print, images: images.map(({ name: at, raw, small }) => ({ name: at, raw, small })), skipped };
}

/** @param {Buffer} bytes */
const isZip = (bytes) => bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4]));

/**
 * A document from Telegram as text for the editor. A picture whose original is still on this computer is shown from
 * there; the others are put into `store`.
 * @param {Buffer} bytes
 * @param {{ images: PackedImage[], folder: string | null, store: string }} known `folder` is where the document used to live
 * @returns {Promise<{ content: string, light: boolean } | null>} `light`: some pictures are the reduced copies
 */
async function unpack(bytes, { images, folder, store }) {
  const files = unzipSync(new Uint8Array(bytes), { filter: (file) => file.originalSize <= UNPACKED_MAX && /^(?:images\/)?[^/\\]+$/.test(file.name) });
  const main = Object.keys(files).find((name) => !name.startsWith(FOLDER));
  if (!main) return null;
  /** @type {Map<string, string>} */
  const addresses = new Map();
  let light = false;
  for (const name of Object.keys(files).filter((x) => x.startsWith(FOLDER))) {
    const known = images.find((im) => im.name === name);
    const original = known ? imagePath(known.raw, folder) : null;
    if (known && original && await isFile(original)) {
      addresses.set(name, imagePath(known.raw, null) ? known.raw : pathToFileURL(original).href);
      continue;
    }
    await fsp.mkdir(store, { recursive: true });
    const file = path.join(store, path.basename(name));
    await fsp.writeFile(file, files[name]);
    addresses.set(name, pathToFileURL(file).href);
    light ||= known?.small ?? true;
  }
  return { content: pointImages(strFromU8(files[main]), ({ raw }) => addresses.get(raw) ?? null), light };
}

/**
 * The document got a folder: pictures from Telegram move into its assets, and the others are named from there again.
 * @param {string} md
 * @param {{ images: PackedImage[], store: string, folder: string }} place `folder` is the document's new one
 */
async function settle(md, { images, store, folder }) {
  const assets = path.join(folder, 'assets');
  /** @type {Map<string, string>} */
  const addresses = new Map();
  for (const [file] of picturesOf(md, null)) {
    if (path.dirname(file) === path.normalize(store)) {
      const bytes = await fsp.readFile(file).catch(() => null);
      if (!bytes) continue;
      await fsp.mkdir(assets, { recursive: true });
      const name = freeName(path.basename(file), (x) => {
        const there = path.join(assets, x);
        return fs.existsSync(there) && !fs.readFileSync(there).equals(bytes);
      });
      await fsp.writeFile(path.join(assets, name), bytes);
      addresses.set(file, `assets/${name}`);
      continue;
    }
    const known = images.find((im) => !imagePath(im.raw, null) && imagePath(im.raw, folder) === file);
    if (known) addresses.set(file, known.raw);
  }
  return pointImages(md, ({ raw }) => addresses.get(imagePath(raw, null) ?? '') ?? null);
}

module.exports = { pack, unpack, settle, picturesOf, isZip };
