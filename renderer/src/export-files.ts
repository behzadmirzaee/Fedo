// Makes the HTML, PDF and ZIP files of a document.
import type { DocumentHost } from './document-host.js';
import { carryImages, docImages, resolveImage, settlePictures } from './document-pictures.js';
import { textOf } from './document-text.js';
import { pageRooms } from './block-room-plugin.js';
import { getEditorHTML, getView } from './editor.js';
import { shownImageWidths } from './export-images.js';
import type { ExportLook } from './export-options.js';
import { exportDocument } from './export.js';
import { reasonOf } from './file-error.js';
import { samePath } from './file-names.js';
import { t as tr } from './i18n.js';
import { tableSizings } from './table-columns.js';
import { toast } from './toast.js';
import type { SaveChoice, Tab } from './types.js';
import { basename, dirname } from './ui.js';

const api = window.api;

type ExportFile = SaveChoice['exports'][number];
/** builds the files and answers with the paths of those that worked */
export type ExportTo = (t: Tab, list: ExportFile[], look: ExportLook) => Promise<string[]>;

export function createExports(host: Pick<DocumentHost, 'settings' | 'setMode' | 'tabDir' | 'tabAlign'>): ExportTo {
  /** the document with its pictures copied into images/ and the text pointing there; withPdf adds a PDF copy */
  async function makeZip(t: Tab, zipPath: string, withPdf: boolean, look: ExportLook): Promise<string> {
    const name = basename(zipPath).replace(/\.zip$/i, '');
    let md = textOf(t);
    const entries = [];
    const taken = new Set();
    const byFile = new Map();
    for (const im of docImages(t, md)) {
      if (!im.abs) continue;
      let rel = byFile.get(im.abs.toLowerCase());
      if (!rel) {
        if (!(await api.stat(im.abs)).exists) continue;
        const clean = basename(im.abs).replace(/[\s#%?]+/g, '-');
        const dot = clean.lastIndexOf('.');
        const stem = dot > 0 ? clean.slice(0, dot) : clean, ext = dot > 0 ? clean.slice(dot) : '';
        let n = 1, file = clean;
        while (taken.has(file.toLowerCase())) file = `${stem}-${++n}${ext}`;
        taken.add(file.toLowerCase());
        rel = 'images/' + file;
        byFile.set(im.abs.toLowerCase(), rel);
        entries.push({ name: rel, path: im.abs });
      }
      md = md.split('(' + im.raw).join('(' + rel).split('src="' + im.raw + '"').join('src="' + rel + '"').split("src='" + im.raw + "'").join("src='" + rel + "'");
    }
    entries.unshift({ name: name + '.md', text: md });
    if (withPdf) {
      const tmp = zipPath + '.fedo-tmp.pdf';
      try {
        await exportDocument({ kind: 'pdf', layout: look.layout, html: getEditorHTML(t.crepe), tables: tableSizings(t.wys), imageWidths: shownImageWidths(t.wys), title: name, baseDir: host.tabDir(t), align: host.tabAlign(t), docPath: t.path, directPath: tmp, theme: look.theme, imgFrame: host.settings().imgFrame !== false });
        entries.push({ name: name + '.pdf', path: tmp, remove: true });
      } catch { /* the zip still goes out without the PDF */ }
    }
    const r = await api.makeZip(zipPath, entries);
    if (!r || !r.ok) throw new Error((r && r.error) || 'zip');
    return zipPath;
  }
  /** build HTML / PDF files; one toast at the end */
  async function exportTo(t: Tab, list: ExportFile[], look: ExportLook): Promise<string[]> {
    if (!list.length) return [];
    if (t.mode === 'source') host.setMode(t, 'wysiwyg');
    const made = [];
    for (const { kind, path: p, pdf = false } of list) {
      try {
        if (kind === 'zip') { made.push(await makeZip(t, p, pdf, look)); continue; }
        const out = await exportDocument({ kind, layout: look.layout, html: getEditorHTML(t.crepe), tables: tableSizings(t.wys), rooms: pageRooms(getView(t.crepe)), imageWidths: shownImageWidths(t.wys), title: basename(p).replace(/\.[^.]+$/, ''), baseDir: host.tabDir(t), align: host.tabAlign(t), docPath: p, directPath: p, theme: look.theme, imgFrame: host.settings().imgFrame !== false,
          pictureAt: (src) => resolveImage(t, src), picturesBeside: async (page) => { if (t.path && !samePath(dirname(t.path), dirname(p))) await carryImages(t.path, p, textOf(t)); return (await settlePictures(p, page)).content; } });
        if (out) made.push(out);
      } catch (e) { toast(tr('toast.exportKindFailed', { kind: kind.toUpperCase() }), 'err', { sub: reasonOf(e) }); }
    }
    return made;
  }
  return exportTo;
}
