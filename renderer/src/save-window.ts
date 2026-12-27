// Fedo's own save window, and the questions that come after it.
import { createPlaces } from './save-places.js';
import { FILE_MEMORY_MAX } from './default-settings.js';
import type { DocumentHost } from './document-host.js';
import { docImages } from './document-pictures.js';
import { EXPORT_THEMES, exportLook } from './export-options.js';
import type { ExportLook } from './export-options.js';
import { turnField } from './field-direction.js';
import { fieldDragSelect } from './field-drag-select.js';
import { STAMP_RE, othersWith, posKey, samePath, suggestedName, timeStamp } from './file-names.js';
import { cleanName } from './name-from-text.js';
import { keepFocus } from './focus-back.js';
import { langDir, t as tr } from './i18n.js';
import { inkOf } from './label-ink.js';
import { decodeAddress, plainAddress } from './local-address.js';
import { markedName } from './marked-text.js';
import { noticeParts } from './notice.js';
import { askNamePresets, askOverwrite } from './questions.js';
import { withNewest } from './recent-map.js';
import { DEFAULT_NAME_PRESETS, SAVE_FORMATS, SAVE_KINDS, documentFormat } from './save-formats.js';
import type { SaveFormat } from './save-formats.js';
import { offeredFormats, readSaveMemory, withDocument } from './save-memory.js';
import type { SaveMemory, SavePlace } from './save-memory.js';
import { formerFolder, tabSynced, telegramConnected, telegramState } from './telegram.js';
import { dirOfText } from './text-direction.js';
import { toast } from './toast.js';
import type { SaveChoice, Tab } from './types.js';
import { ICON, basename, dirname, el, fa, mb } from './ui.js';

const api = window.api;

/** where and how to save; null when the person changed their mind */
export type AskSavePath = (t: Tab, as: boolean) => Promise<SaveChoice | null>;

function exportThemeSeg(state: { v: ExportLook['theme'] }): HTMLElement {
  const seg = el('div', { class: 'sg sv-theme' });
  const sw = { light: '#ffffff', fedo: 'var(--bg)', dark: '#1e1f22' };
  for (const v of EXPORT_THEMES) {
    seg.append(el('button', { type: 'button', 'data-v': v, title: tr('export.theme.' + v + 'Tip'), onclick: () => { state.v = v; paint(); } },
      el('span', { class: 'sv-sw', style: `background:${sw[v]}`, 'aria-hidden': 'true' }), tr('export.theme.' + v)));
  }
  const paint = () => seg.querySelectorAll('button').forEach((b) => { const on = b.dataset.v === state.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  paint();
  return seg;
}
/** a small white file sheet outlined in the format's colour, with the format written on it */
const fileGlyph = (f: SaveFormat): HTMLElement => el('span', { class: 'fg', 'aria-hidden': 'true' },
  el('span', { html: `<svg class="ft" viewBox="0 0 30 36"><path d="M4 1.5h14.5l9 9V31a3.5 3.5 0 0 1-3.5 3.5H4A3.5 3.5 0 0 1 .5 31V5A3.5 3.5 0 0 1 4 1.5z" fill="#fff" stroke="${f.color}" stroke-width="1.3"/><path d="M18.5 1.5V7a3.5 3.5 0 0 0 3.5 3.5h5.5" fill="none" stroke="${f.color}" stroke-width="1.3"/></svg>` }),
  el('span', { class: 'tag', style: `color:${f.color}` }, f.tag));

export function createSaveWindow(host: Pick<DocumentHost, 'settings' | 'update' | 'tabs' | 'appInfo' | 'openTelegramSettings'>): AskSavePath {
  async function editNamePresets(): Promise<void> {
    const names = await askNamePresets(host.settings().namePresets || DEFAULT_NAME_PRESETS, DEFAULT_NAME_PRESETS);
    if (names) host.update({ namePresets: names.map(cleanName).filter(Boolean).slice(0, 30) });
  }
  /** where the save window starts from: the last choice for a new document, unless this one is in Telegram already or was kept out of it */
  function startPlace(t: Tab, as: boolean): SavePlace {
    const last = host.settings().lastSavePlace ?? 'folder';
    if (tabSynced(t)) return last === 'telegram' && !as ? 'telegram' : 'both';
    return t.path || t.syncOnSave === false ? 'folder' : last;
  }
  /**
   * Fedo's own save window: name, ready-made names, time stamp, folder and one or more formats.
   * Resolves to { path, ext, folder, copies: [path], exports: [{ kind, path }], telegram } or null.
   * `path` is where the document itself now lives (Markdown or plain text); null when only exports were chosen.
   */
  function saveModal(t: Tab, as: boolean, memory: SaveMemory | null): Promise<SaveChoice | null> {
    return new Promise<SaveChoice | null>((resolve) => {
      const focusBack = keepFocus();
      const settings = host.settings();
      const appInfo = host.appInfo();
      let cur = t.path ? basename(t.path).replace(/\.[^.]+$/, '') : suggestedName(t).replace(/\.md$/, '');
      let stamp = STAMP_RE.test(cur);
      cur = cur.replace(STAMP_RE, '');
      const stampText = timeStamp();
      const imgs = docImages(t);
      const formats = SAVE_FORMATS.filter((f) => !f.needsImages || imgs.length);
      const picked = new Set(offeredFormats(memory, formats.map((f) => f.ext), documentFormat(t, host.settings().defaultExt)));
      const look: ExportLook = memory ?? exportLook(settings);

      const inp = el('input', { type: 'text', class: 'sv-name', dir: 'auto', lang: 'en', spellcheck: 'false', 'aria-label': tr('save.fileName'), id: 'sv-name' });
      inp.value = cur === tr('doc.untitled') ? '' : cur;
      inp.placeholder = tr('save.fileNamePlaceholder');
      const tail = el('span', { class: 'sv-tail', dir: 'ltr' });
      const nameBox = el('label', { class: 'sv-field', for: 'sv-name' }, inp, tail);
      // a file with the chosen name already in the folder: said here while typing, not only after «ذخیره» (the confirm stays)
      const existsWarn = el('div', { class: 'notice k-warn sv-notice', role: 'status', hidden: true });
      fieldDragSelect(nameBox, inp);
      // as in the design (both languages): «date and time» at the top right, the edit pencil at the top left
      const chips = el('div', { class: 'sv-chips', dir: 'rtl' });
      const names = el('div', { class: 'sv-names' });
      const stampBtn = el('button', { class: 'sv-chip sv-stamp', dir: langDir(), title: tr('save.stampTip'), 'aria-pressed': 'false',
        onclick: () => { stamp = !stamp; paint(); inp.focus(); } }, el('span', { class: 'ic', html: ICON.clock }), el('span', {}, tr('save.stamp')));
      const editBtn = el('button', { class: 'sv-chip icon sv-edit', title: tr('save.editPresets'), 'aria-label': tr('save.editPresets'), html: ICON.edit,
        onclick: async () => { ov.style.visibility = 'hidden'; await editNamePresets(); ov.style.visibility = ''; renderChips(); inp.focus(); } });
      chips.append(stampBtn, names, editBtn);
      // a ready-made name fills an empty field and replaces the selected part; with nothing selected it is
      // added where the caret is (with a space on each side where needed) instead of replacing the whole name
      const addPresetName = (n: string): void => {
        const v = inp.value;
        const a = inp.selectionStart ?? v.length, b = inp.selectionEnd ?? v.length;
        if (!v.trim() || (a === 0 && b === v.length)) { inp.value = n; inp.setSelectionRange(n.length, n.length); return; }
        const before = v.slice(0, a), after = v.slice(b);
        const text = (before && !/\s$/.test(before) ? ' ' : '') + n + (after && !/^\s/.test(after) ? ' ' : '');
        inp.value = before + text + after;
        const at = before.length + text.length - (after && !/^\s/.test(after) ? 1 : 0);
        inp.setSelectionRange(at, at);
      };
      let showAll = false;
      const renderChips = () => {
        names.innerHTML = '';
        const list = host.settings().namePresets || DEFAULT_NAME_PRESETS;
        const btns = list.map((n) => el('button', { class: 'sv-chip', dir: dirOfText(n) || 'auto', onmousedown: (e) => e.preventDefault(), onclick: () => { addPresetName(n); inp.focus(); paint(); } }, el('span', { 'data-ink': inkOf(n) }, markedName(n))));
        names.append(...btns);
        if (showAll) return;
        requestAnimationFrame(() => {
          const rows = () => new Set(btns.filter((b) => !b.hidden).map((b) => b.offsetTop).concat(more.isConnected ? [more.offsetTop] : [])).size;
          const more = el('button', { class: 'sv-chip sv-more', onclick: () => { showAll = true; renderChips(); } });
          if (rows() <= 3) return;
          const tops = [...new Set(btns.map((b) => b.offsetTop))].sort((a, b) => a - b);
          btns.forEach((b) => { if (b.offsetTop > tops[2]) b.hidden = true; });
          names.append(more);
          const hiddenCount = () => btns.filter((b) => b.hidden).length;
          more.textContent = tr('save.moreNames', { n: fa(hiddenCount()) });
          for (let i = btns.length - 1; i >= 0 && rows() > 3; i--) {
            if (btns[i].hidden) continue;
            btns[i].hidden = true;
            more.textContent = tr('save.moreNames', { n: fa(hiddenCount()) });
          }
        });
      };
      renderChips();

      const places = createPlaces({
        folder: t.path ? dirname(t.path) : formerFolder(t) || settings.lastSaveDir || appInfo?.documents || '',
        desktop: appInfo?.desktop, documents: appInfo?.documents,
        place: startPlace(t, as), needsFolder: !!t.path,
        changed: () => paint(), connect: () => done({ connect: true }),
      });

      const fmts = el('div', { class: 'sv-formats', role: 'group', 'aria-label': tr('save.formatsLabel'), style: `--n:${formats.length}` });
      for (const f of formats) {
        fmts.append(el('button', { class: 'sv-fmt', role: 'checkbox', 'data-ext': f.ext, onclick: () => {
          if (picked.has(f.ext)) { if (picked.size > 1) picked.delete(f.ext); else { toast(tr('save.minOneFormat'), 'info'); return; } } else picked.add(f.ext);
          paint();
        }, title: f.sub }, el('span', { class: 'ck', html: ICON.check }), fileGlyph(f), el('span', { class: 'nm' }, f.label)));
      }
      const layout = { v: look.layout };
      const pdfSeg = el('div', { class: 'sg' });
      for (const [v, l, tip] of [['continuous', tr('pdf.continuous'), tr('pdf.continuousTip')], ['pages', tr('pdf.pages'), tr('pdf.pagesTip')]] as const) {
        pdfSeg.append(el('button', { 'data-v': v, title: tip, onclick: () => { layout.v = v; paint(); } }, l));
      }
      // each option row names the formats it changes, with their coloured tags, so «رنگ خروجی» clearly means PDF, HTML or the zip's PDF
      const fmtTag = (ext: string): HTMLElement => { const f = SAVE_FORMATS.find((x) => x.ext === ext); return el('span', { class: 'sv-ftag', dir: 'ltr', style: `--c:${f.color}` }, f.tag); };
      const optRow = (title: string, tags: HTMLElement, note: HTMLElement | null, control: HTMLElement): HTMLElement => el('div', { class: 'sv-orw' },
        el('span', { class: 'sv-ol' }, el('span', { class: 'sv-olt' }, el('span', {}, title), tags), note), control);
      const pdfNote = el('small', {});
      const pdfRow = optRow(tr('save.pdfLayout'), el('span', { class: 'sv-tags' }, fmtTag('pdf')), pdfNote, pdfSeg);
      const theme = { v: look.theme };
      const themeTags = el('span', { class: 'sv-tags' });
      const themeRow = optRow(tr('export.theme'), themeTags, null, exportThemeSeg(theme));
      // what goes into the zip: the text, images/ (count and size), an optional PDF; pictures not found are named
      const zip = { pdf: memory?.zipPdf ?? !!settings.zipPdf };
      const zipPdfAtStart = zip.pdf;
      const zipCk = el('button', { class: 'sv-ck' + (zip.pdf ? ' on' : ''), role: 'checkbox', 'aria-checked': String(zip.pdf), html: ICON.check,
        onclick: () => { zip.pdf = !zip.pdf; zipCk.classList.toggle('on', zip.pdf); zipCk.setAttribute('aria-checked', String(zip.pdf)); paint(); } });
      const zipMd = el('span', { dir: 'ltr' });
      const zipImgs = el('small', {});
      const zipWarn = el('div', { class: 'notice k-warn sv-notice', role: 'status', hidden: true });
      const zipBox = el('div', { class: 'sv-zip', hidden: true },
        el('div', { class: 'sv-zip-h' }, tr('save.zip.inside')),
        el('div', { class: 'sv-zip-f' }, el('span', { class: 'ic', html: ICON.page }), zipMd),
        el('div', { class: 'sv-zip-f' }, el('span', { class: 'ic', html: ICON.folder }), el('span', { dir: 'ltr' }, 'images/\u200E'), zipImgs),
        el('label', { class: 'sv-zip-pdf', onclick: (e) => { if (!zipCk.contains(e.target)) zipCk.click(); } }, zipCk, el('span', {}, tr('save.zip.pdf'), el('span', { class: 'mut' }, ' · ' + tr('save.zip.pdfHint')))),
        zipWarn);
      if (imgs.length) {
        Promise.all(imgs.map(async (im) => ({ ...im, st: im.abs ? await api.stat(im.abs).catch(() => ({ exists: false, size: 0 })) : { exists: false, size: 0 } }))).then((list) => {
          const found = new Map();
          for (const x of list) if (x.st.exists) found.set(x.abs.toLowerCase(), x.st.size || 0);
          const size = [...found.values()].reduce((a, b) => a + b, 0);
          zipImgs.textContent = tr('save.zip.images', { n: fa(found.size), size: size < 1048576 ? tr('save.zip.kb', { n: fa(Math.max(1, Math.round(size / 1024))) }) : tr('save.zip.mb', { n: mb(size) }) });
          const missing = list.filter((x) => !x.st.exists).map((x) => basename(decodeAddress(plainAddress(x.raw))));
          zipWarn.hidden = !missing.length;
          zipWarn.replaceChildren(...noticeParts({ kind: 'warn', title: tr('save.zip.missing', { n: fa(missing.length), names: missing.slice(0, 3).join(tr('common.listSep')) }) }));
        });
      }
      const optsBox = el('div', { class: 'sv-opts' }, pdfRow, themeRow, zipBox);
      const summary = el('span', { class: 'sv-summary' });
      let taken: string[] = [];
      let existsAsk = 0;
      const okBtn = el('button', { class: 'btn primary' }, tr('common.save'));

      const fullName = () => { const n = cleanName(inp.value); return n ? n + (stamp ? '-' + stampText : '') : ''; };
      const order = () => SAVE_FORMATS.map((f) => f.ext).filter((x) => picked.has(x));
      function paint() {
        tail.textContent = stamp ? '-' + stampText : '';
        stampBtn.classList.toggle('on', stamp); stampBtn.setAttribute('aria-pressed', String(stamp));
        fmts.querySelectorAll<HTMLElement>('.sv-fmt').forEach((b) => { const on = picked.has(b.dataset.ext); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
        pdfRow.hidden = !picked.has('pdf');
        const themed = ['pdf', 'zip', 'html'].filter((x) => picked.has(x) && (x !== 'zip' || zip.pdf));
        themeRow.hidden = !themed.length;
        themeTags.replaceChildren(...themed.map(fmtTag));
        zipBox.hidden = !picked.has('zip');
        optsBox.hidden = pdfRow.hidden && themeRow.hidden && zipBox.hidden;
        pdfNote.textContent = layout.v === 'pages' ? tr('pdf.pagesTip') : tr('pdf.continuousDesc');
        zipMd.textContent = (fullName() || tr('save.fileNamePlaceholder')) + '.md';
        pdfSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === layout.v));
        const n = picked.size;
        const docKind = order().find((x) => SAVE_KINDS.has(x));
        const toTelegram = places.toTelegram();
        const kept = !!docKind || (toTelegram && !t.path);
        okBtn.textContent = n > 1 ? tr('save.saveNFiles', { n: fa(n) }) : kept ? tr('common.save') : picked.has('zip') ? tr('save.zip.make') : tr('save.exportBtn');
        summary.textContent = !kept ? tr('save.exportOnlySummary') : !docKind ? tr('save.exportAndTelegram')
          : n > 1 ? tr('save.withMoreSummary', { fmt: docKind === 'md' ? 'Markdown' : tr('save.format.txt'), n: fa(n - 1) }) : '';
        summary.classList.toggle('w', !kept);
        // Telegram alone gets the Markdown; the formats chosen for a folder are kept for when one is chosen again
        const noFolder = !places.toFolder();
        fmtHint.textContent = noFolder ? tr('save.telegramFormat') : imgs.length ? tr('save.zip.hint', { n: fa(imgs.length) }) : tr('save.multiFormatHint');
        if (noFolder) {
          fmts.querySelectorAll<HTMLButtonElement>('.sv-fmt').forEach((b) => { const on = b.dataset.ext === 'md'; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
          optsBox.hidden = true;
          okBtn.textContent = tr('save.toTelegram');
          summary.textContent = tr('save.noFile');
          summary.classList.remove('w');
        }
        fmts.querySelectorAll<HTMLButtonElement>('.sv-fmt').forEach((b) => { b.disabled = noFolder && b.dataset.ext !== 'md'; });
        paintTaken();
        turnField(inp);
        okBtn.disabled = !cleanName(inp.value) || (!noFolder && !places.folder());
        checkTaken();
      }
      const targets = () => {
        const name = fullName();
        const folder = places.folder();
        if (!name || !folder || !places.toFolder()) return [];
        const sep = folder.includes('\\') ? '\\' : '/';
        return order().map((x) => folder.replace(/[\\/]+$/, '') + sep + name + '.' + x).filter((p) => !samePath(p, t.path));
      };
      function paintTaken() {
        existsWarn.hidden = !taken.length;
        nameBox.classList.toggle('warn', taken.length > 0);
        if (taken.length) {
          existsWarn.replaceChildren(...noticeParts({ kind: 'warn', title: taken.length === 1 ? tr('save.existsInline', { name: taken[0] }) : tr('save.existsInlineMany', { n: fa(taken.length) }) }));
          summary.textContent = taken.length === 1 ? tr('save.replaceOne') : tr('save.replaceMany', { n: fa(taken.length) });
          summary.classList.add('w');
        }
        summary.title = summary.textContent;
      }
      // ask the disk after typing settles; an older answer never overwrites a newer one
      let takenT = 0;
      function checkTaken() {
        clearTimeout(takenT);
        takenT = window.setTimeout(async () => {
          const ask = ++existsAsk;
          const found = [];
          for (const p of targets()) {
            const st = await api.stat(p).catch(() => ({ exists: false }));
            if (st.exists) found.push(basename(p));
          }
          if (ask !== existsAsk) return;
          const changed = found.join('|') !== taken.join('|');
          taken = found;
          if (changed) paint();
        }, 250);
      }
      const done = (v: SaveChoice | null): void => { ov.remove(); document.removeEventListener('keydown', onKey, true); focusBack(); resolve(v); };
      const submit = () => {
        const name = fullName();
        const folder = places.folder();
        const telegram = telegramConnected() ? places.toTelegram() : undefined;
        if (!name) return;
        if (!places.toFolder()) { done({ path: null, name, telegram, copies: [], exports: [] }); return; }
        if (!folder) return;
        const sep = folder.includes('\\') ? '\\' : '/';
        const at = (x: string): string => folder.replace(/[\\/]+$/, '') + sep + name + '.' + x;
        const list = order();
        const docKind = list.find((x) => SAVE_KINDS.has(x)) || null;
        // a choice changed here is also where files with no memory of their own start from; one only remembered isn't
        if (layout.v !== look.layout) settings.pdfLayout = layout.v;
        if (theme.v !== look.theme) settings.exportTheme = theme.v;
        if (zip.pdf !== zipPdfAtStart) settings.zipPdf = zip.pdf;
        done({
          path: docKind ? at(docKind) : null, ext: docKind, folder, name, telegram,
          copies: list.filter((x) => SAVE_KINDS.has(x) && x !== docKind).map(at),
          exports: list.filter((x) => !SAVE_KINDS.has(x)).map((kind) => ({ kind, path: at(kind), pdf: kind === 'zip' ? zip.pdf : undefined })),
          memory: { formats: list, layout: layout.v, theme: theme.v, zipPdf: zip.pdf },
        });
      };
      okBtn.addEventListener('click', submit);
      inp.addEventListener('input', paint);
      const onKey = (e: KeyboardEvent): void => {
        if (ov.style.visibility === 'hidden') return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
        if (e.key === 'Enter' && document.activeElement === inp) { e.preventDefault(); e.stopPropagation(); submit(); }
      };
      const fmtHint = el('span', { class: 'sv-hint' });
      const lbl = (text: string, extra?: HTMLElement): HTMLElement => el('div', { class: 'sv-label' }, el('span', {}, text), extra || null);
      const box = el('div', { class: 'modal save-modal', dir: langDir(), role: 'dialog', 'aria-label': as ? tr('menu.file.saveAs') : tr('common.save') },
        el('div', { class: 'm-body' },
          el('h3', {}, as ? tr('menu.file.saveAs') : tr('save.docTitle')),
          el('div', { class: 'sv-block' }, lbl(tr('save.fileName')), nameBox, existsWarn, chips),
          el('div', { class: 'sv-block' }, lbl(tr(telegramState().enabled ? 'save.places' : 'save.folder'), el('button', { class: 'sv-link', title: tr('save.nativeDialogTip'), onclick: () => done({ native: true }) }, tr('save.nativeDialog'))), places.node),
          el('div', { class: 'sv-block' }, lbl(tr('save.format'), fmtHint), fmts, optsBox)),
        el('div', { class: 'row' }, summary, el('button', { class: 'btn', onclick: () => done(null) }, tr('common.cancel')), okBtn));
      const ov = el('div', { class: 'overlay' }, box);
      ov.addEventListener('mousedown', (e) => { if (e.target === ov) done(null); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(ov);
      paint();
      inp.focus(); inp.select();
    });
  }
  async function askSavePath(t: Tab, as: boolean): Promise<SaveChoice | null> {
    let memory = t.path ? withDocument(readSaveMemory(host.settings().saveMemory[posKey(t.path)]), documentFormat(t, host.settings().defaultExt)) : null;
    for (;;) {
      const r = await saveModal(t, as, memory);
      if (!r) return null;
      memory = r.memory ?? memory;
      if (r.connect) { host.openTelegramSettings(); return null; }
      if (r.native) { const p = await api.saveDialog(suggestedName(t)); return p ? { path: p, ext: /\.txt$/i.test(p) ? 'txt' : 'md', copies: [], exports: [] } : null; }
      const all = [r.path, ...r.copies, ...r.exports.map((x) => x.path)].filter(Boolean);
      const taken = [];
      for (const p of all) {
        if (samePath(p, t.path)) continue;
        const ex = await api.stat(p).catch(() => ({ exists: false }));
        if (ex.exists) taken.push(p);
      }
      if (taken.length && !await askOverwrite(taken, (p) => othersWith(host.tabs(), p, t).length > 0)) continue;
      const file = r.path ?? t.path;
      if (file && r.memory) host.settings().saveMemory = withNewest(host.settings().saveMemory, posKey(file), r.memory, FILE_MEMORY_MAX);
      const lastSavePlace: SavePlace = !r.folder ? 'telegram' : r.telegram ? 'both' : 'folder';
      host.update({ ...(r.folder ? { lastSaveDir: r.folder } : null), ...(r.telegram !== undefined && !t.path ? { lastSavePlace } : null) });
      return r;
    }
  }
  return askSavePath;
}
