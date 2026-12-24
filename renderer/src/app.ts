// Neveshtar renderer: tabs, files, sidebar, themes, settings, shortcuts
import { insert } from '@milkdown/kit/utils';
import {
  createEditor, setMarkdown, documentMarkdown, getView, headingsFromView, jumpTo,
  createSource, setForcedDir, sourceHeadings, getEditorHTML, headingBackspace,
  readOnlyComp,
} from './editor.js';
import { TextSelection, AllSelection } from '@milkdown/kit/prose/state';
import { createHistoryPanel } from './history.js';
import { applyColor, handleTableKey, openColorPanel, openEditorMenu, runTableTool, tableCommands } from './context.js';
import { hideWholeTableBar, paintColumnAlign, syncTableTools, type WholeTableActions } from './table-whole.js';
import { selectAllInReadOnlyTable, selectAllInTable } from './table-select-all.js';
import { tableToolFrom } from './table-tools.js';
import { redrawDiagrams } from './code-block.js';
import { remeasureTables, tableSizings } from './table-columns.js';
import { openDrawnBlockMenu } from './code-block-menu.js';
import { typingOpts } from './typing.js';
import { TEXT_COLORS, BG_COLORS } from './textcolor.js';
import { DEFAULT_PINS } from './emoji.js';
import { ensure, mix } from './contrast.js';
import { DEFAULTS, DOC_KEYS, FEDO_DOC, OUTLINE_MAX_LINES, OUTLINE_NUM_FORMATS, FILE_MEMORY_MAX, RECENT_MAX } from './default-settings.js';
import { DEFAULT_EN_FONT, FONTS, faOnly, fontStack, loadSystemFonts } from './fonts.js';
import { fuzzyScore } from './fuzzy.js';
import { HEADING_DIGIT_GAP_MS, headingAfterStep, headingDigitFromCode, headingIndexAt, headingIndexForParts, headingLetter, headingNumbers, headingStepFromKey, isHeadingDot, nextHeadingSequence, type HeadingDigitSeq, type HeadingSeqKey } from './heading-nav.js';
import { LOGOS } from './logos.js';
import { countWords, htmlForClipboard, plainForClipboard } from './markdown-text.js';
import { closeGaps, rangesOf, selectedTextOf } from './pieces-selection.js';
import { sourceSelectionText } from './source-mouse-selection.js';
import { MORE_THEMES, THEMES, moreThemeCss } from './theme-catalog.js';
import { installSelectionBar } from './selbar.js';
import { installKeyboardLang } from './kbdlang.js';
import { openTranslate, closeTranslate, googleSearch, LANGS, GOOGLE_ICON, TRANSLATE_ICON } from './translate.js';
import { attachSafeBar, closeSafeBar } from './safe-bar.js';
import { initFedora, aiOn, openFedora, openTopFedora, closeFedora, marksPlugin, toolbarIcon, aiName, aiIconHTML, paintBrand, loadMarks, persistMarks,
  markCount, marksPanel, noteDocChange, noteChangeForName, nameChips, RENAME_AI_ICON, aiRenameOn, openDocFedora, reviewPlugin, outIcon, registerSlot, runSlot, settingsSection as fedoraSettings } from './fedora.js';
import { buildRegex, pmEngine, cmEngine, pmCollectEdits, pmApplyEdits, PRESETS } from './search.js';
import { nextDocWithMatches, overallPosition, stepLeavesDoc } from './find-scope.js';
import { EditorState as CMState } from '@codemirror/state';
import { exportDocument } from './export.js';
import { shownImageWidths } from './export-images.js';
import { EXPORT_LAYOUTS, EXPORT_THEMES } from './export-options.js';
import type { ExportLook } from './export-options.js';
import { offeredFormats, readSaveMemory, withDocument } from './save-memory.js';
import type { SaveMemory, SavePlace } from './save-memory.js';
import { drawRecent, installRecentKeys, markRecentCurrent } from './recent-list.js';
import type { RecentActions, RecentRow, ShownRow } from './recent-list.js';
import { withMovedKey, withNewest } from './recent-map.js';
import { t as tr, setLang, getLang, langDir, langLocale, UI_LANGS } from './i18n.js';
import { closestFrom, isInside } from './dom.js';
import { TabId, newDraftId, newGroupId } from './ids.js';
import type { DraftId, GroupId } from './ids.js';
import { isolatePhrases } from './ltr-isolate.js';
import { markedName, markedPath } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import { installFieldDirection, turnField } from './field-direction.js';
import { watchTabCrowding } from './tab-crowding.js';
import { placePair } from './split-pair.js';
import { docSwitcher } from './doc-switcher.js';
import { watchScrollSync } from './scroll-sync.js';
import type { SyncedDoc } from './scroll-sync.js';
import type { NewTabOptions, OutlineState, SaveChoice, SessionWindow, Settings, SplitState, Tab, TabGroup, UpdateState } from './types.js';
import { el, ICON, showMenu, closeMenu, modal, toast, saveToast, kbd, fa, basename, dirname, relTime, plusValMinus, rtlFirst } from './ui.js';
import { scrollFade } from './scroll-fade.js';
import { setSteadyText } from './steady-width.js';
import { CLOUD_ICON, SEND_ICON, formerFolder, keepInTelegram, keptInTelegram, livesInTelegram, onTelegramChange, reportDraft, reportSaved, setTabSync, setTelegramEnabled, startTelegram, tabSynced, telegramConnected, telegramState, whenSettled, whileShown } from './telegram.js';
import { fitTelegramInk } from './telegram-ink.js';
import { createPlaces } from './save-places.js';
import { buildSyncCard, paintSyncChip, paintSyncMarks, syncMark } from './telegram-status.js';
import { telegramCardFoot, telegramSheet } from './telegram-sheet.js';
import { fetchedNote, openTelegramList } from './telegram-open.js';
import type { TelegramDoc } from './telegram-open.js';
import { docKey, draftAbout, fingerprint, needsDraft, parseDraftAbout } from './drafts.js';
import { parseClosedTab, reopenMenuItem, setClosedState } from './closed-tabs.js';
import type { ClosedTab } from './closed-tabs.js';
import { backNote, dropButton, shelvedDocs, unsavedChip } from './shelf.js';
import type { Shelved } from './shelf.js';
import { keepScrollAnchors } from './scroll-anchor.js';

const api = window.api;
const $ = <E extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<E>(selector);

const docDefaults = () => ({ ...FEDO_DOC, ...(settings.userDefaults || {}) });
let settings: Settings = { ...DEFAULTS };
let customThemes = [];
const tabs: Tab[] = [];
let activeId: TabId | null = null;
let seq = 0;
let historyPanel;

const bidi = (text) => dirOfText(text || '') || 'auto';
const active = () => tabs.find((t) => t.id === activeId);
const samePath = (a, b) => a && b && a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();

// ======================================================================
// layout
// ======================================================================
function buildLayout() {
  const app = $('#app');
  app.innerHTML = '';
  const topbar = el('div', { id: 'topbar' },
    el('div', { class: 'cap', id: 'cap-menu' },
      el('button', { class: 'icon-btn', id: 'btn-menu', title: tr('toolbar.mainMenu'), html: ICON.menu, onclick: (e) => openMainMenu(e.currentTarget) })),
    el('button', { id: 'upd-pill', hidden: true, onclick: (e) => openUpdatePop(e.currentTarget) }),
    // the assistant for the whole document: beside the main menu (on its left) in both languages
    el('button', { class: 'fd-pill', id: 'btn-fedora', title: tr('toolbar.assistantTip'), onclick: (e) => openTopFedora(active(), e.currentTarget) },
      el('span', { class: 'ic', html: aiIconHTML(settings) }), el('span', { class: 'nm' }, aiName(settings))),
    el('div', { class: 'cap tabstrip', id: 'tabstrip' },
      el('div', { id: 'tabs' }),
      el('button', { class: 'icon-btn', id: 'btn-newtab', title: tr('menu.file.newTab'), html: ICON.plus, onclick: () => newTab() })),
    el('div', { class: 'grow' }),
    el('div', { class: 'cap', id: 'cap-actions' },
      el('button', { class: 'icon-btn', id: 'btn-split', title: tr('toolbar.split'), 'aria-label': tr('toolbar.split'), 'aria-pressed': 'false', html: ICON_SPLIT, onclick: () => toggleSplit() }),
      el('button', { class: 'icon-btn', id: 'btn-pin', title: tr('toolbar.pin'), 'aria-label': tr('toolbar.pin'), 'aria-pressed': 'false', html: ICON.pin, onclick: () => togglePin() }),
      el('button', { class: 'icon-btn', id: 'btn-history', title: tr('toolbar.history'), html: ICON.history, onclick: () => historyPanel.toggle() }),
      el('button', { class: 'icon-btn', id: 'btn-find', title: tr('toolbar.find'), html: ICON.search, onclick: () => ($('#findbar').hidden ? openFind() : closeFind()) }),
      el('button', { class: 'icon-btn', id: 'btn-copyall', title: tr('toolbar.copyAll'), html: ICON.copy, onclick: () => copyWholeDoc() })));

  // the sidebar has two parts, each shown or hidden on its own: the outline on top, files and recent below
  const eyeButton = (label: string, key: string) => el('button', { class: 'icon-btn side-hide', title: label, 'aria-label': label, html: ICON.eyeOff, onclick: () => setSidePart(key, false) });
  const sideHead = (label, hideLabel, key, extra = null) => el('div', { class: 'side-hd' }, el('span', {}, label),
    el('span', { class: 'side-hd-tools' }, extra,
      eyeButton(hideLabel, key)));
  const moreButton = (label: string, open: (button: HTMLElement) => void) => {
    const button = el('button', { class: 'icon-btn side-hide', title: label, 'aria-label': label, 'aria-haspopup': 'menu',
      html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg>' });
    button.addEventListener('click', () => { open(button); });
    return button;
  };
  const olOpts = moreButton(tr('sidebar.outlineOptions'), outlineOptions);
  const recentOpts = moreButton(tr('sidebar.recentOptions'), recentOptions);
  recentOpts.id = 'recent-opts';
  const sidebar = el('div', { id: 'sidebar' },
    el('section', { class: 'side-part', id: 'side-outline', 'aria-label': tr('sidebar.outline') },
      sideHead(tr('sidebar.outline'), tr('sidebar.hideOutline'), 'sideOutline', olOpts),
      el('div', { class: 'side-body', id: 'outline-body', tabindex: '-1' })),
    el('div', { id: 'side-split', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': tr('sidebar.splitLabel'), tabindex: '0' }, el('i')),
    el('section', { class: 'side-part', id: 'side-files', 'aria-label': tr('sidebar.filesRecent') },
      el('div', { class: 'side-top' },
        el('div', { class: 'side-tabs' },
          el('button', { 'data-v': 'files', onclick: () => setSideView('files') }, tr('sidebar.files')),
          el('button', { 'data-v': 'recent', onclick: () => setSideView('recent') }, tr('sidebar.recent'))),
        recentOpts,
        eyeButton(tr('sidebar.hideFiles'), 'sideFiles')),
      el('div', { class: 'side-body', id: 'side-body' })));
  setupSideSplit(sidebar);
  installRecentKeys(sidebar.querySelector('#side-body'));

  const findbar = buildFindCard();

  const editors = el('div', { id: 'editors' });
  const history = el('div', { id: 'history', hidden: true });
  const vtabs = el('div', { id: 'vtabs' },
    el('div', { id: 'vtabs-list', ondblclick: (e) => { if (e.target.id === 'vtabs-list') newTab(); } }),
    el('button', { class: 'vt-new', title: tr('menu.file.newTab'), onclick: () => newTab() }, el('span', { class: 'ic', html: ICON.plus }), el('span', {}, tr('menu.file.newTab'))));

  const status = el('div', { id: 'statusbar' },
    el('span', { class: 'chip', id: 'st-words' }),
    el('span', { class: 'chip', id: 'st-sel' }),
    el('button', { class: 'chip', id: 'st-lock', title: tr('status.safeModeTip'), onclick: () => { const t = active(); if (t) setLocked(t, !t.locked); } }),
    el('button', { class: 'chip on', id: 'st-mode', title: tr('status.backToLiveTip'), onclick: toggleSource }, el('span', { class: 'ic', html: ICON.code }), el('span', {}, tr('status.sourceCode'))),
    el('button', { class: 'chip', id: 'st-telegram', hidden: true, title: tr('telegram.name'), onclick: (e) => openSyncCard(e.currentTarget) }),
    el('span', { class: 'chip ok', id: 'st-saved' }),
    el('span', { class: 'grow' }),
    el('div', { class: 'dirseg', id: 'st-dir', role: 'radiogroup', 'aria-label': tr('status.docDirLabel') },
      rtlFirst(DIR_SEG).map(([v, labelKey, tipKey, icon]) => {
        const b = el('button', { class: 'sg', 'data-v': v, role: 'radio', 'aria-checked': 'false', 'aria-label': tr(tipKey), title: tr(tipKey),
          onclick: () => { const t = active(); if (t) setTabDir(t, v); } }, el('span', { class: 'ic', html: icon }), el('span', { class: 'sg-l' }, tr(labelKey)));
        b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret in the document
        return b;
      })),
    el('button', { class: 'chip', id: 'st-size', title: tr('status.sizeTip'), onclick: (e) => openSizePanel(e.currentTarget) }, el('span', { class: 'ic', html: ICON.textSize }), el('span', {}, tr('status.size'))),
    el('div', { class: 'zoomer', title: tr('status.zoomTip') },
      ...plusValMinus(el('button', { title: tr('status.zoomIn'), html: ICON.plus, onclick: () => zoomBy(1) }),
        el('button', { id: 'st-zoom', title: tr('status.zoomOptions'), onclick: (e) => openZoomPanel(e.currentTarget.parentNode) }),
        el('button', { title: tr('status.zoomOut'), html: ICON.minus, onclick: () => zoomBy(-1) }))));
  const sheet = el('div', { id: 'sheet' }, splitHead('a'), findbar, editors, el('div', { class: 'st-mini', 'data-side': 'a' }), status);
  // split view: the second document sits in its own sheet on the left, with a draggable line between
  const sheet2 = el('div', { id: 'sheet2', hidden: true }, splitHead('b'), el('div', { id: 'editors2' }), splitPicker(), el('div', { class: 'st-mini', 'data-side': 'b' }));
  const divider = el('div', { id: 'split-dv', hidden: true },
    el('i', { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': tr('split.dividerLabel'), title: tr('split.dividerTip') }), syncButton());
  setupDivider(divider);
  const sides: [HTMLElement, string][] = [[sheet, 'a'], [sheet2, 'b']];
  for (const [sh, side] of sides) {
    // working in one side makes it the active document
    sh.addEventListener('pointerdown', (e) => {
      if (!document.body.classList.contains('split-on') || !split || closestFrom(e.target, '.split-head')) return;
      const id = side === 'a' ? split.a : split.b;
      if (id != null && id !== activeId) activateTab(id, { keepFocus: true });
    }, true);
  }
  const main = el('div', { id: 'main' }, sidebar, el('div', { id: 'split-wrap' }, sheet, divider, sheet2), history, vtabs);

  app.append(topbar, main);
  historyPanel = createHistoryPanel(history, {
    getTab: active,
    getContent: () => (active() ? active().md : ''),
    restore: restoreVersion,
    ai: { count: (t) => (t && t.crepe ? markCount(t) : 0), icon: () => aiIconHTML(settings), name: () => aiName(settings), render: (t, repaint) => marksPanel(t, repaint) },
    snapshotNow: async () => {
      const t = active();
      if (!t || (!t.path && !t.md.trim())) { toast(tr('toast.docEmpty'), 'info'); return false; }
      const label = await modal({ title: tr('history.manualTitle'), text: tr('history.manualPrompt'), input: '', buttons: [{ label: tr('common.cancel'), value: null }, { label: tr('common.save'), primary: true }] });
      if (label == null) return false;
      const r = await api.historyAdd(docKey(t), t.md, 'manual', label.trim());
      t.lastSnap = t.md; t.lastSnapTime = Date.now();
      toast(r.skipped ? tr('history.alreadySaved') : tr('history.versionSaved'));
      return true;
    },
  });
  lineUpScroll = watchScrollSync($('#split-wrap'), syncedPair);
  history.addEventListener('toggle', () => { $('#btn-history').classList.toggle('open', !history.hidden); applySplit(); });
  // tabs, group chips and buttons have their own menus; everything else in the bar gets the strip menu
  const onStripMenu = (e) => {
    if (e.target.closest('.tab, .gchip, .group-chip, button, input, [data-gid]')) return;
    e.preventDefault();
    stripMenu(e.clientX, e.clientY);
  };
  topbar.addEventListener('contextmenu', onStripMenu);
  vtabs.addEventListener('contextmenu', onStripMenu);
}

// ======================================================================
// tabs
// ======================================================================
function untitledName() {
  const used = new Set(tabs.filter((t) => !t.path).map((t) => t.untitledN));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}
function tabTitle(t) {
  if (t.path) return basename(t.path);
  if (t.title) return t.title;
  return t.untitledN === 1 ? tr('doc.untitled') : tr('doc.untitledN', { n: fa(t.untitledN) });
}
/** each tab can have its own direction; without one it follows the setting */
const dirIcon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
// order in the DOM: forced right, automatic, forced left
const DIR_SEG = [
  ['rtl', 'dir.rtlShort', 'dir.rtlTip', dirIcon('M4 6h16M9 10h11M4 14h16M11 18h9')],
  ['auto', 'dir.auto', 'dir.autoTip', dirIcon('M4 6h9M11 10h9M4 14h9M11 18h9')],
  ['ltr', 'dir.ltrShort', 'dir.ltrTip', dirIcon('M4 6h16M4 10h11M4 14h16M4 18h9')],
];
function paintDirSeg(t) {
  const a = t ? tabAlign(t) : 'auto';
  document.querySelectorAll<HTMLElement>('#st-dir .sg').forEach((b) => { const on = b.dataset.v === a; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
}
// Three modes per tab: 'rtl' (every line starts on the right), 'auto' (by each line's text) and 'ltr'.
// A tab without its own choice follows the setting. Code blocks in a programming language always stay LTR.
const DIR_MODES = ['rtl', 'auto', 'ltr'];
const tabAlign = (t) => (DIR_MODES.includes(t.align) ? t.align : DIR_MODES.includes(settings.dirMode) ? settings.dirMode : 'auto');
/** base direction of the page: the forced side, or (automatic) the side empty lines start from */
const tabDir = (t) => { const a = tabAlign(t); return a === 'auto' ? langDir() : a; };
function applyTabDir(t) {
  const a = tabAlign(t), d = tabDir(t);
  for (const n of [t.wys, t.src]) {
    n.setAttribute('dir', d);
    if (a === 'auto') n.removeAttribute('data-align'); else n.setAttribute('data-align', a);
  }
  if (t.crepe) setForcedDir(t.crepe, a);
  if (t === active()) { paintDirSeg(t); scheduleOutline(); }
}
function setTabDir(t, align) {
  t.align = DIR_MODES.includes(align) ? align : null;
  applyTabDir(t);
  saveTabMeta(t);
  saveSessionSoon();
}
/** title and direction of an unsaved document live next to its draft, so they come back after a restart */
function saveTabMeta(t) {
  if (t.path || !t.draftId) return;
  const meta = { ...(settings.draftMeta || {}) };
  if (t.title || t.align) meta[t.draftId] = { title: t.title || null, align: t.align || null };
  else delete meta[t.draftId];
  settings.draftMeta = meta; persistSettings();
}
function dropTabMeta(id) {
  if (!id || !settings.draftMeta || !settings.draftMeta[id]) return;
  const meta = { ...settings.draftMeta };
  delete meta[id];
  settings.draftMeta = meta; persistSettings();
}

async function newTab({ path = null, content = '', activate = true, mode = 'wysiwyg', mtime = 0, index, draftId, align = null, title = null, group = null }: NewTabOptions = {}) {
  const id = TabId.parse(++seq);
  const wys = el('div', { class: 'wysiwyg' });
  const src = el('div', { class: 'source' });
  const pane = el('div', { class: 'pane' }, wys, src);
  $('#editors').append(pane);
  const t: Tab = {
    id, path, pane, wys, src, mode: 'wysiwyg', md: content, baseline: content, diskContent: content,
    dirty: false, crepe: null, cm: null, mtime, untitledN: path ? 0 : untitledName(), align: DIR_MODES.includes(align) ? align : null, title: path ? null : title || null,
    lastSnap: content, lastSnapTime: Date.now(), saveTimer: null,
    draftId: path ? null : draftId || newDraftId(),
    // set before the tab is first drawn, so a group being restored is never seen empty (and dropped)
    groupId: group && groups.has(group) ? group : null,
  };
  applyTabDir(t);
  t.crepe = await createEditor(wys, content, editorHooks(t));
  applyTabDir(t);
  applySpell(t);
  // the alignment just picked in a column toolbar shows as chosen at once
  wys.addEventListener('pointerdown', (e) => {
    const b = closestFrom(e.target, '[data-role="col-drag-handle"] .nv-align button');
    const block = b && closestFrom(b, '.milkdown-table-block');
    if (b && block && !t.locked) paintColumnAlign(block, (b.dataset.nv || '').replace('align-', ''));
  }, true);
  wys.addEventListener('nv-table-op', (e) => {
    const tool = e instanceof CustomEvent ? tableToolFrom(e.detail) : null;
    if (tool && !t.locked) runTableTool(t.crepe, tool);
  });
  wys.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (openDrawnBlockMenu(e, !!t.locked)) return;
    const v = getView(t.crepe);
    // right-click outside the current selection moves the caret there first (like Typora)
    const hit = v.posAtCoords({ left: e.clientX, top: e.clientY });
    if (hit && !rangesOf(v.state.selection).some(([from, to]) => hit.pos >= from && hit.pos <= to) && !closestFrom(e.target, '.cm-editor')) {
      try { v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(hit.pos)))); } catch {}
    }
    if (t.locked) {
      // reading the text is still allowed: Google search and translate change nothing
      const hasSel = !!selectedText(t);
      const google = hasSel && settings.extGoogle !== false;
      const translate = hasSel && settings.extTranslate !== false;
      showMenu([
        { label: tr('common.copy'), key: 'Ctrl+C', run: () => api.edit('copy') },
        { label: tr('context.copyPlain'), key: 'Ctrl+Shift+C', run: () => copyPlainText(t) },
        'sep',
        google ? { icon: GOOGLE_ICON, label: tr('editor.toolbar.google'), run: () => searchSelection(t) } : null,
        translate ? { icon: TRANSLATE_ICON, label: tr('context.googleTranslate'), key: 'Alt+T', run: () => translateSelection(t) } : null,
        google || translate ? 'sep' : null,
        { label: tr('safeMode.turnOff'), key: 'F8', run: () => setLocked(t, false) },
      ], e.clientX, e.clientY);
      return;
    }
    const imgBlk = closestFrom(e.target, '.milkdown-image-block, .milkdown-image-inline');
    if (imgBlk && imgBlk.querySelector('img') && openImageMenu(t, imgBlk, e.clientX, e.clientY)) return;
    openEditorMenu(t.crepe, e.clientX, e.clientY, { insertImage: () => insertImageFromDisk(t), edit: (op) => api.edit(op), color: colorTools(t), emoji: emojiTools(), copyPlain: () => copyPlainText(t),
      ai: aiOn(settings) ? { icon: aiIconHTML(settings), name: aiName(settings), run: () => openFedora(t) } : null,
      translate: settings.extTranslate !== false ? { run: () => translateSelection(t) } : null });
  });
  attachSafeBar(wys, () => !!t.locked && t.mode === 'wysiwyg', () => ({
    google: settings.extGoogle !== false ? () => searchSelection(t) : null,
    translate: settings.extTranslate !== false ? (b) => translateSelection(t, b) : null,
    copy: () => api.edit('copy'),
  }));
  // image tools appear above a selected image; build them when the pointer or the caret first reaches one
  wys.addEventListener('mouseover', (e) => {
    const blk = closestFrom(e.target, '.milkdown-image-block');
    if (blk) addImageTools(t, blk);
  });
  wys.addEventListener('focusin', () => { const blk = wys.querySelector<HTMLElement>('.milkdown-image-block.selected'); if (blk) addImageTools(t, blk); });
  // typing while a picture is selected writes its caption instead of replacing the picture
  wys.addEventListener('keydown', (e) => {
    if (t.locked || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.isComposing) return;
    const blk = wys.querySelector<HTMLElement>('.milkdown-image-block.selected');
    if (!blk || closestFrom(e.target, '.caption-input')) return;
    e.preventDefault();
    e.stopPropagation();
    typeIntoCaption(blk, e.key);
  }, true);
  // the same for text that arrives without a key press (an input method, a Persian layout in some setups)
  wys.addEventListener('beforeinput', (e) => {
    if (t.locked || e.inputType !== 'insertText' || !e.data) return;
    const blk = wys.querySelector<HTMLElement>('.milkdown-image-block.selected');
    if (!blk || closestFrom(e.target, '.caption-input')) return;
    e.preventDefault();
    e.stopPropagation();
    typeIntoCaption(blk, e.data);
  }, true);
  wys.addEventListener('dblclick', (e) => {
    const blk = closestFrom(e.target, '.milkdown-image-block');
    if (!blk || !closestFrom(e.target, 'img') || settings.extImage === false) return;
    const info = imageInfo(t, blk);
    if (info && info.kind === 'file') { e.preventDefault(); e.stopPropagation(); editImage(t, blk); }
  }, true);
  // translator: Alt + double-click on a word, or Alt + drag over a few words, translates at once
  let altDown = null;
  wys.addEventListener('mousedown', (e) => { altDown = e.button === 0 && e.altKey ? { x: e.clientX, y: e.clientY } : null; }, true);
  const altTranslateOn = () => settings.extTranslate !== false && settings.trAltClick !== false && t.mode === 'wysiwyg';
  wys.addEventListener('dblclick', (e) => {
    if (!e.altKey || !altTranslateOn() || (closestFrom(e.target, '.milkdown-image-block, .cm-editor'))) return;
    setTimeout(() => translateSelection(t), 0);
  });
  wys.addEventListener('mouseup', (e) => {
    const d = altDown;
    altDown = null;
    if (!d || !e.altKey || !altTranslateOn() || e.detail > 1) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    setTimeout(() => { if (!getView(t.crepe).state.selection.empty) translateSelection(t); }, 0);
  });
  // block paste / drop into a locked document
  for (const ev of ['paste', 'drop', 'cut']) {
    pane.addEventListener(ev, (e) => { if (t.locked) { e.preventDefault(); e.stopPropagation(); showLockedToast(); } }, true);
  }
  // clicking in the empty space under the last line puts the caret on a fresh line there
  wys.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const v = getView(t.crepe);
    const pmDom = v.dom;
    if (e.target !== pmDom && e.target !== wys && !(e.target instanceof Element && e.target.classList.contains('milkdown'))) return;
    const last = pmDom.lastElementChild;
    if (!last || e.clientY <= last.getBoundingClientRect().bottom) return;
    e.preventDefault();
    const { doc, schema } = v.state;
    const lastNode = doc.lastChild;
    let tr = v.state.tr;
    if (!(lastNode && lastNode.type.name === 'paragraph' && lastNode.content.size === 0)) {
      tr = tr.insert(doc.content.size, schema.nodes.paragraph.create());
    }
    tr = tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1)).setStoredMarks([]);
    v.dispatch(tr.scrollIntoView());
    v.focus();
  });
  wys.addEventListener('keydown', (e) => {
    if (e.key !== 'Backspace' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || t.locked) return;
    if (closestFrom(e.target, '.cm-editor')) return;
    if (headingBackspace(getView(t.crepe))) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  installClickScrollGuard(t);
  wys.addEventListener('keydown', () => { t.lastKeyAt = Date.now(); }, true);
  // Ctrl+click opens links
  wys.addEventListener('click', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const a = closestFrom(e.target, 'a[href]');
    if (!a || a.closest('.cm-editor')) return;
    e.preventDefault(); e.stopPropagation();
    openLink(t, a.getAttribute('href'));
  }, true);
  t.md = documentMarkdown(t.crepe);
  t.baseline = t.md;
  t.lastSnap = t.md;
  if (path) loadMarks(t);
  if (index != null) tabs.splice(index, 0, t); else tabs.push(t);
  renderTabs();
  if (mode === 'source') setMode(t, 'source');
  if (path) api.watch(path);
  if (activate) activateTab(t.id);
  return t;
}

function wholeTableActions(t: Tab): WholeTableActions {
  const T = tableCommands(t.crepe);
  return {
    align: (a) => { if (t.locked) showLockedToast(); else T.alignSelected(a); },
    copy: () => { void T.copyTable(); },
    remove: () => { if (t.locked) showLockedToast(); else { T.deleteTable(); hideWholeTableBar(); } },
    locked: () => !!t.locked,
  };
}
function editorHooks(t) {
  return {
    onChange: (md) => { if (t.mode === 'wysiwyg') contentChanged(t, md); },
    onSelection: () => {
      if (t.id !== activeId) return;
      const v = getView(t.crepe);
      showSelectionCount(v.state.selection.empty ? '' : selectedTextOf(v.state, ' ', ' '));
      // after the editor has finished this update: the table bars follow the new selection
      setTimeout(() => { if (tabs.includes(t)) syncTableTools(getView(t.crepe), t.wys, wholeTableActions(t)); }, 0);
    },
    docId: () => t.path ?? String(t.draftId ?? t.id),
    resolveImage: (url) => resolveImage(t, url),
    uploadImage: (file) => uploadImage(t, file),
    // a click lands after the hover already opened the panel: reopen once the click's own mousedown has passed
    colorMenu: (anchor) => setTimeout(() => openColorPanel(t.crepe, anchor, colorTools(t)), 0),
    translate: (anchor) => translateSelection(t, anchor),
    googleSearch: () => searchSelection(t),
    ai: (anchor) => openFedora(t, anchor),
    aiIcon: () => toolbarIcon(),
    promptSlot: { register: registerSlot, run: (i) => runSlot(t, i) },
    aiName: () => aiName(settings),
    plugins: [marksPlugin, reviewPlugin],
  };
}
// Fedora, the AI assistant
initFedora({
  api,
  settings: () => settings,
  updateSettings: (patch) => updateSettings(patch),
  toast,
  openSettings: (id) => openSettings(id),
  showLocked: () => showLockedToast(),
  openHistoryAt: (t, id) => { if (t.id !== activeId) activateTab(t.id); historyPanel.showAt(id); },
  renderTabs: () => renderTabs(),
  marksChanged: (t) => { if (t && t.id === activeId && historyPanel.visible()) historyPanel.refreshAi(); },
  refreshViews: () => refreshAiViews(),
  tabOf: (node) => tabs.find((x) => x.pane.contains(node) && x.crepe),
  newTab: (opts) => newTab(opts),
  // a tab made from another one (assistant outputs): right after it, the two in one group
  newTabBeside: async (src, opts) => {
    if (!src.groupId || !groups.has(src.groupId)) {
      const g = { id: newGroupId(), name: '', color: nextColor(), collapsed: false };
      groups.set(g.id, g);
      src.groupId = g.id;
    }
    const t = await newTab({ ...opts, index: Math.max(0, tabs.indexOf(src)) + 1, group: src.groupId });
    if (opts.content) { t.baseline = ''; contentChanged(t, t.md); } // made here and saved nowhere: closing Fedo must keep it
    normalizeGroups(); renderTabs(); saveSessionSoon();
    return t;
  },
  activate: (t) => { if (tabs.includes(t)) activateTab(t.id); else toast(tr('toast.sourceDocClosed'), 'info'); },
  tabTitle: (t) => tabTitle(t),
});
/** markers are decorations: a change of name, icon or the on/off switch draws them again */
function refreshAiViews() {
  for (const t of tabs) if (t.crepe) { const v = getView(t.crepe); v.dispatch(v.state.tr.setMeta('nv-ai-refresh', true).setMeta('addToHistory', false)); }
}
// the selection toolbar stays out of the way while dragging; its colour button opens its panel on hover too
installSelectionBar((node) => {
  const t = node && tabs.find((x) => x.pane.contains(node) && x.crepe);
  return t ? { view: getView(t.crepe), pane: t.pane } : null;
}, (b) => {
  if (settings.extColor === false) return;
  const t = tabs.find((x) => x.pane.contains(b));
  if (t && !t.locked) openColorPanel(t.crepe, b, colorTools(t));
});

function toFileURL(p) {
  const norm = p.replace(/\\/g, '/');
  return 'file://' + (norm.startsWith('/') ? '' : '/') + encodeURI(norm).replace(/#/g, '%23').replace(/\?/g, '%3F');
}
function resolveImage(t, url) {
  if (!url || /^(https?:|data:|blob:|file:)/i.test(url)) return url;
  if (/^[a-zA-Z]:[\\/]/.test(url) || url.startsWith('/')) return toFileURL(url);
  if (t.path) return toFileURL(dirname(t.path) + '/' + decodeURI(url));
  return url;
}
async function openLink(t, href) {
  if (!href) return;
  if (/^(https?:|mailto:)/i.test(href)) return api.openUrl(href);
  if (/^www\./i.test(href)) return api.openUrl('https://' + href);
  if (href.startsWith('#')) {
    // jump to a heading inside the document
    const slug = decodeURIComponent(href.slice(1)).toLowerCase();
    const h = headingsFromView(t.crepe).find((x) => x.text.trim().toLowerCase().replace(/\s+/g, '-') === slug);
    if (h) jumpTo(t.crepe, h.pos);
    return;
  }
  const clean = decodeURI(href.split('#')[0]);
  const abs = /^[a-zA-Z]:[\\/]/.test(clean) || clean.startsWith('/') ? clean : t.path ? dirname(t.path) + '/' + clean : null;
  if (!abs) return;
  if (/\.(md|markdown|mdown|mkd|txt)$/i.test(abs)) {
    if ((await api.stat(abs)).exists) openPath(abs); else toast(tr('toast.fileNotFound', { name: basename(abs) }));
  } else api.openExternal(abs);
}
function showSelectionCount(text) {
  const n = $('#st-sel');
  if (!n) return;
  if (!text || !text.trim()) { setSteadyText(n, ''); return; }
  const { words, chars } = countWords(text);
  setSteadyText(n, tr('status.selection', { words: fa(words), chars: fa(chars) }));
}
async function insertImageFromDisk(t) {
  const r = await api.pickImage(t.path);
  if (!r) return;
  const src = r.relative || toFileURL(r.absolute);
  t.crepe.editor.action(insert(`![](${src.replace(/ /g, '%20')})`));
  getView(t.crepe).focus();
}
async function uploadImage(t, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = await api.saveImage(t.path, file.name || 'image.png', bytes);
  if (r.relative) return r.relative;
  return toFileURL(r.absolute);
}

function contentChanged(t, md) {
  t.md = md;
  noteDocChange(t);
  noteChangeForName();
  const wasDirty = t.dirty;
  t.dirty = t.md !== t.baseline;
  if (wasDirty !== t.dirty) { renderTabs(); updateTitle(); }
  if (t.id === activeId) { scheduleStatus(); scheduleOutline(); if (findOpen()) updateFindCount(); }
  scheduleDraft(t);
  if (settings.autosave && t.dirty && (t.path || livesInTelegram(t))) {
    clearTimeout(t.saveTimer);
    t.saveTimer = setTimeout(() => save(t, false, true), 1500);
  }
}

function scheduleDraft(t) {
  clearTimeout(t.draftTimer);
  t.draftTimer = setTimeout(() => { writeDraft(t).catch(() => {}); }, 800);
}
/** the editor reports what was typed a moment later: saving or closing right after the last key must not miss it */
const JUST_TYPED = 2000;
function catchUp(t: Tab): void {
  if (t.mode !== 'wysiwyg' || Date.now() - (t.lastKeyAt || 0) > JUST_TYPED) return;
  const md = documentMarkdown(t.crepe);
  if (md !== t.md) contentChanged(t, md);
}
/** the document's text as it stands on screen */
const textOf = (t: Tab): string => (t.mode === 'source' && t.cm ? t.cm.state.doc.toString() : t.md);
/** keep the unsaved text of a document beside the app's own files, or drop what was kept when nothing is unsaved */
async function writeDraft(t: Tab) {
  clearTimeout(t.draftTimer);
  const text = textOf(t);
  if (needsDraft(t, text)) {
    if (!t.draftId) { t.draftId = newDraftId(); saveSessionSoon(); }
    await api.draftSave(t.draftId, text, draftAbout(t));
    if (t.path) return;
    const known = t.telegramId;
    await reportDraft(t, basename(suggestedName(t))).catch(() => {}); // the draft is safe on disk whatever happens here
    if (t.draftId && t.telegramId !== known) await api.draftSave(t.draftId, text, draftAbout(t));
  } else if (t.draftId) {
    await api.draftDelete(t.draftId);
    if (t.path) t.draftId = null;
  }
}
function dropDraft(t) {
  clearTimeout(t.draftTimer);
  if (t.draftId) { api.draftDelete(t.draftId); dropTabMeta(t.draftId); }
  t.draftId = null;
}

// ---------- caret & scroll memory per file ----------
const posKey = (p) => p.replace(/\\/g, '/').toLowerCase();
function rememberPos(t) {
  if (!t || !t.path) return;
  let sel = 0;
  try { sel = t.mode === 'source' && t.cm ? t.cm.state.selection.main.head : getView(t.crepe).state.selection.head; } catch {}
  const shown = t.pane.classList.contains('active') || (t.pane.classList.contains('shown') && paneVisible(t));
  const scroll = shown ? t.pane.scrollTop : t.splitScroll ?? t.pendingScroll ?? 0;
  settings.positions = withNewest(settings.positions, posKey(t.path), { sel, scroll, source: t.mode === 'source' }, FILE_MEMORY_MAX);
  persistSettings();
}
function restorePos(t) {
  const p = t.path && settings.positions[posKey(t.path)];
  if (!p) return;
  try {
    const v = getView(t.crepe);
    const pos = Math.min(p.sel, v.state.doc.content.size);
    v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(pos))));
  } catch {}
  t.pendingScroll = p.scroll;
  if (t.pane.classList.contains('active')) applyPendingScroll(t);
}
function applyPendingScroll(t) {
  if (t.pendingScroll == null) return;
  const y = t.pendingScroll;
  t.pendingScroll = null;
  requestAnimationFrame(() => requestAnimationFrame(() => { t.pane.scrollTop = y; }));
}

// ---------- tab groups (Chrome-style) ----------
const gColor = (id, key, c) => ({ id, get name() { return tr(key); }, c });
export const GROUP_COLORS = [
  gColor('blue', 'color.blue', '#0066DD'), gColor('green', 'color.green', '#1F9D48'),
  gColor('orange', 'color.orange', '#E8830C'), gColor('red', 'color.red', '#D93A3A'),
  gColor('purple', 'color.purple', '#8E5BD9'), gColor('pink', 'color.pink', '#E0457B'),
  gColor('cyan', 'color.cyan', '#0E9F8E'), gColor('yellow', 'color.yellow', '#B7791F'),
  gColor('grey', 'color.gray', '#6E6E78'),
];
const groups = new Map<GroupId, TabGroup>();
const colorOf = (g) => (GROUP_COLORS.find((c) => c.id === g.color) || GROUP_COLORS[0]).c;
/** a group's name colour, made readable on the bar of the extra themes (the built-in ones are already) */
function groupText(g) {
  const c = colorOf(g);
  const th = String(settings.theme).startsWith('mt:') ? MORE_THEMES.find((x) => x.id === settings.theme) : null;
  if (!th) return c;
  const { bg, fg } = th.pal;
  return ensure(c, [bg, mix(fg, 8, bg), mix(fg, 13, bg), mix('#000000', 22, bg)], 4.5);
}
function nextColor() {
  const used = new Set([...groups.values()].map((g) => g.color));
  return (GROUP_COLORS.find((c) => !used.has(c.id)) || GROUP_COLORS[groups.size % GROUP_COLORS.length]).id;
}
/** keep the tabs of each group next to each other, in their current order */
function normalizeGroups() {
  const out = [];
  const seen = new Set();
  for (const t of tabs) {
    if (!t.groupId || !groups.has(t.groupId)) { t.groupId = null; out.push(t); continue; }
    if (seen.has(t.groupId)) continue;
    seen.add(t.groupId);
    out.push(...tabs.filter((x) => x.groupId === t.groupId));
  }
  tabs.splice(0, tabs.length, ...out);
  if (restoring) return; // the tabs of a group may still be on their way
  for (const id of [...groups.keys()]) if (!tabs.some((t) => t.groupId === id)) groups.delete(id);
}
async function addToNewGroup(t) {
  const g = { id: newGroupId(), name: '', color: nextColor(), collapsed: false };
  groups.set(g.id, g);
  t.groupId = g.id;
  normalizeGroups(); renderTabs(); saveSessionSoon();
  groupMenuAt(g);
}
function setGroup(t, gid) { t.groupId = gid; normalizeGroups(); renderTabs(); saveSessionSoon(); }
function toggleGroup(g) {
  g.collapsed = !g.collapsed;
  const a = active();
  if (g.collapsed && a && a.groupId === g.id) {
    const other = tabs.find((t) => t.groupId !== g.id && !(t.groupId && groups.get(t.groupId)?.collapsed));
    if (other) activateTab(other.id); else { newTab(); return; }
  }
  renderTabs(); saveSessionSoon();
}
function groupMenu(g, x, y) {
  const members = tabs.filter((t) => t.groupId === g.id);
  const redraw = () => { renderTabs(); saveSessionSoon(); };
  showMenu([
    { field: { label: tr('group.nameLabel'), value: g.name || '', placeholder: tr('group.namePlaceholder'), focus: true, input: (v) => { g.name = v.trim(); redraw(); } } },
    { swatches: { label: tr('editor.toolbar.color'), value: g.color, items: GROUP_COLORS.map((c) => ({ id: c.id, name: c.name, color: c.c })), pick: (id) => { g.color = id; redraw(); } } },
    'sep',
    { icon: ICON.plusSquare, label: tr('group.newDoc'), run: async () => { const t = await newTab(); setGroup(t, g.id); } },
    { icon: ICON.window, label: tr('group.moveToNewWindow'), run: () => detachTabs(members, false) },
    { icon: ICON.x, label: tr('group.ungroup'), run: () => { members.forEach((t) => { t.groupId = null; }); groups.delete(g.id); redraw(); } },
    { icon: ICON.trash, label: tr('group.closeAll'), danger: true, run: () => closeTabs(members) },
  ], x, y);
}
/** open the group popover next to its chip (or the tab, for a group that was just made) */
function groupMenuAt(g) {
  requestAnimationFrame(() => {
    const node = document.querySelector(`[data-gid="${g.id}"]`) || document.querySelector('.tab.active');
    if (!node) return;
    const r = node.getBoundingClientRect();
    groupMenu(g, r.right, r.bottom + 8);
  });
}

// ---------- several tabs selected (Ctrl / Shift + click) ----------
const tabSel = new Set<TabId>(); // a selection counts from two tabs up
const selectedTabs = () => (tabSel.size > 1 ? tabs.filter((t) => tabSel.has(t.id)) : []);
function clearTabSel() { if (tabSel.size) { tabSel.clear(); renderTabs(); } }
function selectClick(t, e) {
  const a = active();
  if (e.shiftKey && a) {
    // everything between the active tab and this one; Ctrl+Shift adds the range to what was selected
    const i = tabs.indexOf(a), j = tabs.indexOf(t);
    if (!(e.ctrlKey || e.metaKey)) tabSel.clear();
    for (const x of tabs.slice(Math.min(i, j), Math.max(i, j) + 1)) tabSel.add(x.id);
  } else {
    if (!tabSel.size && a) tabSel.add(a.id);
    // the active tab stays selected: it is the document on screen
    if (tabSel.has(t.id) && t.id !== activeId) tabSel.delete(t.id); else tabSel.add(t.id);
  }
  if (tabSel.size < 2) tabSel.clear();
  renderTabs();
}
/** nothing is asked: what is not saved stays in Fedo */
async function closeTabs(list: Tab[]): Promise<void> {
  tabSel.clear();
  for (const t of list) await settle(t);
  const unsaved = list.filter(holdsUnsaved);
  for (const t of list) if (!unsaved.includes(t)) await closeTab(t);
  if (unsaved.length && unsaved.length === tabs.length) { await requestClose(); return; }
  const kept: Tab[] = [];
  for (const t of unsaved) if (await closeTab(t, { quiet: true })) kept.push(t);
  announceShelved(kept);
}
/** the first item of the menu for exactly two selected tabs: show them side by side, or separate them */
function pairMenuItem(list: Tab[]) {
  const [first, second] = list;
  if (list.length !== 2) return null;
  if (inSplit(first) && inSplit(second)) return { icon: SEPARATE_ICON, label: tr('split.separateTabs'), run: () => { tabSel.clear(); endSplit(activeId); } };
  return { icon: ICON_SPLIT, label: tr('split.openSelectedSideBySide'), run: () => {
    if (!roomForTwo()) { noRoom(); return; }
    const { stay, join, side } = placePair(first, second, activeId, split);
    tabSel.clear();
    openSplit(stay, join, side);
  } };
}
function multiTabMenu(list, x, y) {
  const n = list.length;
  const inGroup = list.some((t) => t.groupId);
  const allGroups = [...groups.values()];
  const each = (fn) => () => { for (const t of list) fn(t); normalizeGroups(); renderTabs(); saveSessionSoon(); };
  showMenu([
    { header: tr('tabs.selectedCount', { n: fa(n) }) },
    pairMenuItem(list),
    n === 2 ? 'sep' : null,
    { icon: ICON.group, label: tr('tabs.addToNewGroup'), run: () => {
      const g = { id: newGroupId(), name: '', color: nextColor(), collapsed: false };
      groups.set(g.id, g);
      each((t) => { t.groupId = g.id; })();
      groupMenuAt(g);
    } },
    allGroups.length ? { icon: '', label: tr('tabs.addToGroup'), sub: allGroups.map((g) => ({ label: g.name || tr('group.unnamed'), icon: `<span class="gdot" style="--g:${colorOf(g)}"></span>`, run: each((t) => { t.groupId = g.id; }) })) } : null,
    inGroup ? { icon: '', label: tr('tabs.removeFromGroup'), run: each((t) => { t.groupId = null; }) } : null,
    'sep',
    { icon: ICON.window, label: tr('tabs.moveToNewWindow'), disabled: n >= tabs.length, run: () => { tabSel.clear(); detachTabs(list, false); } },
    'sep',
    { icon: ICON.x, label: tr('tabs.closeN', { n: fa(n) }), key: 'Ctrl+W', run: () => closeTabs(list) },
    { icon: '', label: tr('tabs.closeOthers'), disabled: n >= tabs.length, run: () => closeTabs(tabs.filter((t) => !list.includes(t))) },
    telegramConnected() ? 'sep' : null,
    telegramConnected() ? { icon: SEND_ICON, label: tr('telegram.menu.sync'), switch: () => list.every(tabSynced),
      run: async () => { const on = !list.every(tabSynced); for (const t of list) await setTabSync(t, on); } } : null,
    'sep',
    { icon: '', label: tr('tabs.deselect'), key: 'Esc', run: clearTabSel },
  ], x, y);
}

function tabNode(t, vertical) {
  const g = t.groupId ? groups.get(t.groupId) : null;
  const close = el('button', { class: 't-close', title: tr('common.close'), html: `<span class="x">${ICON.x}</span>`, draggable: 'false' });
  close.addEventListener('pointerdown', (e) => e.stopPropagation());
  close.addEventListener('click', (e) => { e.stopPropagation(); closeTab(t); });
  const node = el('div', {
    class: 'tab' + (t.id === activeId ? ' active' : '') + (t.dirty ? ' dirty' : '') + (g ? ' grouped' : '') + (tabSel.size > 1 && tabSel.has(t.id) ? ' ms' : ''),
    title: t.path || tabTitle(t), 'data-id': t.id, style: g ? `--g:${colorOf(g)}` : null,
  }, t.locked ? el('span', { class: 't-lock', title: tr('safeMode.title'), html: ICON.lock }) : null,
    t.aiOut ? (t.aiOut.working ? el('span', { class: 't-ai busy', role: 'img', 'aria-label': tr('tabs.aiGenerating') }) : el('span', { class: 't-ai', html: outIcon(t.aiOut.kind, t.aiOut.icon) })) : null,
    el('span', { class: 't-title', dir: bidi(tabTitle(t)) }, markedName(tabTitle(t))),
    t.mode === 'source' ? el('span', { class: 't-ind' }, tr('tabs.sourceBadge')) : null, syncMark(t, t.id === activeId, openTabSyncCard), close);
  node.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || node.classList.contains('renaming')) return;
    // Ctrl / Shift + click: build a selection of tabs, without switching documents
    if (e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); selectClick(t, e); return; }
    const inSel = tabSel.size > 1 && tabSel.has(t.id);
    if (!inSel && tabSel.size) { tabSel.clear(); renderTabs(); }
    const prevId = activeId;
    if (t.id !== activeId) activateTab(t.id);
    tabDragStart(e, t, node, vertical);
    dragState.prevId = prevId;
    // pressing a selected tab keeps the selection for a drag; a plain click (no drag) ends it
    if (inSel) dragState.collapse = true;
  });
  node.addEventListener('dblclick', (e) => { if (!closestFrom(e.target, '.t-close')) startRename(t); });
  node.addEventListener('auxclick', (e) => { if (e.button === 1) closeTab(t); });
  node.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (node.classList.contains('renaming')) return;
    if (tabSel.size > 1 && tabSel.has(t.id)) { multiTabMenu(selectedTabs(), e.clientX, e.clientY); return; }
    if (tabSel.size) { tabSel.clear(); renderTabs(); }
    tabMenu(t, e.clientX, e.clientY);
  });
  return node;
}

// ---------- renaming a tab: in place, like a file name in Explorer ----------
const tabNodeOf = (t) => document.querySelector(`${vertTabsOn() ? '#vtabs-list' : '#tabs'} .tab[data-id="${t.id}"]`);
function startRename(t) {
  if (!t) return;
  if (t.groupId && groups.get(t.groupId)?.collapsed) { groups.get(t.groupId).collapsed = false; renderTabs(); }
  const node = tabNodeOf(t);
  if (!node || node.classList.contains('renaming')) return;
  const ext = t.path ? (basename(t.path).match(/\.[^.]+$/) || [''])[0] : '';
  const current = t.path ? basename(t.path).slice(0, basename(t.path).length - ext.length) : (t.title || '');
  const inp = el('input', { class: 't-rename', type: 'text', dir: 'auto', spellcheck: 'false', 'aria-label': tr('tabs.renameLabel'), placeholder: t.path ? '' : tabTitle(t) });
  inp.value = current;
  turnField(inp);
  node.classList.add('renaming');
  node.replaceChildren(inp);
  let done = false;
  let dropChips = () => {};
  const finish = (ok) => {
    if (done) return;
    done = true;
    dropChips();
    if (ok) commitRename(t, inp.value, ext); else renderTabs();
    focusEditor(t);
  };
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  inp.addEventListener('blur', () => finish(true));
  for (const ev of ['pointerdown', 'mousedown', 'click', 'dblclick']) inp.addEventListener(ev, (e) => e.stopPropagation());
  requestAnimationFrame(() => {
    inp.focus(); inp.select();
    dropChips = nameChips(t, inp, (v) => { inp.value = v; finish(true); });
  });
}
async function commitRename(t, value, ext) {
  const name = cleanName(value || '');
  if (!t.path) {
    const next = name || null;
    if (next !== (t.title || null)) {
      t.title = next; saveTabMeta(t);
      if (livesInTelegram(t) && !t.dirty) void saveToTelegram(t, 'quietly'); else if (t.telegramId) scheduleDraft(t);
    }
    renderTabs(); updateTitle();
    return;
  }
  // a saved file: the file itself gets the new name (its extension stays unless one was typed)
  if (!name) { renderTabs(); return; }
  const newBase = /\.[a-z0-9]{1,8}$/i.test(name) ? name : name + ext;
  const old = t.path;
  if (newBase === basename(old)) { renderTabs(); return; }
  const sep = old.includes('\\') ? '\\' : '/';
  const target = dirname(old).replace(/[\\/]+$/, '') + sep + newBase;
  const r = await api.renameFile(old, target).catch((e): { ok: boolean; exists?: boolean; error?: string } => ({ ok: false, error: String(e && e.message || e) }));
  if (!r || !r.ok) {
    toast(r && r.exists ? tr('toast.fileExistsInFolder', { name: newBase }) : (r && r.error ? tr('toast.renameFailedErr', { err: r.error }) : tr('toast.renameFailed')), 'err');
    renderTabs();
    return;
  }
  api.unwatch(old);
  t.path = target;
  api.watch(target);
  api.historyMove(old, target).catch(() => {});
  api.aiMarksMove(old, target).catch(() => {});
  api.tgMoved(old, target).catch(() => {});
  settings.positions = withMovedKey(settings.positions, posKey(old), posKey(target));
  settings.saveMemory = withMovedKey(settings.saveMemory, posKey(old), posKey(target));
  settings.recent = (settings.recent || []).map((x) => (samePath(x.path, old) ? { ...x, path: target } : x));
  persistSettings();
  if (t.draftId) scheduleDraft(t); // the draft follows the file to its new name
  renderTabs(); updateTitle(); saveSessionSoon();
  if (settings.sidebar) renderTree(true);
  toast(tr('toast.fileRenamed'), 'ok');
}

// ---------- dragging tabs: reorder in the bar, tear off into a window, drop onto another window ----------
let dragState = null;
/** where a dragged tab would land among the tabs of this window, for a point in window coordinates */
function dropSlot(x, y) {
  const vertical = vertTabsOn();
  const nodes = [...document.querySelectorAll<HTMLElement>(vertical ? '#vtabs-list .tab:not(.drop-ghost)' : '#tabs .tab:not(.drop-ghost)')];
  if (!nodes.length) return { index: tabs.length };
  const rtl = getComputedStyle($(vertical ? '#vtabs-list' : '#tabs')).direction === 'rtl';
  for (const n of nodes) {
    const r = n.getBoundingClientRect();
    const before = vertical ? y < r.top + r.height / 2 : rtl ? x > r.left + r.width / 2 : x < r.left + r.width / 2;
    if (before) return { index: tabs.findIndex((t) => t.id === Number(n.dataset.id)), node: n, after: false };
  }
  const last = nodes[nodes.length - 1];
  return { index: tabs.findIndex((t) => t.id === Number(last.dataset.id)) + 1, node: last, after: true };
}
function clearDropMarks() {
  clearDropGhost();
  document.querySelectorAll('.tab.drag-over, .tab.drag-over-after, .tgroup.drag-over, .vgroup.drag-over').forEach((n) => n.classList.remove('drag-over', 'drag-over-after'));
}
function markSlot(slot) {
  clearDropMarks();
  if (slot && slot.node) slot.node.classList.add(slot.after ? 'drag-over-after' : 'drag-over');
}
/** the tab bar's area: leaving it (into the page, or out of the window) tears the tab off */
function outsideStrip(e) {
  if (e.clientX < 0 || e.clientY < 0 || e.clientX > innerWidth || e.clientY > innerHeight) return true;
  if (vertTabsOn()) {
    const r = $('#vtabs').getBoundingClientRect();
    return e.clientX < r.left - 8 || e.clientX > r.right + 8;
  }
  return e.clientY > $('#topbar').getBoundingClientRect().bottom + 6;
}
function tabDragStart(e, t, node, vertical) {
  dragState = { t, node, vertical, x0: e.clientX, y0: e.clientY, started: false, mode: 'reorder', pointerId: e.pointerId };
}
async function tearOff(e) {
  const ds = dragState;
  ds.mode = 'window';
  clearDropMarks();
  const list = ds.list || [ds.t];
  if (tabs.length > list.length) {
    // the tab (or the selected tabs) become their own window right away, and that window follows the pointer
    const vertical = vertTabsOn();
    windowDrag = true;
    tabSel.clear();
    await api.dragDetach(list.map(tabPayload), { x: e.screenX, y: e.screenY, vertical });
    for (const t of list) await closeTab(t, { moved: true });
  } else {
    // the only tab: the whole window moves with it
    windowDrag = true;
    api.dragSelf({ x: e.clientX, y: e.clientY, names: tabs.map((x) => tabTitle(x)) });
  }
}
// A window is following the pointer (this one, or one torn off from here). Whichever window gets the
// pointer events reports where the button went up; the main process moves the window in between.
let windowDrag = false;
function windowDragEvent(e) {
  if (!windowDrag || (dragState && dragState.started)) return;
  if (e.type === 'pointermove' && e.buttons) { api.dragMove(e.screenX, e.screenY); return; }
  windowDrag = false;
  api.dragEnd(e.screenX, e.screenY);
}
window.addEventListener('pointermove', windowDragEvent, true);
window.addEventListener('pointerup', windowDragEvent, true);
window.addEventListener('pointermove', (e) => {
  const ds = dragState;
  if (!ds || e.pointerId !== ds.pointerId) return;
  if (!ds.started) {
    if (Math.hypot(e.clientX - ds.x0, e.clientY - ds.y0) < 6) return;
    ds.started = true;
    // the pointer stays with this window even outside it, so a torn-off window can follow it
    try { $('#app').setPointerCapture(ds.pointerId); } catch {}
    ds.node = tabNodeOf(ds.t) || ds.node;
    // dragging one of the selected tabs moves all of them
    ds.list = tabSel.size > 1 && tabSel.has(ds.t.id) ? selectedTabs() : [ds.t];
    for (const x of ds.list) { const n = tabNodeOf(x); if (n) n.classList.add('dragging'); }
    ds.node.classList.add('dragging');
    document.body.classList.add('tab-dragging');
  }
  ds.sx = e.screenX; ds.sy = e.screenY;
  if (ds.mode === 'window') { api.dragMove(e.screenX, e.screenY); return; }
  if (ds.mode === 'tearing') return;
  ds.split = splitDropAt(e, ds);
  showSplitDrop(ds.split);
  ds.offStrip = false;
  if (ds.split) { clearDropMarks(); markJoin(null); return; }
  if (outsideStrip(e)) {
    // a tab that could open beside the current document tears off only once it leaves the window
    const inWin = e.clientX >= 0 && e.clientY >= 0 && e.clientX <= innerWidth && e.clientY <= innerHeight;
    if (canSplitDrag(ds) && inWin) { ds.offStrip = true; clearDropMarks(); markJoin(null); return; }
    ds.mode = 'tearing'; tearOff(e); return;
  }
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const chip = under?.closest<HTMLElement>('.tgroup, .vgroup');
  if (chip) { clearDropMarks(); chip.classList.add('drag-over'); ds.chip = chip; markJoin(chip.dataset.gid); return; }
  ds.chip = null;
  const slot = dropSlot(e.clientX, e.clientY);
  markSlot(slot);
  // the group it will end up in: the group of the tab under the pointer, anywhere on that tab;
  // over one of the moving tabs, groups stay as they are; between tabs, the tab it lands before decides
  const overNode = under?.closest<HTMLElement>('.tab');
  const over = overNode ? tabs.find((x) => x.id === Number(overNode.dataset.id)) : null;
  if (over && ds.list.includes(over)) ds.join = undefined;
  else if (over) ds.join = over.groupId || null;
  else {
    const anchor = slot.node && !slot.after ? tabs.find((x) => x.id === Number(slot.node.dataset.id)) : null;
    ds.join = anchor && !ds.list.includes(anchor) ? anchor.groupId || null : null;
  }
  markJoin(ds.join);
});
/** while dragging, the whole group the tab would join is tinted */
function markJoin(gid) {
  document.querySelectorAll('.g-join').forEach((n) => n.classList.remove('g-join'));
  if (!gid) return;
  document.querySelectorAll(`[data-gid="${gid}"]`).forEach((n) => n.classList.add('g-join'));
  for (const t of tabs) if (t.groupId === gid) { const n = tabNodeOf(t); if (n) n.classList.add('g-join'); }
}
async function endTabDrag(e) {
  const ds = dragState;
  if (!ds || e.pointerId !== ds.pointerId) return;
  dragState = null;
  try { $('#app').releasePointerCapture(e.pointerId); } catch {}
  document.body.classList.remove('tab-dragging');
  ds.node.classList.remove('dragging');
  document.querySelectorAll('.tab.dragging').forEach((n) => n.classList.remove('dragging'));
  clearDropMarks();
  markJoin(null);
  showSplitDrop(null);
  if (!ds.started) { if (ds.collapse) clearTabSel(); return; }
  if (ds.split && ds.mode === 'reorder') { const z = ds.split; openSplit(z.keep, ds.t, z.side); return; }
  if (ds.offStrip && ds.mode === 'reorder') return;
  if (ds.mode === 'window' || ds.mode === 'tearing') {
    // the pointer went to the torn-off window: that window reports the end of the drag
    if (e.type !== 'pointerup') return;
    windowDrag = false;
    api.dragEnd(e.screenX, e.screenY);
    return;
  }
  const list = ds.list || [ds.t];
  if (ds.chip) { for (const x of list) x.groupId = ds.chip.dataset.gid; normalizeGroups(); renderTabs(); saveSession(); return; }
  const slot = dropSlot(e.clientX, e.clientY);
  const anchor = slot.node ? tabs.find((x) => x.id === Number(slot.node.dataset.id)) : null;
  const rest = tabs.filter((x) => !list.includes(x));
  let at;
  if (!anchor) at = rest.length;
  else if (list.includes(anchor)) at = rest.filter((x) => tabs.indexOf(x) < tabs.indexOf(anchor)).length; // dropped on its own place
  else at = rest.indexOf(anchor) + (slot.after ? 1 : 0);
  rest.splice(at, 0, ...list);
  tabs.splice(0, tabs.length, ...rest);
  if (ds.join !== undefined) for (const x of list) x.groupId = ds.join;
  normalizeGroups();
  renderTabs();
  saveSession();
}
window.addEventListener('pointerup', endTabDrag);
window.addEventListener('pointercancel', endTabDrag);
// when the torn-off window takes the pointer over, this window just tidies up
document.addEventListener('lostpointercapture', (e) => { if (dragState && dragState.started && dragState.mode !== 'reorder') endTabDrag(e); }, true);
// another window's tab is being dragged over this one: show where it would land
/** a tab from another window is over this tab bar: it shows up right where it would land (Chrome-style) */
let dropGhost = null;
function clearDropGhost() { if (dropGhost) { dropGhost.remove(); dropGhost = null; } }
function showDropGhost(slot, names) {
  const vertical = vertTabsOn();
  const box = $(vertical ? '#vtabs-list' : '#tabs');
  if (!box) return;
  const label = ((names && names[0]) || tr('doc.untitled')) + (names && names.length > 1 ? ` +${fa(names.length - 1)}` : '');
  if (!dropGhost) {
    dropGhost = el('div', { class: 'tab active drop-ghost', 'aria-hidden': 'true' }, el('span', { class: 't-title' }, ''));
  }
  const tt = dropGhost.querySelector('.t-title');
  tt.textContent = markedName(label); tt.dir = bidi(label);
  const ref = slot && slot.node ? (slot.after ? slot.node.nextSibling : slot.node) : null;
  if (dropGhost.parentNode !== box || dropGhost.nextSibling !== ref) box.insertBefore(dropGhost, ref);
}
function onDragHover(p) {
  const on = !!p;
  let inStrip = false;
  if (on) {
    if (vertTabsOn()) { const r = $('#vtabs').getBoundingClientRect(); inStrip = p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; }
    else inStrip = p.y >= 0 && p.y <= $('#topbar').getBoundingClientRect().bottom;
  }
  document.body.classList.toggle('tab-drop', inStrip);
  if (inStrip) {
    const slot = dropSlot(p.x, p.y);
    document.querySelectorAll('.tab.drag-over, .tab.drag-over-after').forEach((n) => n.classList.remove('drag-over', 'drag-over-after'));
    showDropGhost(slot, p.names);
  } else clearDropMarks();
  return inStrip;
}
function groupChip(g, vertical) {
  const count = tabs.filter((t) => t.groupId === g.id).length;
  const chip = el('div', { class: (vertical ? 'vgroup' : 'tgroup') + (g.collapsed ? ' collapsed' : ''), style: `--g:${colorOf(g)};--gt:${groupText(g)}`, title: g.collapsed ? tr('group.expand') : tr('group.collapse'), 'data-gid': g.id },
    vertical ? el('span', { class: 'vg-chev', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>' }) : null,
    el('span', { class: 'g-name', dir: bidi(g.name) }, markedName(g.name) || (vertical ? tr('group.defaultName') : '')),
    (g.collapsed || vertical) ? el('span', { class: 'g-count' }, fa(count)) : null);
  chip.addEventListener('click', () => toggleGroup(g));
  chip.addEventListener('contextmenu', (e) => { e.preventDefault(); groupMenu(g, e.clientX, e.clientY); });
  return chip;
}
const markCrowding = watchTabCrowding(() => (vertTabsOn() ? $('#vtabs-list') : $('#tabs')));
function renderTabs() {
  normalizeSplit();
  normalizeGroups();
  for (const id of [...tabSel]) if (!tabs.some((t) => t.id === id)) tabSel.delete(id);
  if (tabSel.size < 2) tabSel.clear();
  const vertical = vertTabsOn();
  const hbox = $('#tabs');
  const vbox = $('#vtabs-list');
  hbox.innerHTML = '';
  if (vbox) vbox.innerHTML = '';
  const box = vertical ? vbox : hbox;
  let lastGroup = null;
  for (const t of tabs) {
    const g = t.groupId ? groups.get(t.groupId) : null;
    if (g && g.id !== lastGroup) box.append(groupChip(g, vertical));
    lastGroup = g ? g.id : null;
    if (g && g.collapsed) continue;
    if (split && split.b != null && t.id === split.b) continue;
    if (split && split.b != null && t.id === split.a) { box.append(pairNode(vertical)); continue; }
    box.append(tabNode(t, vertical));
  }
  updateSplitBits();
  paintFindBadges();
  markCrowding();
  if (vertical) box.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest' });
}

function activateTab(id, { keepFocus = false } = {}) {
  closeTranslate();
  closeFedora();
  const t = tabs.find((x) => x.id === id);
  if (!t) return;
  if (t.groupId && groups.get(t.groupId)?.collapsed) { groups.get(t.groupId).collapsed = false; setTimeout(renderTabs, 0); }
  const prev = active();
  if (prev && prev !== t) rememberPos(prev);
  // leaving a split pair: its other document keeps its place across a restart too
  const mate = split && prev && (prev.id === split.a || prev.id === split.b) && tabById(prev.id === split.a ? split.b : split.a);
  if (mate && mate !== t) rememberPos(mate);
  activeId = id;
  for (const x of tabs) x.pane.classList.toggle('active', x.id === id);
  applySplit();
  // only flip classes here: rebuilding the tab bar mid-click would swallow clicks and drags
  const nodes = document.querySelectorAll<HTMLElement>('#tabs .tab, #vtabs-list .tab');
  if (nodes.length === tabs.length && !(t.groupId && groups.get(t.groupId)?.collapsed)) {
    nodes.forEach((n) => n.classList.toggle('active', Number(n.dataset.id) === id));
    document.querySelector('#vtabs-list .tab.active')?.scrollIntoView({ block: 'nearest' });
    paintTabMarks();
    markCrowding();
  } else renderTabs();
  updateTitle();
  updateStatus();
  renderOutline();
  highlightTreeCurrent();
  markRecentCurrent($('#side-body'), isActivePath);
  if (historyPanel.visible()) historyPanel.refresh();
  applyPendingScroll(t);
  showSelectionCount('');
  if (findOpen()) findFollowTab();
  if (!keepFocus) focusEditor(t);
  saveSessionSoon();
}
function focusEditor(t) {
  requestAnimationFrame(() => {
    const y = t.pane.scrollTop;
    if (t.locked) return;
    if (t.mode === 'source' && t.cm) t.cm.focus();
    else { try { getView(t.crepe).focus(); } catch {} }
    // focusing puts the browser caret back and can scroll to it: keep the reader where they were
    if (t.pane.scrollTop !== y) t.pane.scrollTop = y;
    requestAnimationFrame(() => { if (t.pane.scrollTop !== y) t.pane.scrollTop = y; });
  });
}
function cycleTab(dir) {
  if (tabs.length < 2) return;
  const i = tabs.findIndex((t) => t.id === activeId);
  activateTab(tabs[(i + dir + tabs.length) % tabs.length].id);
}

// ======================================================================
// split view: two documents side by side
// ======================================================================
const ICON_SPLIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M12 4.5v15"/></svg>';
const SEPARATE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="7.5" height="14" rx="2"/><rect x="13.5" y="5" width="7.5" height="14" rx="2"/></svg>';
const SWAP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg>';
const SPLIT_MIN = 360, SPLIT_MIN_H = 240;
const DOTS_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/></svg>';
const STACK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M3 12h18"/></svg>';
let split: SplitState | null = null;
const tabById = (id) => tabs.find((t) => t.id === id);
const inSplit = (t) => !!split && !!t && split.b != null && (t.id === split.a || t.id === split.b);
const splitOn = () => document.body.classList.contains('split-on');
/** width the two sheets can share */
function splitRoom(vert = split && split.vert) {
  const wrap = $('#split-wrap');
  if (!wrap) return 0;
  return (vert ? wrap.clientHeight : wrap.clientWidth) - 20;
}
const roomForTwo = () => splitRoom() >= (split && split.vert ? SPLIT_MIN_H : SPLIT_MIN) * 2;
const noRoom = () => toast(tr('split.noRoom'), 'info');
/** the two documents of the pair stay next to each other in the tab bar, in the same group */
function normalizeSplit() {
  if (!split) return;
  const a = tabById(split.a), b = split.b != null ? tabById(split.b) : null;
  if (!a || (split.b != null && !b)) { split = null; return; }
  if (!b) return;
  b.groupId = a.groupId;
  const ia = tabs.indexOf(a), ib = tabs.indexOf(b);
  if (ib !== ia + 1) { tabs.splice(ib, 1); tabs.splice(tabs.indexOf(a) + 1, 0, b); }
}
function pairNode(vertical) {
  const a = tabById(split.a), b = tabById(split.b);
  const on = activeId === a.id || activeId === b.id;
  return el('div', { class: 'tab-pair' + (on ? ' on' : '') + (vertical ? ' v' : ''), title: tr('toolbar.split') },
    el('span', { class: 'tp-ic', html: ICON_SPLIT }), tabNode(a, vertical), tabNode(b, vertical));
}
/** open b beside a; side: where b goes ('left' by default, so the current document stays on the right) */
function openSplit(a, b, side = 'left') {
  if (!a || !b || a === b) return;
  if (!roomForTwo()) { noRoom(); return; }
  const ratio = split && split.b != null ? split.ratio : 0.5, vert = !!(split && split.vert);
  split = side === 'right' ? { a: b.id, b: a.id, ratio, vert } : { a: a.id, b: b.id, ratio, vert };
  renderTabs();
  activateTab(b.id);
  saveSessionSoon();
}
/** the second side asks which document to open */
function pickSplit() {
  const a = active();
  if (!a) return;
  if (!roomForTwo()) { noRoom(); return; }
  split = { a: a.id, b: null, ratio: split && split.b != null ? split.ratio : 0.5, vert: !!(split && split.vert) };
  applySplit();
  const first = $('#split-pick button');
  if (first) first.focus();
}
function endSplit(keepId = activeId) {
  if (!split) return;
  split = null;
  renderTabs();
  if (tabById(keepId)) activateTab(keepId); else applySplit();
  saveSessionSoon();
}
function toggleSplit() {
  if (split && (activeId === split.a || activeId === split.b)) endSplit(activeId);
  else pickSplit();
}
function swapSides() {
  if (!split || split.b == null) return;
  split = { ...split, a: split.b, b: split.a, ratio: 1 - split.ratio };
  renderTabs();
  applySplit();
  saveSessionSoon();
}
/** «بستن این طرف»: the document stays open as a normal tab; the other side fills the window */
function hideSide(t) {
  if (!inSplit(t)) return;
  const prev = { ...split };
  const other = t.id === split.a ? split.b : split.a;
  split = null;
  renderTabs();
  activateTab(other);
  saveSessionSoon();
  toast(tr('split.closedSideToast', { name: tabTitle(t) }), 5000, { label: tr('common.restore'), run: () => {
    if (!tabById(prev.a) || !tabById(prev.b)) return;
    if (!roomForTwo()) { noRoom(); return; }
    split = prev; renderTabs(); activateTab(t.id); saveSessionSoon();
  } });
}
/** the document shown on one side of the pair changes; the other side stays */
function switchSide(side: 'a' | 'b', t: Tab) {
  if (!split || split[side] === t.id) return;
  if (inSplit(t)) swapSides();
  else split = { ...split, [side]: t.id };
  renderTabs();
  activateTab(t.id);
  saveSessionSoon();
}
/** a document from «open file» or «new document», or null when nothing came of it */
async function documentFrom(make: () => Promise<Tab | null>): Promise<Tab | null> {
  const before = new Set(tabs);
  const made = await make();
  return made ?? tabs.find((x) => !before.has(x)) ?? active() ?? null;
}
const fromDialog = async (): Promise<Tab | null> => { await openDialog(); return null; };
const fromNewTab = (): Promise<Tab | null> => newTab({ activate: false });
function openSwitcher(side: 'a' | 'b', name: HTMLElement) {
  const here = tabById(split?.[side]);
  if (!here) return;
  if (here.id !== activeId) activateTab(here.id);
  const pair = { ...split };
  const fill = async (make: () => Promise<Tab | null>) => {
    const got = await documentFrom(make);
    if (!got || got.id === pair[side === 'a' ? 'b' : 'a']) return;
    // opening a file replaces an empty untitled tab, and with it goes the pair it was part of
    if (!split && tabById(pair[side === 'a' ? 'b' : 'a'])) split = pair;
    switchSide(side, got);
  };
  const docs = tabs.map((t) => ({
    title: tabTitle(t), dir: bidi(tabTitle(t)), state: t === here ? 'here' as const : inSplit(t) ? 'other-side' as const : 'open' as const,
    pick: () => { switchSide(side, t); },
  }));
  const r = name.getBoundingClientRect();
  name.classList.add('on');
  showMenu([{ className: 'doc-switch', panel: () => docSwitcher({ docs, openFile: () => { void fill(fromDialog); }, newDoc: () => { void fill(fromNewTab); } }) }],
    langDir() === 'rtl' ? r.right : r.left, r.bottom + 6, () => name.classList.remove('on'));
}
function splitHead(side) {
  const tabOf = () => tabById(split ? (side === 'a' ? split.a : split.b) : null);
  const dots = el('button', { class: 'sh-b', type: 'button', title: tr('split.sideOptions'), 'aria-label': tr('split.sideOptions'), 'aria-haspopup': 'menu', html: DOTS_ICON });
  const x = el('button', { class: 'sh-b', type: 'button', title: tr('split.closeSide'), 'aria-label': tr('split.closeSide'), html: ICON.x });
  const name = el('button', { class: 'sh-name', type: 'button', title: tr('split.switchDoc'), 'aria-haspopup': 'menu' }, el('span', { class: 'sh-t' }), el('span', { class: 'sh-c', html: ICON.chevDown }));
  name.addEventListener('click', () => { openSwitcher(side, name); });
  const head = el('div', { class: 'split-head', 'data-side': side, hidden: true },
    name, el('span', { class: 'sh-sep' }), dots, x);
  dots.addEventListener('click', () => {
    const t = tabOf();
    if (!t) return;
    if (t.id !== activeId) activateTab(t.id);
    const v = !!split.vert;
    const r = dots.getBoundingClientRect();
    dots.classList.add('on');
    showMenu([
      { icon: ICON.window, label: tr('split.openInNewWindow'), run: () => detachTabs([t], false) },
      { icon: SEPARATE_ICON, label: tr('split.separateTabs'), run: () => endSplit(t.id) },
      { icon: SWAP_ICON, label: v ? tr('split.swapVert') : tr('split.swapHoriz'), run: swapSides },
      { icon: v ? ICON_SPLIT : STACK_ICON, label: v ? tr('split.viewSideBySide') : tr('split.viewTopBottom'), run: () => setSplitVert(!v) },
    ], langDir() === 'rtl' ? r.right : r.left, r.bottom + 4, () => dots.classList.remove('on'));
  });
  x.addEventListener('click', () => { const t = tabOf(); if (t) hideSide(t); });
  return head;
}
function setSplitVert(v) {
  if (!split) return;
  const prev = split.vert;
  split.vert = v;
  if (!roomForTwo()) { split.vert = prev; noRoom(); return; }
  applySplit();
  requestAnimationFrame(checkNarrow);
  saveSessionSoon();
}
function splitPicker() {
  return el('div', { id: 'split-pick', hidden: true });
}
function paintPicker() {
  const box = $('#split-pick');
  const a = tabById(split.a);
  const others = tabs.filter((t) => t !== a);
  const chooseNew = async (make) => {
    const keep = split && split.a;
    const got = await documentFrom(make);
    const ka = tabById(keep);
    if (ka && got && got !== ka) openSplit(ka, got);
  };
  box.innerHTML = '';
  box.append(
    el('b', {}, tr('split.pickTitle')),
    others.length ? el('span', { class: 'sp-sub' }, tr('split.fromOpenTabs')) : null,
    others.length ? el('div', { class: 'sp-list' }, others.map((t) => el('button', { type: 'button', onclick: () => openSplit(a, t) },
      el('span', { class: 'ic', html: ICON.file || '' }), el('span', { class: 'sp-n', dir: bidi(tabTitle(t)) }, markedName(tabTitle(t)))))) : null,
    el('div', { class: 'sp-acts' },
      el('button', { type: 'button', class: 'btn', onclick: () => chooseNew(fromNewTab) }, tr('menu.file.newTab')),
      el('button', { type: 'button', class: 'btn', onclick: () => chooseNew(fromDialog) }, tr('split.openFile')),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => endSplit(a.id) }, tr('common.cancel'))),
    el('span', { class: 'sp-hint' }, tr('split.dragHint')));
  const list = box.querySelector<HTMLElement>('.sp-list');
  if (list) scrollFade(list);
}
/** put each document in its sheet; idempotent, called whenever the active tab, the pair or the room changes */
const paneVisible = (t) => t.pane.getClientRects().length > 0;
/** a value not yet put back is never replaced: a pane that was just moved reads 0 */
function keepSplitScroll(t) {
  if (t.splitScroll == null && paneVisible(t)) t.splitScroll = t.pane.scrollTop;
}
function restoreSplitScroll(t) {
  if (t.splitScroll == null || !paneVisible(t)) return;
  const y = t.splitScroll;
  t.splitScroll = undefined;
  t.pane.scrollTop = y;
  if (t.pane.scrollTop !== y) requestAnimationFrame(() => { t.pane.scrollTop = y; });
}
function applySplit() {
  const sheet = $('#sheet'), sheet2 = $('#sheet2'), dv = $('#split-dv'), ed = $('#editors'), ed2 = $('#editors2');
  if (!sheet2) return;
  if (split) {
    const okA = tabById(split.a), okB = split.b == null || tabById(split.b);
    if (!okA || !okB || (split.b == null && activeId !== split.a)) split = null;
  }
  const pairOn = !!split && (activeId === split.a || activeId === split.b);
  const show = pairOn && roomForTwo();
  const A = split && tabById(split.a), B = split && split.b != null ? tabById(split.b) : null;
  const was = splitOn();
  document.body.classList.toggle('split-on', show);
  document.body.classList.toggle('split-vert', show && !!split.vert);
  const sheetOf = (t) => (show && t === B ? ed2 : ed);
  // moving a pane resets its scroll, and a hidden pane can be neither read nor scrolled (#86)
  for (const t of tabs) if (t.pane.parentNode !== sheetOf(t)) keepSplitScroll(t);
  sheet2.hidden = !show; dv.hidden = !show;
  paintSync();
  for (const t of tabs) {
    const want = sheetOf(t);
    if (t.pane.parentNode !== want) want.append(t.pane);
    t.pane.classList.toggle('shown', show && (t === A || t === B));
  }
  const picking = show && !B;
  $('#split-pick').hidden = !picking;
  ed2.hidden = picking;
  for (const t of tabs) restoreSplitScroll(t);
  if (picking) paintPicker();
  const actSheet = show && B && activeId === B.id ? sheet2 : sheet;
  sheet.classList.toggle('split-act', show && actSheet === sheet);
  sheet2.classList.toggle('split-act', show && actSheet === sheet2);
  // the full status bar belongs to the side being worked on; the find card stays with its own document
  const sb = $('#statusbar');
  if (sb.parentNode !== actSheet) actSheet.append(sb);
  placeFindCard();
  sheet.style.flex = show ? `${split.ratio} 1 0` : '';
  sheet2.style.flex = show ? `${1 - split.ratio} 1 0` : '';
  updateSplitBits();
  paintMiniBars();
  if (was !== show) requestAnimationFrame(checkNarrow);
}
function updateSplitBits() {
  const on = splitOn();
  const btn = $('#btn-split');
  if (btn) {
    const pairOn = !!split && (activeId === split.a || activeId === split.b);
    btn.classList.toggle('on', pairOn);
    btn.setAttribute('aria-pressed', String(pairOn));
    btn.title = pairOn ? tr('split.singleDoc') : tr('toolbar.split');
  }
  const pairOn = !!split && (activeId === split.a || activeId === split.b);
  for (const n of document.querySelectorAll('.tab-pair')) n.classList.toggle('on', pairOn);
  for (const h of document.querySelectorAll<HTMLElement>('.split-head')) {
    const t = on && split ? tabById(h.dataset.side === 'a' ? split.a : split.b) : null;
    h.hidden = !t;
    if (t) { const n = h.querySelector<HTMLElement>('.sh-t'); n.textContent = markedName(tabTitle(t)); n.dir = bidi(tabTitle(t)); }
  }
}
/** the side not being worked on keeps a quiet status bar of its own */
function paintMiniBars() {
  for (const m of document.querySelectorAll<HTMLElement>('.st-mini')) {
    const side = m.dataset.side;
    const id = split ? (side === 'a' ? split.a : split.b) : null;
    const t = splitOn() ? tabById(id) : null;
    const show = !!t && t.id !== activeId;
    m.hidden = !show;
    if (!show) continue;
    const { words } = countWords(t.md);
    m.innerHTML = '';
    m.append(el('span', { class: 'chip' }, tr('status.words', { n: fa(words) })));
    if (t.locked) m.append(el('span', { class: 'chip', html: ICON.lock + `<span>${tr('safeMode.on')}</span>` }));
    if (t.dirty) m.append(el('span', { class: 'chip' }, tr('status.unsaved')));
  }
}
const SYNC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v16M8 4L4.8 7.2M8 4l3.2 3.2M16 20V4M16 20l-3.2-3.2M16 20l3.2-3.2"/></svg>';
/** on the line between the two documents, because it belongs to both */
function syncButton() {
  const b = el('button', { id: 'split-sync', type: 'button', html: SYNC_ICON });
  // pressing the button must not start dragging the divider under it
  for (const type of ['pointerdown', 'dblclick']) b.addEventListener(type, (e) => { e.stopPropagation(); });
  b.addEventListener('click', () => {
    if (!split) return;
    split.sync = !split.sync;
    paintSync();
    const t = active();
    if (t) lineUpScroll?.(t.pane);
    saveSessionSoon();
  });
  return b;
}
function paintSync() {
  const b = $('#split-sync');
  const on = !!split?.sync;
  b.hidden = !split || split.b == null;
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', tr('split.sync'));
  b.title = on ? tr('split.syncOff') : tr('split.sync');
}
let lineUpScroll: ((leader: HTMLElement) => void) | null = null;
function syncedDoc(t: Tab): SyncedDoc {
  return {
    scroller: t.pane,
    side: () => {
      const headings: { text: string; top: number }[] = [];
      for (const h of docHeadings(t)) {
        const top = outlineTop(t, h, t.pane);
        if (top != null) headings.push({ text: h.text.trim(), top: top + t.pane.scrollTop - SYNC_HEADING_GAP });
      }
      return { headings, max: t.pane.scrollHeight - t.pane.clientHeight };
    },
  };
}
/** a heading counts as «at the top» a little below the edge */
const SYNC_HEADING_GAP = 24;
function syncedPair(): [SyncedDoc, SyncedDoc] | null {
  if (!split?.sync || !splitOn()) return null;
  const a = tabById(split.a), b = tabById(split.b);
  return a && b ? [syncedDoc(a), syncedDoc(b)] : null;
}
function setupDivider(dv) {
  dv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !split) return;
    e.preventDefault();
    dv.setPointerCapture(e.pointerId);
    dv.classList.add('drag');
    document.body.classList.add('split-resizing');
    const r1 = $('#sheet').getBoundingClientRect(), r2 = $('#sheet2').getBoundingClientRect();
    const vert = !!split.vert;
    const rightIsA = r1.left > r2.left;
    const L = Math.min(r1.left, r2.left), R = Math.max(r1.right, r2.right), T = Math.min(r1.top, r2.top), B = Math.max(r1.bottom, r2.bottom);
    const W = vert ? B - T : R - L;
    const lim = Math.min(0.5, (vert ? SPLIT_MIN_H : SPLIT_MIN) / W);
    const move = (ev) => {
      let ratio = vert ? (ev.clientY - T) / W : rightIsA ? (R - ev.clientX) / W : (ev.clientX - L) / W;
      ratio = Math.min(1 - lim, Math.max(lim, ratio));
      split.ratio = ratio;
      $('#sheet').style.flex = `${ratio} 1 0`;
      $('#sheet2').style.flex = `${1 - ratio} 1 0`;
    };
    const up = () => {
      dv.removeEventListener('pointermove', move); dv.removeEventListener('pointerup', up); dv.removeEventListener('pointercancel', up);
      dv.classList.remove('drag');
      document.body.classList.remove('split-resizing');
      checkNarrow();
      saveSessionSoon();
    };
    dv.addEventListener('pointermove', move); dv.addEventListener('pointerup', up); dv.addEventListener('pointercancel', up);
  });
  dv.addEventListener('dblclick', () => { if (!split) return; split.ratio = 0.5; applySplit(); checkNarrow(); saveSessionSoon(); });
}
/** a tab dragged onto the page: which half it would open in, beside the document that was open before */
function canSplitDrag(ds) {
  if (!ds.list || ds.list.length !== 1 || tabs.length < 2 || splitOn()) return false;
  const keep = tabById(ds.prevId);
  return !!keep && keep !== ds.t;
}
function splitDropAt(e, ds) {
  if (!canSplitDrag(ds)) return null;
  const keep = tabById(ds.prevId);
  const r = $('#sheet').getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
  if (r.width < SPLIT_MIN) return null;
  const rtl = getComputedStyle($('#main')).direction === 'rtl';
  const leftHalf = e.clientX < r.left + r.width / 2;
  return { keep, side: leftHalf ? 'left' : 'right', rect: r, leftHalf, rtl };
}
function showSplitDrop(z) {
  let ov = $('#split-drop');
  if (!z) { if (ov) ov.remove(); return; }
  if (!ov) {
    ov = el('div', { id: 'split-drop' }, el('span', {}, el('span', { class: 'ic', html: ICON_SPLIT }), el('span', { class: 'sd-t' })));
    document.body.append(ov);
  }
  const r = z.rect, half = r.width / 2;
  Object.assign(ov.style, { top: r.top + 'px', height: r.height + 'px', width: half + 'px', left: (z.leftHalf ? r.left : r.left + half) + 'px' });
  ov.querySelector('.sd-t').textContent = z.leftHalf ? tr('split.dropLeft') : tr('split.dropRight');
}

/** whether closing the tab now would lose something */
const holdsUnsaved = (t: Tab): boolean => t.dirty && needsDraft(t, textOf(t));
/** before a tab closes: a save that is under way finishes, and with autosave on the last changes are saved now, not in a moment */
async function settle(t: Tab): Promise<void> {
  await t.keeping;
  catchUp(t);
  if (settings.autosave && t.dirty && (t.path || livesInTelegram(t))) await save(t, false, true);
}
const closingNow = new WeakSet<Tab>();
interface LetGoOptions { moved?: boolean; keepDraft?: boolean; quiet?: boolean }
/**
 * Nothing is asked: what is not saved waits under «recent».
 * @param options `moved`: another window has it now; `keepDraft`: with its draft; `quiet`: the caller says what happened
 */
async function closeTab(t: Tab, options: LetGoOptions = {}): Promise<boolean> {
  if (closingNow.has(t) || !tabs.includes(t)) return false;
  closingNow.add(t);
  try { return await letGo(t, options); } finally { closingNow.delete(t); }
}
async function letGo(t: Tab, { moved = false, keepDraft = false, quiet = false }: LetGoOptions): Promise<boolean> {
  if (moved) await t.keeping; else await settle(t);
  const unsaved = !moved && holdsUnsaved(t);
  // closing the last tab closes the window, and that keeps the document where it is
  if (unsaved && tabs.length === 1) { await requestClose(); return true; }
  const kept = unsaved && await shelve(t);
  if (unsaved && !kept && !(await askBeforeLosing(t))) return false;
  rememberPos(t);
  if (moved && (keepDraft || !t.path)) clearTimeout(t.draftTimer); // the other window goes on with the same draft
  else if (kept) { clearTimeout(t.draftTimer); dropTabMeta(t.draftId); }
  else dropDraft(t);
  // a last snapshot so nothing typed is ever lost
  if (t.path && t.md !== t.lastSnap) api.historyAdd(t.path, t.md, 'auto').catch(() => {});
  const closed = !moved && (t.path || t.md.trim()) ? closedTabOf(t, kept) : null;
  const before = sessionState();
  const i = tabs.indexOf(t);
  tabs.splice(i, 1);
  if (t.path) api.unwatch(t.path);
  clearTimeout(t.saveTimer);
  try { t.cm && t.cm.destroy(); await t.crepe.destroy(); } catch {}
  t.pane.remove();
  if (split && (split.a === t.id || split.b === t.id)) split = null;
  if (!tabs.length) {
    if (moved) await newTab();
    else { await persistNow().catch(() => {}); await api.closeNow({ session: { ...before, tabs: [] }, tab: closed }); return true; }
  } else if (activeId === t.id) activateTab(tabs[Math.min(i, tabs.length - 1)].id);
  else { renderTabs(); applySplit(); }
  if (closed) void api.tabClosed(closed);
  saveSession();
  if (kept) { void renderRecent(); if (!quiet) announceShelved([t]); }
  return true;
}
/** only when its text could not be kept (the disk is full, …) */
async function askBeforeLosing(t: Tab): Promise<boolean> {
  activateTab(t.id);
  const r = await modal({
    title: tr('dialog.unsaved.saveOneTitle', { name: tabTitle(t) }),
    text: tr('dialog.unsaved.loseChanges'),
    buttons: [{ label: tr('common.dontSave'), value: 'discard', danger: true, aside: true }, { label: tr('common.cancel'), value: null }, { label: tr('common.save'), value: 'save', primary: true }],
  });
  return r === 'discard' || (r === 'save' && save(t));
}

// ---------- tabs closed with unsaved work ----------
async function shelve(t: Tab): Promise<boolean> {
  try {
    await writeDraft(t);
    await api.draftSave(t.draftId, textOf(t), { ...draftAbout(t), closed: Date.now(), name: nameOnly(fileNameOf(t)), title: t.title ?? undefined, align: t.align ?? undefined });
    return true;
  } catch { return false; }
}
let closedToast: HTMLElement | null = null;
function announceShelved(list: Tab[]): void {
  const [first] = list;
  if (!first) return;
  const text = list.length > 1 ? tr('toast.closedMany', { n: fa(list.length), days: fa(30) })
    : tr(first.path ? 'toast.closedWithChanges' : 'toast.closedUnsaved', { name: first.path ? basename(first.path) : nameOnly(fileNameOf(first)), days: fa(30) });
  const ids = list.map((t) => t.draftId);
  closedToast = toast(text, 7000, { label: tr('common.restore'), run: async () => { for (const id of ids) await unshelve(id); } }, 'info');
}
/** brings a closed document back into a tab */
async function unshelve(id: DraftId): Promise<Tab | null> {
  const draft = await api.draftRead(id);
  void api.forgetClosed([id]);
  if (!draft || !parseDraftAbout(draft.about).closed) { // brought back another way meanwhile, or dropped
    const back = tabs.find((t) => t.draftId === id);
    if (back) activateTab(back.id); else toast(tr('toast.unsavedGone'), 'info');
    void renderRecent();
    return back ?? null;
  }
  const cur = active();
  const blank = cur && !cur.path && !cur.md.trim() ? cur : null;
  const t = await openDraft(draft);
  if (!t) return null;
  closedToast?.remove();
  await writeDraft(t); // it is open again, so no longer among the closed ones
  activateTab(t.id);
  if (blank && blank !== t) await closeTab(blank);
  void renderRecent();
  void askChangedOutside();
  return t;
}
/** a file is opened whose tab was closed with unsaved changes: they come back with it */
async function bringChangesBack(t: Tab): Promise<void> {
  const left = (await shelvedDocs()).find((x) => samePath(x.path, t.path));
  const draft = left ? await api.draftRead(left.id) : null;
  if (!draft || t.dirty) return;
  applyDraft(t, draft);
  if (!t.dirty) return;
  await writeDraft(t);
  t.pane.prepend(backNote(() => { void backToFile(t); }));
  closedToast?.remove();
  void renderRecent();
  void askChangedOutside();
}
async function backToFile(t: Tab): Promise<void> {
  await api.historyAdd(t.path, t.md, 'auto');
  setContent(t, t.diskContent, { asSaved: true });
  dropDraft(t);
}
async function dropShelved(doc: Shelved): Promise<void> {
  const draft = await api.draftRead(doc.id);
  await api.draftDelete(doc.id);
  void renderRecent();
  if (!draft) return;
  toast(tr(doc.path ? 'toast.changesDropped' : 'toast.docDropped', { name: doc.name }), 6000, { label: tr('common.restore'), run: async () => {
    await api.draftSave(doc.id, draft.content, draft.about);
    void renderRecent();
  } }, 'info');
}
// ---------- Ctrl+Shift+T: closed tabs and windows ----------
function closedTabOf(t: Tab, kept: boolean): ClosedTab {
  const g = t.groupId ? groups.get(t.groupId) : null;
  return {
    draft: kept ? t.draftId : null, path: t.path, content: t.path ? null : t.md, title: t.title, index: tabs.indexOf(t),
    mode: t.mode, align: t.align, group: g ? { id: g.id, name: g.name, color: g.color } : null,
    telegramId: t.telegramId, fromTelegram: !!t.fromTelegram, lightImages: !!t.lightImages,
  };
}
async function openClosedTab(c: ClosedTab): Promise<Tab | null> {
  if (c.draft) return unshelve(c.draft);
  if (c.path) return openPath(c.path);
  const t = await newTab({ content: c.content ?? '', title: c.title ?? null });
  if (c.telegramId) linkToTelegram(t, c.telegramId, !!c.fromTelegram, !!c.lightImages);
  if (!c.fromTelegram) t.baseline = '';
  contentChanged(t, t.md);
  return t;
}
/** a closed tab comes back where it was: its place, its group and its view */
async function reopenTab(raw: unknown): Promise<void> {
  const c = parseClosedTab(raw);
  if (!c) return;
  const open = new Set(tabs);
  const t = await openClosedTab(c);
  if (!t || open.has(t)) return;
  tabs.splice(tabs.indexOf(t), 1);
  tabs.splice(Math.min(Math.max(c.index, 0), tabs.length), 0, t);
  if (c.group) {
    if (!groups.has(c.group.id)) groups.set(c.group.id, { ...c.group, collapsed: false });
    t.groupId = c.group.id;
  }
  if (c.align) { t.align = c.align; applyTabDir(t); }
  if (c.mode === 'source') setMode(t, 'source');
  normalizeGroups(); renderTabs(); saveSessionSoon();
}
/** tabs handed over by other windows, one hand-over after the other */
let receiving: Promise<void> = Promise.resolve();
/** the window these documents came from opens again: they go back, with what was typed here since */
async function giveBack(ids: readonly string[]): Promise<void> {
  await receiving;
  for (const t of tabs.filter((one) => one.draftId && ids.includes(one.draftId))) {
    await t.keeping;
    catchUp(t);
    if (!needsDraft(t, textOf(t))) continue;
    clearTimeout(t.draftTimer);
    await api.draftSave(t.draftId, textOf(t), { ...draftAbout(t), title: t.title ?? undefined, align: t.align ?? undefined });
    await closeTab(t, { moved: true, keepDraft: true });
  }
}

function tabMenu(t, x, y) {
  const others = [...groups.values()].filter((g) => g.id !== t.groupId);
  const cur = active();
  showMenu([
    inSplit(t) ? { icon: SEPARATE_ICON, label: tr('split.separateDocs'), run: () => endSplit(t.id) }
      : t !== cur && cur ? { icon: ICON_SPLIT, label: tr('split.openBesideActive'), key: 'Ctrl+\\', run: () => openSplit(cur, t) }
        : { icon: ICON_SPLIT, label: tr('split.openBesideOther'), key: 'Ctrl+\\', run: () => pickSplit() },
    'sep',
    { icon: aiRenameOn() ? RENAME_AI_ICON : ICON.edit, label: tr('tabs.rename'), key: 'F2', run: () => startRename(t) },
    'sep',
    { icon: ICON.group, label: tr('tabs.addToNewGroup'), run: () => addToNewGroup(t) },
    others.length ? { icon: '', label: tr('tabs.addToGroup'), sub: others.map((g) => ({ label: g.name || tr('group.unnamed'), icon: `<span class="gdot" style="--g:${colorOf(g)}"></span>`, run: () => setGroup(t, g.id) })) } : null,
    t.groupId ? { icon: '', label: tr('tabs.removeFromGroup'), run: () => setGroup(t, null) } : null,
    t.groupId ? { icon: '', label: tr('group.edit'), run: () => groupMenuAt(groups.get(t.groupId)) } : null,
    'sep',
    { icon: ICON.window, label: tr('tabs.moveToNewWindow'), disabled: tabs.length < 2, run: () => detachTabs([t], false) },
    onTop() ? { icon: ICON.pinOff, label: tr('toolbar.unpin'), run: unpinWindow }
      : { icon: ICON.pin, label: tr('toolbar.pin'), run: () => pinTab(t) },
    winRole !== 'main' && !onTop() ? { icon: '', label: tr('tabs.returnToMain'), run: () => sendTabsToMain([t]) } : null,
    'sep',
    { icon: ICON.x, label: tr('common.close'), key: 'Ctrl+W', run: () => closeTab(t) },
    { icon: '', label: tr('tabs.closeOthers'), disabled: tabs.length < 2, run: () => closeTabs(tabs.filter((o) => o !== t)) },
    reopenMenuItem(),
    'sep',
    vtabsSwitch(),
    'sep',
    { icon: ICON.folder, label: tr('file.showInFolder'), disabled: !t.path, run: () => api.reveal(t.path) },
    { icon: ICON.file, label: tr('file.copyFile'), run: () => copyFileToClipboard(t) },
    { icon: ICON.copy, label: tr('file.copyPath'), disabled: !t.path, run: () => { navigator.clipboard.writeText(t.path); toast(tr('toast.pathCopied'), 'ok'); } },
    telegramConnected() ? { icon: SEND_ICON, label: tr('telegram.menu.sync'), switch: () => tabSynced(t), run: () => setTabSync(t, !tabSynced(t)) } : null,
  ], x, y);
}

/** the document goes on the clipboard as a file (paste it into a folder, a chat, an email), as it stands on screen, saved or not */
async function copyFileToClipboard(t: Tab) {
  catchUp(t);
  const text = textOf(t);
  if (!t.path && !text.trim()) { toast(tr('toast.docEmpty'), 'info'); return; }
  const onDisk = !!t.path && !t.dirty && await api.copyFile(t.path);
  if (onDisk || await api.copyTextFile(fileNameOf(t), text)) toast(tr('toast.fileCopied'), 'ok'); else toast(tr('toast.copyFileFailed'), 'err');
}

const vtabsSwitch = () => ({ icon: ICON.vtabs, label: tr('settings.look.verticalTabs'), switch: () => !!settings.verticalTabs, run: () => updateSettings({ verticalTabs: !settings.verticalTabs }) });
/** right-click on the empty part of the tab bar (top bar or vertical tab column) */
function stripMenu(x, y) {
  showMenu([
    { icon: ICON.plusSquare, label: tr('menu.file.newTab'), key: 'Ctrl+T', run: () => newTab() },
    reopenMenuItem(),
    'sep',
    vtabsSwitch(),
  ], x, y);
}

// ---------- emoji in the right-click menu: pinned ones on top, the last used ones remembered ----------
function emojiTools() {
  return {
    pins: () => settings.emojiPins || DEFAULT_PINS,
    recent: () => settings.emojiRecent || [],
    setPins: (list) => { settings.emojiPins = list; persistSettings(); },
    used: (e) => { settings.emojiRecent = [e, ...(settings.emojiRecent || []).filter((x) => x !== e)].slice(0, 16); persistSettings(); },
  };
}

// ---------- built-in extensions: translator and Google search ----------
function selectedText(t) {
  const v = getView(t.crepe);
  const { from, to, empty } = v.state.selection;
  return empty ? null : { v, from, to, text: selectedTextOf(v.state, '\n', ' ') };
}
function translateSelection(t, anchor = null) {
  if (!t || t.mode !== 'wysiwyg' || settings.extTranslate === false) return false;
  closeGaps(getView(t.crepe));
  const s = selectedText(t);
  if (!s || !s.text.trim()) { toast(tr('toast.selectTextFirst'), 'info'); return true; }
  openTranslate({
    view: s.v, text: s.text, from: s.from, to: s.to, anchor, api, toast, settings, align: tabAlign(t),
    setSettings: (patch) => updateSettings(patch),
    guard: () => { if (t.locked) { showLockedToast(); return true; } return false; },
    readOnly: () => !!t.locked,
  });
  return true;
}
/**
 * Ctrl+Shift+C: the selection as bare text (no bold, links, colours or Markdown signs), so it pastes
 * into any app without formatting. Paragraphs are separated by an empty line, list items and table
 * cells by a single line, Shift+Enter breaks stay as line breaks. Works in safe mode too.
 */
function plainSelection(t) {
  const ae = document.activeElement;
  // inside a code block or the source view: the selected characters as they are
  if ((ae && ae.closest && ae.closest('.cm-editor') && t.wys.contains(ae)) || t.mode === 'source') {
    if (t.mode === 'source' && t.cm) {
      return plainForClipboard(sourceSelectionText(t.cm.state));
    }
    return String(window.getSelection() || '');
  }
  const v = getView(t.crepe);
  if (v.state.selection.empty) return '';
  const parts = [];
  for (const [from, to] of rangesOf(v.state.selection)) v.state.doc.nodesBetween(from, to, (node, pos, parent) => {
    if (!node.isTextblock) return true;
    const a = Math.max(from, pos + 1) - pos - 1, b = Math.min(to, pos + node.nodeSize - 1) - pos - 1;
    if (b < a) return false;
    const text = node.textBetween(a, b, '\n', (leaf) => (/break/i.test(leaf.type.name) ? '\n' : ''));
    const tight = parent && /list_item|table_cell|table_header/.test(parent.type.name);
    const last = parts.at(-1);
    if (last?.pos === pos) last.text += text; // the next piece of the same line
    else parts.push({ text, tight, pos });
    return false;
  });
  return parts.map((x, i) => (i ? (x.tight && parts[i - 1].tight ? '\n' : '\n\n') : '') + x.text).join('').replace(/\s+$/, '');
}
async function copyPlainText(t) {
  if (!t) return;
  const text = plainSelection(t);
  if (!text.trim()) { toast(tr('toast.selectTextFirst'), 'info'); return; }
  try { await navigator.clipboard.writeText(text); toast(tr('toast.copiedPlain'), 'ok'); }
  catch { toast(tr('toast.copyRetry'), 'err'); }
}
function searchSelection(t) {
  if (!t || settings.extGoogle === false) return;
  const s = selectedText(t);
  if (s) googleSearch(api, s.text);
}

// ---------- built-in extension: text colour ----------
function colorTools(t) {
  return {
    enabled: settings.extColor !== false,
    last: settings.lastColor || DEFAULTS.lastColor,
    guard: () => { if (t.locked) { showLockedToast(); return true; } return false; },
    remember: (c) => { if (c && (c.color || c.bg)) updateSettings({ lastColor: { color: c.color || null, bg: c.bg || null } }); },
  };
}
/** Alt+H: give the selection the last colour used */
function applyLastColor(t) {
  if (!t || t.mode !== 'wysiwyg' || settings.extColor === false) return false;
  if (t.locked) { showLockedToast(); return true; }
  const v = getView(t.crepe);
  if (v.state.selection.empty) { toast(tr('toast.selectTextFirst'), 'info'); return true; }
  const c = settings.lastColor || DEFAULTS.lastColor;
  applyColor(t.crepe, { color: c.color || null, bg: c.bg || null });
  return true;
}

// ---------- built-in extension: image editor ----------
// The editor itself (imgedit.ts and its CSS) is loaded the first time it opens.
let imgEditMod = null;
const loadImgEditor = () => (imgEditMod ||= import('./imgedit.js'));
/** the image node behind a rendered image, its position, and what can be done with it */
function imageInfo(t, blk) {
  const v = getView(t.crepe);
  let pos = null, node = null;
  v.state.doc.descendants((n, p) => {
    if (node) return false;
    if (/image/.test(n.type.name) && v.nodeDOM(p) === blk) { pos = p; node = n; return false; }
  });
  if (!node) return null;
  const src = node.attrs.src || '';
  const ext = ((src.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
  let kind = 'file', abs = null;
  if (/^https?:/i.test(src)) kind = 'web';
  else if (/^data:image\//i.test(src)) kind = 'data';
  else if (/^(blob:)/i.test(src) || !src) kind = 'none';
  else {
    let p = src;
    if (/^file:/i.test(p)) p = decodeURI(p.replace(/^file:\/\/\/?/i, '/')).replace(/^\/([a-zA-Z]:)/, '$1');
    else if (!/^[a-zA-Z]:[\\/]/.test(p) && !p.startsWith('/')) p = t.path ? dirname(t.path) + '/' + decodeURI(p) : null;
    abs = p;
    if (!abs) kind = 'none';
  }
  const anim = ext === 'gif' || ext === 'svg' || /^data:image\/(gif|svg)/i.test(src);
  return { pos, node, src, ext, kind, abs, anim };
}
function canEditImage(info) { return info && !info.anim && info.kind !== 'none'; }
/** a button of the floating image tools: keeps the editor selection, and refuses quietly in safe mode */
function imageToolButton(t: Tab, cls: string, title: string, icon: string, run: () => void, text?: string) {
  const b = el('button', { class: 'fd-img-tool ' + cls, type: 'button', title, 'aria-label': title }, el('span', { class: 'ic', html: icon }), text || null);
  b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); run(); });
  return b;
}
/** the tools above a selected image (#81): edit (with its label), then caption, copy and delete */
function addImageTools(t: Tab, blk: HTMLElement) {
  if (t.mode !== 'wysiwyg') return;
  const ops = blk.querySelector('.image-wrapper .operation');
  if (!ops || ops.querySelector('.fd-img-tool')) return;
  const info = imageInfo(t, blk);
  if (!info) return;
  const guard = (run: () => void) => () => { if (t.locked) showLockedToast(); else run(); };
  if (settings.extImage !== false && info.kind === 'file' && !info.anim) {
    ops.prepend(imageToolButton(t, 'fd-img-edit lockable', tr('imgedit.title'), ICON.edit, guard(() => editImage(t, blk)), tr('editor.code.edit')),
      el('span', { class: 'fd-img-sep', 'aria-hidden': 'true' }));
  }
  ops.append(
    imageToolButton(t, 'fd-img-copy', tr('image.copy'), ICON.copy, () => copyImage(blk)),
    imageToolButton(t, 'fd-img-del lockable', tr('image.delete'), ICON.trash, guard(() => deleteImageBlock(t, blk))));
}
/** keys typed while a caption is still opening, written once it appears, in order */
let captionQueue: { blk: HTMLElement; text: string } | null = null;
/** open the picture's caption if needed, put the cursor at its end and add `text` there */
function typeIntoCaption(blk: HTMLElement, text: string) {
  const write = (s: string) => {
    const input = blk.querySelector<HTMLInputElement>('input.caption-input');
    if (!input || input.classList.contains('hidden')) return false;
    input.focus();
    const end = input.value.length;
    input.setRangeText(s, end, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  if (captionQueue && captionQueue.blk === blk) { captionQueue.text += text; return; }
  if (write(text)) return;
  captionQueue = { blk, text };
  blk.querySelector('.operation-item')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  // the caption is drawn before the next frame; writing then keeps the first keys ahead of the ones after
  requestAnimationFrame(() => {
    const q = captionQueue;
    captionQueue = null;
    if (q) write(q.text);
  });
}
function deleteImageBlock(t: Tab, blk: HTMLElement) {
  const info = imageInfo(t, blk);
  if (!info) return;
  const v = getView(t.crepe);
  const n = v.state.doc.nodeAt(info.pos);
  if (n) v.dispatch(v.state.tr.delete(info.pos, info.pos + n.nodeSize));
  v.focus();
}
/** right-click on an image; false when the normal text menu should open instead */
function openImageMenu(t, blk, x, y) {
  const info = imageInfo(t, blk);
  if (!info) return false;
  const on = settings.extImage !== false;
  const items = [];
  if (on) {
    if (info.anim) items.push({ icon: ICON.edit, label: tr('imgedit.title'), tag: info.ext === 'svg' ? 'SVG' : tr('image.animatedGif'), disabled: true });
    else if (info.kind === 'web') items.push({ icon: ICON.download, label: tr('image.downloadAndEdit'), tag: tr('image.webImage'), run: () => editImage(t, blk) });
    else items.push({ icon: ICON.edit, label: tr('imgedit.title'), disabled: !canEditImage(info), run: () => editImage(t, blk) });
  }
  items.push(
    { icon: ICON.copy, label: tr('image.copy'), run: () => copyImage(blk) },
    { icon: ICON.folder, label: tr('file.showInFolder'), disabled: info.kind !== 'file', run: async () => { if (!(await api.reveal(info.abs))) toast(tr('image.fileMissing'), 5000, null, 'warn'); } },
    'sep',
    { icon: ICON.trash, label: tr('image.delete'), danger: true, run: () => {
      if (t.locked) { showLockedToast(); return; }
      deleteImageBlock(t, blk);
    } },
  );
  showMenu(items, x, y);
  return true;
}
async function copyImage(blk) {
  try {
    const img = blk.querySelector('img');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((r) => c.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast(tr('toast.imageCopied'), 'ok');
  } catch { toast(tr('toast.imageCopyFailed'), 'err'); }
}
const IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' };
async function editImage(t, blk) {
  if (settings.extImage === false) return;
  if (t.locked) { showLockedToast(); return; }
  const info = imageInfo(t, blk);
  if (!canEditImage(info)) return;
  let bytes, ext = info.ext;
  try {
    if (info.kind === 'file') bytes = await api.readImage(info.abs);
    else if (info.kind === 'data') bytes = new Uint8Array(await (await fetch(info.src)).arrayBuffer());
    else {
      const r = await api.fetchImage(info.src);
      bytes = r.bytes;
      const m = (r.type.match(/image\/(png|jpe?g|webp|bmp|avif)/) || [])[1];
      if (m) ext = m === 'jpeg' ? 'jpg' : m;
    }
  } catch { toast(info.kind === 'web' ? tr('toast.imageDownloadFailed') : tr('toast.imageReadFailed'), 'err'); return; }
  if (info.kind === 'data') ext = ((info.src.match(/^data:image\/([a-z]+)/i) || [])[1] || 'png').replace('jpeg', 'jpg');
  if (!IMG_MIME[ext]) ext = 'png';
  const url = URL.createObjectURL(new Blob([bytes], { type: IMG_MIME[ext] }));
  let res;
  try {
    const { openImageEditor } = await loadImgEditor();
    res = await openImageEditor({
      src: url, ext, fonts: FONTS.filter((f) => f.id), emoji: emojiTools(),
      note: info.kind === 'file' ? tr('image.editNoteBeside') : tr('image.editNoteAssets'),
      colors: { get: () => settings.imgColors || [], set: (list) => updateSettings({ imgColors: list }) },
    });
  } catch { toast(tr('toast.imageEditorFailed'), 'err'); return; } finally { URL.revokeObjectURL(url); }
  if (!res) { getView(t.crepe).focus(); return; }
  let newSrc;
  try {
    if (info.kind === 'file') {
      const r = await api.saveEditedImage(info.abs, res.ext, res.bytes);
      newSrc = info.src.replace(/[^/\\]*$/, r.name.replace(/ /g, '%20'));
    } else {
      const base = (info.kind === 'web' ? basename(info.src.split(/[?#]/)[0]).replace(/\.[^.]+$/, '') : '') || 'image';
      const r = await api.saveImage(t.path, `${base}-edited.${res.ext}`, res.bytes);
      newSrc = r.relative || toFileURL(r.absolute);
    }
  } catch { toast(tr('toast.imageSaveFailed'), 'err'); return; }
  const setSrc = (from, to) => {
    const v = getView(t.crepe);
    let at = null;
    v.state.doc.descendants((n, p) => { if (at == null && /image/.test(n.type.name) && n.attrs.src === from) { at = p; return false; } });
    if (at == null) return false;
    const n = v.state.doc.nodeAt(at);
    v.dispatch(v.state.tr.setNodeMarkup(at, undefined, { ...n.attrs, src: to }));
    return true;
  };
  setSrc(info.src, newSrc);
  getView(t.crepe).focus();
  toast(info.kind === 'file' ? tr('toast.imageSavedOriginalKept') : tr('toast.imageSavedBesideDoc'), 6000,
    { label: tr('common.restore'), run: () => setSrc(newSrc, info.src) }, 'ok');
}

// ---------- copy the whole document ----------
let copyDoneTimer: number;
async function copyWholeDoc() {
  const t = active();
  if (!t) return;
  const md = plainForClipboard(t.mode === 'source' && t.cm ? t.cm.state.doc.toString() : t.md);
  if (!md.trim()) { toast(tr('toast.docEmpty')); return; }
  try {
    const html = t.mode === 'source' ? null : htmlForClipboard(getEditorHTML(t.crepe));
    if (html && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([md], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    } else await navigator.clipboard.writeText(md);
  } catch {
    try { await navigator.clipboard.writeText(md); } catch { toast(tr('translate.copyFailed'), 'err'); return; }
  }
  const b = $('#btn-copyall');
  clearTimeout(copyDoneTimer);
  b.classList.add('done'); b.innerHTML = ICON.check; b.title = tr('common.copied');
  copyDoneTimer = setTimeout(() => { b.classList.remove('done'); b.innerHTML = ICON.copy; b.title = tr('toolbar.copyAll'); }, 2000);
  toast(tr('toast.wholeDocCopied'), 'ok');
}

// ---------- moving tabs between windows ----------
let winRole = 'main';
function tabPayload(t) {
  const content = textOf(t);
  const g = t.groupId ? groups.get(t.groupId) : null;
  return { path: t.path, content, dirty: t.dirty, mode: t.mode, locked: !!t.locked, group: g ? { name: g.name, color: g.color } : null, title: t.title || null, align: t.align || null, telegramId: t.telegramId, fromTelegram: !!t.fromTelegram, lightImages: !!t.lightImages, syncOnSave: t.syncOnSave, own: t.path ? null : t.draftId };
}
async function detachTabs(list, alwaysOnTop, at?) {
  if (!list.length) return;
  const ok = await api.detach(list.map(tabPayload), { alwaysOnTop, ...(at || {}) });
  if (!ok) return;
  for (const t of list) await closeTab(t, { moved: true });
  if (winRole !== 'main' && tabs.length === 1 && !tabs[0].path && !tabs[0].md.trim()) api.closeNow();
}
/** this whole window was dropped onto another window's tab bar: hand every tab over and close */
async function mergeInto(m) {
  const list = [...tabs];
  const ok = await api.sendTo(m.target, list.map(tabPayload), m.at);
  if (!ok) { toast(tr('toast.targetWinNotFound')); return; }
  for (const t of list) if (t.path) { dropDraft(t); api.unwatch(t.path); } else clearTimeout(t.draftTimer);
  tabs.length = 0;
  await api.closeNow();
}
async function sendTabsToMain(list) {
  const ok = await api.toMain(list.map(tabPayload));
  if (!ok) { toast(tr('toast.mainWinNotFound')); return; }
  for (const t of list) await closeTab(t, { moved: true });
  if (!tabs.length || (tabs.length === 1 && !tabs[0].path && !tabs[0].md.trim())) api.closeNow();
}
/** tabs handed over by another window; `at` (window coordinates) is where they were dropped on the tab bar */
async function receiveTabs(payloads, at?) {
  const gmap = new Map();
  let slot = at ? dropSlot(at.x, at.y).index : null;
  clearDropMarks();
  document.body.classList.remove('tab-drop');
  for (const p of payloads || []) {
    let t;
    if (p.path) t = await openPath(p.path);
    if (t && p.draft && t.dirty && p.content !== t.md) t = null; // this window has its own changes to the same file
    if (t) {
      if (p.dirty && p.content !== t.md) setContent(t, p.content);
      if (p.draft && t.dirty) t.draftId = p.draft;
    } else {
      t = await newTab({ content: p.content, title: p.title || (p.path ? nameOnly(p.path) : null), align: p.align, draftId: p.draft ?? p.own });
      if (p.syncOnSave != null) t.syncOnSave = p.syncOnSave;
      if (p.telegramId) linkToTelegram(t, p.telegramId, p.fromTelegram, p.lightImages);
      if (!p.telegramId || p.dirty) t.baseline = '';
      t.dirty = t.md !== t.baseline;
      contentChanged(t, t.md);
      saveTabMeta(t);
      void loadMarks(t);
    }
    if (!t) continue;
    if (p.align && t.align !== p.align) { t.align = p.align; applyTabDir(t); }
    if (slot != null) {
      const i = tabs.indexOf(t);
      tabs.splice(i, 1);
      if (i < slot) slot--;
      tabs.splice(Math.min(slot, tabs.length), 0, t);
      slot++;
    }
    if (p.mode === 'source') setMode(t, 'source');
    if (p.locked) setLocked(t, true, true);
    if (p.group) {
      const key = p.group.name + '|' + p.group.color;
      if (!gmap.has(key)) { const ex = [...groups.values()].find((x) => x.name === p.group.name && x.color === p.group.color); if (ex) { gmap.set(key, ex.id); } }
      if (!gmap.has(key)) { const g = { id: newGroupId(gmap.size), name: p.group.name, color: p.group.color, collapsed: false }; groups.set(g.id, g); gmap.set(key, g.id); }
      t.groupId = gmap.get(key);
    }
  }
  renderTabs();
  const left = (payloads || []).filter((p) => p.draft).length;
  if (left) { saveSession(); toast(tr('toast.unsavedMoved', { n: fa(left) }), 5000, null, 'info'); }
}
// ---------- always on top ----------
const onTop = () => document.body.classList.contains('on-top');
function paintPin() {
  const b = $('#btn-pin');
  if (!b) return;
  const on = onTop();
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? tr('toolbar.unpin') : tr('toolbar.pin');
  b.setAttribute('aria-label', b.title);
}
async function setWindowOnTop(on) {
  const r = await api.setOnTop(on);
  document.body.classList.toggle('on-top', !!r);
  paintPin();
  return r;
}
/** a tab in a window that stays above the others: with one tab, this window itself; otherwise a small window of its own */
async function pinTab(t = active()) {
  if (!t) return;
  if (tabs.length > 1) await detachTabs([t], true);
  else if (await setWindowOnTop(true)) toast(tr('toast.alwaysOnTopOn'), 'ok');
}
/** undo «always on top»: the tabs go back to the main window; the main window itself just stops floating */
async function unpinWindow() {
  if (winRole !== 'main' && (await api.winInfo()).count > 1) { await sendTabsToMain([...tabs]); return; }
  await setWindowOnTop(false);
  toast(tr('toast.alwaysOnTopOff'));
}
function togglePin() { return onTop() ? unpinWindow() : pinTab(); }

// ======================================================================
// files
// ======================================================================
const LARGE_FILE_CHARS = 400000;
async function openPath(p, { activate = true, group = null, changes = true } = {}) {
  const existing = tabs.find((t) => samePath(t.path, p));
  if (existing) { if (activate) activateTab(existing.id); return existing; }
  let file;
  try { file = await api.readFile(p); } catch (e) { toast(tr('toast.openFileFailed', { name: basename(p) })); return null; }
  // building the editor for a very large file keeps the window busy for a few seconds:
  // say so first, and let the notice paint before the work starts
  let loading = null;
  if (file.content.length > LARGE_FILE_CHARS) {
    loading = toast(tr('toast.openingLargeFile', { name: basename(p) }), 120000, null, 'info');
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  }
  // reuse a blank untitled tab instead of piling up tabs
  const cur = active();
  const reuse = cur && !cur.path && !cur.dirty && !cur.md.trim() ? cur : null;
  let t;
  try {
    t = await newTab({ path: p, content: file.content, mtime: file.mtime, activate, group, index: reuse ? tabs.indexOf(reuse) + 1 : undefined });
  } finally {
    if (loading) loading.remove();
  }
  t.diskContent = file.content;
  restorePos(t);
  if (settings.locked.includes(posKey(p))) setLocked(t, true, true);
  if (reuse) await closeTab(reuse);
  api.historyAdd(p, t.md, 'open').catch(() => {});
  if (telegramConnected()) api.tgOpened(p).catch(() => {});
  addRecent(p);
  if (changes) await bringChangesBack(t);
  return t;
}
async function openDialog() {
  const files = await api.openDialog();
  for (const f of files) await openPath(f);
}
function suggestedName(t) {
  if (t.path) return t.path;
  if (t.title) return t.title.replace(/[\\/:*?"<>|#]+/g, '').trim().slice(0, 60) + '.md';
  const first = (t.md.match(/^#{1,6}\s+(.+)$/m) || t.md.match(/^\s*(\S.{0,60})/m) || [])[1] || tr('doc.untitled');
  return first.replace(/[\\/:*?"<>|#]+/g, '').trim().slice(0, 60) + '.md';
}
/** the name the document has, or would have, as a file */
const fileNameOf = (t: Tab): string => (!t.path && t.title ? `${cleanName(t.title)}.md` : basename(suggestedName(t)));
export const DEFAULT_NAME_PRESETS = ['note', 'prompt', 'report', 'meeting', 'idea'];
const SAVE_FORMATS = [
  { ext: 'md', label: 'Markdown', sub: '.md', tag: 'MD', color: '#0066DD' },
  { ext: 'txt', get label() { return tr('save.format.txt'); }, sub: '.txt', tag: 'TXT', color: '#6E6E78' },
  { ext: 'html', get label() { return tr('save.format.html'); }, sub: '.html', tag: 'HTML', color: '#D9730D' },
  { ext: 'pdf', label: 'PDF', sub: '.pdf', tag: 'PDF', color: '#D93A3A' },
  // only offered when the document has pictures on this computer: the document and its pictures, to send
  { ext: 'zip', get label() { return tr('save.format.zip'); }, sub: '.zip', tag: 'ZIP', color: '#7A4DD8', needsImages: true },
];
/** pictures of the document that live on this computer: { raw (as written in the text), abs (its file, or null) } */
function docImages(t, md = t.md) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    if (!raw || seen.has(raw)) return;
    seen.add(raw);
    const src = raw.replace(/^<|>$/g, '');
    if (/^(https?:|data:|blob:|mailto:)/i.test(src)) return;
    let abs = null;
    try {
      if (/^file:/i.test(src)) abs = decodeURI(src.replace(/^file:\/*/i, '')).replace(/^([a-zA-Z]:)/, '$1');
      else if (/^[a-zA-Z]:[\\/]/.test(src) || src.startsWith('/')) abs = decodeURI(src);
      else if (t.path) abs = dirname(t.path) + '/' + decodeURI(src);
    } catch { abs = null; }
    if (abs && !/^[a-zA-Z]:/.test(abs) && !abs.startsWith('/')) abs = '/' + abs;
    out.push({ raw, abs });
  };
  for (const m of md.matchAll(/!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g)) add(m[1]);
  for (const m of md.matchAll(/<img\b[^>]*?\bsrc=["']([^"']+)["']/gi)) add(m[1]);
  return out;
}
/** the document with its pictures copied into images/ and the text pointing there; withPdf adds a PDF copy */
async function makeZip(t, zipPath, withPdf, look: ExportLook) {
  const name = basename(zipPath).replace(/\.zip$/i, '');
  let md = t.mode === 'source' && t.cm ? t.cm.state.doc.toString() : t.md;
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
      await exportDocument({ kind: 'pdf', layout: look.layout, html: getEditorHTML(t.crepe), tables: tableSizings(t.wys), imageWidths: shownImageWidths(t.wys), title: name, baseDir: tabDir(t), align: tabAlign(t), docPath: t.path, directPath: tmp, theme: look.theme, imgFrame: settings.imgFrame !== false });
      entries.push({ name: name + '.pdf', path: tmp, remove: true });
    } catch { /* the zip still goes out without the PDF */ }
  }
  const r = await api.makeZip(zipPath, entries);
  if (!r || !r.ok) throw new Error((r && r.error) || 'zip');
  return zipPath;
}
/** export colours for HTML / PDF: white sheet (default), the app's current theme, or Fedo's dark */
const exportTheme = () => EXPORT_THEMES.find((x) => x === settings.exportTheme) ?? 'light';
const exportLook = (): ExportLook => ({ layout: EXPORT_LAYOUTS.find((x) => x === settings.pdfLayout) ?? 'continuous', theme: exportTheme() });
function exportThemeSeg(state, onPick?) {
  const seg = el('div', { class: 'sg sv-theme' });
  const sw = { light: '#ffffff', fedo: 'var(--bg)', dark: '#1e1f22' };
  for (const v of EXPORT_THEMES) {
    seg.append(el('button', { type: 'button', 'data-v': v, title: tr('export.theme.' + v + 'Tip'), onclick: () => { state.v = v; paint(); onPick && onPick(v); } },
      el('span', { class: 'sv-sw', style: `background:${sw[v]}`, 'aria-hidden': 'true' }), tr('export.theme.' + v)));
  }
  const paint = () => seg.querySelectorAll('button').forEach((b) => { const on = b.dataset.v === state.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  paint();
  return seg;
}
/** a small white file sheet outlined in the format's colour, with the format written on it */
const fileGlyph = (f) => el('span', { class: 'fg', 'aria-hidden': 'true' },
  el('span', { html: `<svg class="ft" viewBox="0 0 30 36"><path d="M4 1.5h14.5l9 9V31a3.5 3.5 0 0 1-3.5 3.5H4A3.5 3.5 0 0 1 .5 31V5A3.5 3.5 0 0 1 4 1.5z" fill="#fff" stroke="${f.color}" stroke-width="1.3"/><path d="M18.5 1.5V7a3.5 3.5 0 0 0 3.5 3.5h5.5" fill="none" stroke="${f.color}" stroke-width="1.3"/></svg>` }),
  el('span', { class: 'tag', style: `color:${f.color}` }, f.tag));
/** Date + time with Latin digits (Jalali in Persian UI, Gregorian in English UI), safe for file names */
function timeStamp(d = new Date()) {
  const cal = getLang() === 'en' ? 'en-US-u-ca-gregory-nu-latn' : 'en-US-u-ca-persian-nu-latn';
  const parts = Object.fromEntries(new Intl.DateTimeFormat(cal, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  const pad = (n) => String(n).padStart(2, '0');
  return `${parts.year}-${parts.month}-${parts.day}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
}
const STAMP_RE = /[ _-]?\d{4}-\d{2}-\d{2}_\d{2}-\d{2}$/;
const cleanName = (n) => n.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
let appInfo = null;

async function editNamePresets() {
  const ta = el('textarea', { class: 'np-edit', dir: 'auto', rows: 7, spellcheck: 'false' });
  ta.value = (settings.namePresets || DEFAULT_NAME_PRESETS).join('\n');
  const ok = await modal({ title: tr('save.presetsTitle'), text: tr('save.presetsText'), body: ta,
    buttons: [{ label: tr('common.resetDefault'), value: 'reset' }, { label: tr('common.cancel'), value: null }, { label: tr('common.save'), value: 'ok', primary: true }] });
  if (ok === 'reset') updateSettings({ namePresets: [...DEFAULT_NAME_PRESETS] });
  else if (ok === 'ok') updateSettings({ namePresets: ta.value.split('\n').map(cleanName).filter(Boolean).slice(0, 30) });
}

const SAVE_KINDS = new Set(['md', 'txt']);
/** the format the document itself is kept in */
const documentFormat = (t: Tab): string => (/\.txt$/i.test(t.path ?? `.${settings.defaultExt}`) ? 'txt' : 'md');
/** where the save window starts from: the last choice for a new document, unless this one is in Telegram already or was kept out of it */
function startPlace(t: Tab, as: boolean): SavePlace {
  const last = settings.lastSavePlace ?? 'folder';
  if (tabSynced(t)) return last === 'telegram' && !as ? 'telegram' : 'both';
  return t.path || t.syncOnSave === false ? 'folder' : last;
}
/**
 * Fedo's own save window: name, ready-made names, time stamp, folder and one or more formats.
 * Resolves to { path, ext, folder, copies: [path], exports: [{ kind, path }], telegram } or null.
 * `path` is where the document itself now lives (Markdown or plain text); null when only exports were chosen.
 */
function saveModal(t: Tab, as: boolean, memory: SaveMemory | null) {
  return new Promise<SaveChoice | null>((resolve) => {
    if (!appInfo) appInfo = { documents: '' };
    let cur = t.path ? basename(t.path).replace(/\.[^.]+$/, '') : suggestedName(t).replace(/\.md$/, '');
    let stamp = STAMP_RE.test(cur);
    cur = cur.replace(STAMP_RE, '');
    const stampText = timeStamp();
    const imgs = docImages(t);
    const formats = SAVE_FORMATS.filter((f) => !f.needsImages || imgs.length);
    const picked = new Set(offeredFormats(memory, formats.map((f) => f.ext), documentFormat(t)));
    const look: ExportLook = memory ?? exportLook();

    const inp = el('input', { type: 'text', class: 'sv-name', dir: 'auto', lang: 'en', spellcheck: 'false', 'aria-label': tr('save.fileName'), id: 'sv-name' });
    inp.value = cur === tr('doc.untitled') ? '' : cur;
    inp.placeholder = tr('save.fileNamePlaceholder');
    const tail = el('span', { class: 'sv-tail', dir: 'ltr' });
    const nameBox = el('label', { class: 'sv-field', for: 'sv-name' }, inp, tail);
    // a file with the chosen name already in the folder: said here while typing, not only after «ذخیره» (the confirm stays)
    const existsWarn = el('div', { class: 'sv-warn sv-exists', role: 'status', hidden: true });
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
    const addPresetName = (n) => {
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
      const list = settings.namePresets || DEFAULT_NAME_PRESETS;
      const btns = list.map((n) => el('button', { class: 'sv-chip', dir: bidi(n), onmousedown: (e) => e.preventDefault(), onclick: () => { addPresetName(n); inp.focus(); paint(); } }, markedName(n)));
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
      folder: t.path ? dirname(t.path) : formerFolder(t) || settings.lastSaveDir || appInfo.documents || '',
      desktop: appInfo.desktop, documents: appInfo.documents,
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
    const fmtTag = (ext) => { const f = SAVE_FORMATS.find((x) => x.ext === ext); return el('span', { class: 'sv-ftag', dir: 'ltr', style: `--c:${f.color}` }, f.tag); };
    const optRow = (title, tags, note, control) => el('div', { class: 'sv-orw' },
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
    const zipWarn = el('div', { class: 'sv-warn', role: 'status', hidden: true });
    const zipBox = el('div', { class: 'sv-zip', hidden: true },
      el('div', { class: 'sv-zip-h' }, tr('save.zip.inside')),
      el('div', { class: 'sv-zip-f' }, el('span', { class: 'ic', html: ICON.page }), zipMd),
      el('div', { class: 'sv-zip-f' }, el('span', { class: 'ic', html: ICON.folder }), el('span', { dir: 'ltr' }, 'images/\u200E'), zipImgs),
      el('label', { class: 'sv-zip-pdf', onclick: (e) => { if (!zipCk.contains(e.target)) zipCk.click(); } }, zipCk, el('span', {}, tr('save.zip.pdf'), el('span', { class: 'mut' }, ' · ' + tr('save.zip.pdfHint')))),
      zipWarn);
    if (imgs.length) {
      Promise.all(imgs.map(async (im) => ({ ...im, st: im.abs ? await api.stat(im.abs).catch(() => ({ exists: false })) : { exists: false } }))).then((list) => {
        const found = new Map();
        for (const x of list) if (x.st.exists) found.set(x.abs.toLowerCase(), x.st.size || 0);
        const size = [...found.values()].reduce((a, b) => a + b, 0);
        zipImgs.textContent = tr('save.zip.images', { n: fa(found.size), size: size < 1048576 ? tr('save.zip.kb', { n: fa(Math.max(1, Math.round(size / 1024))) }) : tr('save.zip.mb', { n: mb(size) }) });
        const missing = list.filter((x) => !x.st.exists).map((x) => basename(decodeURI(x.raw.replace(/^<|>$/g, ''))));
        zipWarn.hidden = !missing.length;
        zipWarn.replaceChildren(el('span', { class: 'ic', html: ICON.warn }), el('span', {}, tr('save.zip.missing', { n: fa(missing.length), names: missing.slice(0, 3).join(tr('common.listSep')) })));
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
        existsWarn.replaceChildren(el('span', { class: 'ic', html: ICON.warn }),
          el('span', {}, taken.length === 1 ? tr('save.existsInline', { name: taken[0] }) : tr('save.existsInlineMany', { n: fa(taken.length) })));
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
    const done = (v) => { ov.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const submit = () => {
      const name = fullName();
      const folder = places.folder();
      const telegram = telegramConnected() ? places.toTelegram() : undefined;
      if (!name) return;
      if (!places.toFolder()) { done({ path: null, name, telegram, copies: [], exports: [] }); return; }
      if (!folder) return;
      const sep = folder.includes('\\') ? '\\' : '/';
      const at = (x) => folder.replace(/[\\/]+$/, '') + sep + name + '.' + x;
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
    const onKey = (e) => {
      if (ov.style.visibility === 'hidden') return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      if (e.key === 'Enter' && document.activeElement === inp) { e.preventDefault(); e.stopPropagation(); submit(); }
    };
    const fmtHint = el('span', { class: 'sv-hint' });
    const lbl = (text, extra?) => el('div', { class: 'sv-label' }, el('span', {}, text), extra || null);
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
/**
 * The name input is only as wide as its text, inside a wider box that looks like the field. A press on the
 * empty part of the box started a selection of the page instead: the input lost focus, the label got
 * selected and typing did nothing. A press anywhere in the box now works on the input itself, and a drag
 * from there selects its text (#37).
 */
function fieldDragSelect(box, inp) {
  const ctx = document.createElement('canvas').getContext('2d');
  const offsetAt = (x) => {
    const r = inp.getBoundingClientRect();
    const v = inp.value;
    if (x <= r.left) return 0;
    if (x >= r.right) return v.length;
    const cs = getComputedStyle(inp);
    ctx.font = cs.font;
    const pad = parseFloat(cs.paddingLeft) || 0;
    const target = x - r.left - pad + inp.scrollLeft;
    let best = 0;
    for (let i = 1; i <= v.length; i++) {
      if (Math.abs(ctx.measureText(v.slice(0, i)).width - target) < Math.abs(ctx.measureText(v.slice(0, best)).width - target)) best = i;
    }
    return best;
  };
  box.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target === inp || e.target.closest('button')) return;
    e.preventDefault();
    inp.focus();
    const anchor = offsetAt(e.clientX);
    if (e.shiftKey) { const a = inp.selectionDirection === 'backward' ? inp.selectionEnd : inp.selectionStart; inp.setSelectionRange(Math.min(a, anchor), Math.max(a, anchor)); }
    else inp.setSelectionRange(anchor, anchor);
    const move = (ev) => {
      const f = offsetAt(ev.clientX);
      inp.setSelectionRange(Math.min(anchor, f), Math.max(anchor, f), f < anchor ? 'backward' : 'forward');
    };
    const up = () => { window.removeEventListener('mousemove', move, true); window.removeEventListener('mouseup', up, true); inp.focus(); };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', up, true);
  });
}
async function askSavePath(t: Tab, as: boolean): Promise<SaveChoice | null> {
  let memory = t.path ? withDocument(readSaveMemory(settings.saveMemory[posKey(t.path)]), documentFormat(t)) : null;
  for (;;) {
    const r = await saveModal(t, as, memory);
    if (!r) return null;
    memory = r.memory ?? memory;
    if (r.connect) { openTelegramSettings(); return null; }
    if (r.native) { const p = await api.saveDialog(suggestedName(t)); return p ? { path: p, ext: /\.txt$/i.test(p) ? 'txt' : 'md', copies: [], exports: [] } : null; }
    const all = [r.path, ...r.copies, ...r.exports.map((x) => x.path)].filter(Boolean);
    const taken = [];
    for (const p of all) {
      if (samePath(p, t.path)) continue;
      const ex = await api.stat(p).catch(() => ({ exists: false }));
      if (ex.exists) taken.push(basename(p));
    }
    if (taken.length) {
      const ok = await modal({
        title: taken.length === 1 ? tr('save.existsOne', { name: taken[0] }) : tr('save.existsMany', { n: fa(taken.length) }),
        text: (taken.length > 1 ? taken.map((x) => tr('common.quote', { text: x })).join(tr('common.listSep')) + '. ' : '') + tr('save.overwriteText'),
        buttons: [{ label: tr('save.chooseOtherName'), value: false }, { label: tr('save.overwrite'), value: true, danger: true }] });
      if (!ok) continue;
    }
    const file = r.path ?? t.path;
    if (file && r.memory) settings.saveMemory = withNewest(settings.saveMemory, posKey(file), r.memory, FILE_MEMORY_MAX);
    const lastSavePlace: SavePlace = !r.folder ? 'telegram' : r.telegram ? 'both' : 'folder';
    updateSettings({ ...(r.folder ? { lastSaveDir: r.folder } : null), ...(r.telegram !== undefined && !t.path ? { lastSavePlace } : null) });
    return r;
  }
}
/** build HTML / PDF files; one toast at the end */
async function exportTo(t, list, look: ExportLook) {
  if (!list.length) return [];
  if (t.mode === 'source') setMode(t, 'wysiwyg');
  const made = [];
  for (const { kind, path: p, pdf } of list) {
    try {
      if (kind === 'zip') { made.push(await makeZip(t, p, pdf, look)); continue; }
      const out = await exportDocument({ kind, layout: look.layout, html: getEditorHTML(t.crepe), tables: tableSizings(t.wys), imageWidths: shownImageWidths(t.wys), title: basename(p).replace(/\.[^.]+$/, ''), baseDir: tabDir(t), align: tabAlign(t), docPath: p, directPath: p, theme: look.theme, imgFrame: settings.imgFrame !== false });
      if (out) made.push(out);
    } catch (e) { toast(tr('toast.exportKindFailed', { kind: kind.toUpperCase(), err: e.message || e }), 6000, null, 'err'); }
  }
  return made;
}
/** the save card's buttons for one file on disk */
const fileActions = (p, { open = false } = {}) => [
  open ? { icon: ICON.file, label: tr('common.open'), run: () => api.openExternal(p) } : null,
  { icon: ICON.folder, label: tr('file.showInFolder'), primary: !open, run: () => api.reveal(p) },
  { icon: ICON.copy, label: tr('file.copyFile'), done: tr('common.copied'), run: async () => { const ok = await api.copyFile(p); if (!ok) toast(tr('toast.copyFileFailed'), 'err'); return ok; } },
].filter(Boolean);
const fmtOf = (p) => (p.match(/\.([^.\\/]+)$/) || ['', ''])[1].toUpperCase();
const andList = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(tr('common.listSep')) + tr('common.listAnd') + xs[xs.length - 1]);
/** a document saved through the save window (first save, save as), with any extra formats made alongside */
function announceSave(docPath, others = [], failed = 0, toTelegram = false) {
  const parts = [];
  if (others.length) parts.push(tr('save.alongWith', { list: andList([...new Set(others.map(fmtOf))]) }));
  if (failed) parts.push(tr('save.failedCount', { n: fa(failed) }));
  saveToast({
    title: tr('toast.saved'),
    name: basename(docPath),
    folder: dirname(docPath),
    extra: parts.join(tr('common.semiSep')) || null,
    note: toTelegram ? { icon: SEND_ICON, text: tr('telegram.saveCard') } : null,
    actions: fileActions(docPath),
  });
}
/** exports made without saving the document itself */
function announceFiles(files) {
  if (!files.length) return;
  const last = files[files.length - 1];
  const one = files.length === 1;
  saveToast({
    title: one ? tr('save.exportedOne') : tr('save.exportedMany', { n: fa(files.length) }),
    name: one ? basename(last) : andList(files.map(basename)),
    folder: dirname(last),
    actions: one ? fileActions(last, { open: true }) : fileActions(last).slice(0, 1),
  });
}

async function save(t = active(), as = false, silent = false) {
  if (!t) return false;
  let p = t.path;
  let extras: SaveChoice | null = null;
  if (!p && !as && livesInTelegram(t)) return saveToTelegram(t, silent ? 'automatically' : 'quietly');
  if (!p || as) {
    catchUp(t); // the window suggests a name from the text
    const r = await askSavePath(t, as);
    if (!r) return false;
    if (!r.path) {
      if (r.telegram && !t.path) t.title = r.name;
      const kept = !!r.telegram && !t.path && await saveToTelegram(t, 'first');
      announceFiles(await exportTo(t, r.exports, r.memory ?? exportLook()));
      return kept;
    }
    p = r.path;
    extras = r;
  }
  const oldPath = t.path;
  const oldKey = docKey(t);
  catchUp(t);
  const written = textOf(t);
  // opened from Telegram: its pictures get a place beside the file first
  const content = !oldPath && t.fromTelegram && t.telegramId ? await api.tgSettle(t.telegramId, p, written).catch(() => written) : written;
  try {
    const r = await api.writeFile(p, content);
    t.mtime = r.mtime;
  } catch (e) {
    toast(tr('toast.saveFailed', { err: e.message || e }), 5000, null, 'err');
    return false;
  }
  if (oldPath && !samePath(dirname(oldPath), dirname(p))) await carryImages(oldPath, p, content);
  if (oldPath && !samePath(oldPath, p)) { await api.historyMove(oldPath, p); api.aiMarksMove(oldPath, p, true).catch(() => {}); api.unwatch(oldPath); }
  if (!oldPath) { await api.historyMove(oldKey, p).catch(() => {}); api.aiMarksSave(oldKey, []).catch(() => {}); }
  if (!samePath(oldPath, p)) api.watch(p);
  t.path = p;
  t.md = content;
  t.baseline = content;
  t.diskContent = content;
  t.dirty = false;
  dropDraft(t);
  t.pane.querySelector(':scope > .doc-note')?.remove();
  if (content !== written) setContent(t, content, { asSaved: true });
  await reportSaved(t, oldPath, extras?.telegram).catch(() => {}); // the document is safe on disk whatever happens here
  t.aiNames = null;
  if (!oldPath && markCount(t)) persistMarks(t);
  await api.historyAdd(p, content, 'save');
  t.lastSnap = content;
  t.lastSnapTime = Date.now();
  addRecent(p);
  renderTabs();
  updateTitle();
  updateStatus(silent ? tr('settings.files.autosave') : tr('toast.saved'));
  if (t.id === activeId && historyPanel.visible()) historyPanel.refresh();
  saveSession();
  if (extras) {
    const files = [];
    for (const c of extras.copies || []) { try { await api.writeFile(c, content); files.push(c); } catch (e) { toast(tr('toast.createFileFailed', { name: basename(c) }), 5000, null, 'err'); } }
    files.push(...await exportTo(t, extras.exports || [], extras.memory ?? exportLook()));
    announceSave(p, files, (extras.copies || []).length + (extras.exports || []).length - files.length, telegramConnected() && tabSynced(t));
  }
  return true;
}
/**
 * Saves a document that has no file: Fedo keeps a copy of its own and Telegram gets it.
 * @param how the first time says so in a toast; after that the status bar is enough, as for files
 */
function saveToTelegram(t: Tab, how: 'first' | 'quietly' | 'automatically'): Promise<boolean> {
  const run = keepAndSend(t, how);
  t.keeping = run.then(() => {}, () => {});
  return run;
}
async function keepAndSend(t: Tab, how: 'first' | 'quietly' | 'automatically'): Promise<boolean> {
  catchUp(t);
  const content = textOf(t);
  const oldKey = docKey(t);
  if (!content.trim()) { toast(tr('telegram.toast.whenWritten'), 4000, null, 'info'); return false; }
  try {
    await keepInTelegram(t, fileNameOf(t), content, how === 'automatically');
  } catch (e) {
    toast(tr('toast.saveFailed', { err: e.message || e }), 5000, null, 'err');
    return false;
  }
  t.baseline = content;
  t.dirty = textOf(t) !== content;
  t.pane.querySelector(':scope > .doc-note')?.remove();
  const key = docKey(t);
  if (key !== oldKey) { await api.historyMove(oldKey, key).catch(() => {}); api.aiMarksSave(oldKey, []).catch(() => {}); persistMarks(t); }
  await api.historyAdd(key, content, 'save').catch(() => {});
  t.lastSnap = content;
  t.lastSnapTime = Date.now();
  await writeDraft(t);
  saveTabMeta(t);
  renderTabs();
  updateTitle();
  saveSessionSoon();
  if (how === 'automatically') updateStatus(tr('settings.files.autosave')); else void announceTelegram(t, how === 'first');
  return true;
}
async function announceTelegram(t: Tab, first: boolean) {
  const mark = await whenSettled(t);
  if (mark === 'sent') {
    if (first) toast(tr('telegram.toast.saved'), 6000, { label: tr('telegram.toast.openChat'), run: () => { void api.tgOpenBot(); } }, 'ok');
    else if (t.id === activeId) updateStatus(tr('telegram.status.updated'));
  } else if (mark === 'waiting') toast(tr('telegram.toast.later'), 5000, null, 'info');
  else if (mark === 'failed' && !telegramState().halted) toast(tr('telegram.toast.notSent'), 8000, { label: tr('common.retry'), run: () => { void save(t); } }, 'err');
}
/** «save as» into another folder: copy the pictures the text points at with relative paths (assets/…) next to the new file (#39) */
async function carryImages(oldPath, newPath, md) {
  const rels = [];
  for (const m of md.matchAll(/!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\s*\)|<img\b[^>]*?\bsrc=["']([^"']+)["']/gi)) {
    let src = (m[1] || m[2] || '').replace(/^<|>$/g, '');
    if (!src || /^([a-z][a-z0-9+.-]*:|\/|\\)/i.test(src)) continue; // web, data:, file:, C:\…, /abs
    src = src.split(/[?#]/)[0];
    try { src = decodeURI(src); } catch { /* keep as written */ }
    if (!rels.includes(src)) rels.push(src);
  }
  if (!rels.length) return;
  const r = await api.copyRelative(dirname(oldPath), dirname(newPath), rels).catch(() => null);
  if (r && r.missing && r.missing.length) toast(tr('save.imagesNotCarried', { n: fa(r.missing.length) }), 6000, null, 'warn');
}
async function saveAll() {
  for (const t of tabs.filter((x) => x.dirty)) if (!(await save(t))) return false;
  return true;
}

function setContent(t, md, { asSaved = false } = {}) {
  if (t.mode === 'source' && t.cm) {
    t.cm.dispatch({ changes: { from: 0, to: t.cm.state.doc.length, insert: md } });
  } else {
    setMarkdown(t.crepe, md);
    t.md = documentMarkdown(t.crepe);
  }
  if (asSaved) t.baseline = t.md;
  contentChanged(t, t.mode === 'source' ? md : t.md);
}

async function restoreVersion(text) {
  const t = active();
  await api.historyAdd(docKey(t), t.md, 'restore');
  setContent(t, text);
  t.lastSnap = t.md;
}

// external edits
async function onExternalChange(p) {
  for (const t of tabs.filter((x) => samePath(x.path, p))) {
    const st = await api.stat(p);
    if (!st.exists || st.mtime === t.mtime) continue;
    const { content, mtime } = await api.readFile(p);
    t.mtime = mtime;
    if (content === t.diskContent) continue;
    t.diskContent = content;
    if (!t.dirty) {
      if (t.md !== t.lastSnap) await api.historyAdd(p, t.md, 'auto');
      setContent(t, content, { asSaved: true });
      await api.historyAdd(p, t.md, 'external');
      t.lastSnap = t.md;
      toast(tr('toast.externalUpdated', { name: basename(p) }));
    } else await askMineOrDisk(t);
  }
}
/** the file changed outside Fedo while the document has unsaved changes: which of the two stays? */
async function askMineOrDisk(t: Tab) {
  const loadDisk = await modal({
    title: tr('dialog.external.title', { name: basename(t.path) }),
    text: tr('dialog.external.text'),
    buttons: [{ label: tr('dialog.external.keepMine'), value: false }, { label: tr('dialog.external.loadDisk'), value: true, primary: true }],
  });
  if (!loadDisk) return;
  await api.historyAdd(t.path, t.md, 'auto');
  setContent(t, t.diskContent, { asSaved: true });
}

function addRecent(p) {
  settings.recent = [{ path: p, time: Date.now() }, ...settings.recent.filter((x) => !samePath(x.path, p))].slice(0, RECENT_MAX);
  persistSettings();
  if (filesShown() && settings.sideView === 'recent') renderRecent();
}
/** the files opened lately and the documents closed before they were saved, the latest first */
async function recentRows(): Promise<RecentRow[]> {
  const shelved = await shelvedDocs();
  const files = settings.recent.map((r) => ({ ...r, left: shelved.find((x) => samePath(x.path, r.path)) }));
  const others = shelved.filter((x) => !files.some((r) => r.left === x)).map((left) => ({ path: left.path, time: left.closedAt, left }));
  return [...files, ...others].sort((a, b) => b.time - a.time);
}
/** where a document without a file is, in the lists */
const whereKept = (doc: Shelved): string => tr(telegramState().files.some((file) => file.id === doc.telegramId && file.sent) ? 'recent.inBoth' : 'recent.onlyInFedo');
const openRecent = (r: RecentRow) => (r.path ? openPath(r.path) : unshelve(r.left.id));
const isActivePath = (path: string): boolean => !!samePath(active()?.path, path);
function openShown(r: ShownRow): void {
  if (r.exists) void openRecent(r);
  // the changes of a file that is gone open as a document of their own
  else if (r.left) void unshelve(r.left.id);
  else toast(tr('toast.fileMovedOrDeleted'));
}
function setRecent(recent: { path: string; time: number }[]): void {
  settings.recent = recent;
  persistSettings();
  void renderRecent();
}
/** puts back what was taken off the list, next to what was opened since */
function restoreRecent(before: { path: string; time: number }[]): void {
  const added = settings.recent.filter((x) => !before.some((y) => samePath(x.path, y.path)));
  setRecent([...added, ...before].sort((a, b) => b.time - a.time).slice(0, RECENT_MAX));
}
function removeRecent(path: string): void {
  const before = settings.recent;
  setRecent(before.filter((x) => !samePath(x.path, path)));
  toast(tr('toast.recentRemoved', { name: basename(path) }), 6000, { label: tr('common.restore'), run: () => restoreRecent(before) }, 'info');
}
/** empties the list of files; unsaved documents are kept apart and stay */
async function clearRecent(): Promise<void> {
  const before = settings.recent;
  setRecent([]);
  const kept = (await shelvedDocs()).length > 0;
  toast(tr(kept ? 'toast.recentClearedKept' : 'toast.recentCleared'), 6000, { label: tr('common.restore'), run: () => restoreRecent(before) }, 'info');
}
function recentOptions(btn: HTMLElement): void {
  const r = btn.getBoundingClientRect();
  btn.classList.add('on');
  showMenu([
    { icon: ICON.search, label: tr('menu.file.quickOpen'), key: 'Ctrl+P', run: () => { void openQuickOpen(); } },
    'sep',
    { icon: ICON.trash, label: tr('settings.files.clearList'), disabled: !settings.recent.length, run: () => { void clearRecent(); } },
  ], langDir() === 'rtl' ? r.right : r.left, r.bottom + 4, () => btn.classList.remove('on'));
}
const recentActions: RecentActions = {
  open: openShown,
  remove: (r) => removeRecent(r.path),
  drop: (left) => { void dropShelved(left); },
  whereKept,
  menu: (r, e) => showMenu([
    { label: tr('common.open'), disabled: !r.exists && !r.left, run: () => openShown(r) },
    r.path ? { label: tr('file.showInFolder'), disabled: !r.exists, run: () => api.reveal(r.path) } : null,
    r.left ? { label: tr(r.path ? 'recent.dropChanges' : 'recent.dropDoc'), run: () => dropShelved(r.left) } : null,
    r.path ? { label: tr('sidebar.removeFromList'), run: () => removeRecent(r.path) } : null,
  ], e.clientX, e.clientY),
};
async function renderRecent() {
  if (settings.sideView !== 'recent' || !filesShown()) return;
  const rows = await Promise.all((await recentRows()).map(async (r) => ({ ...r, exists: !r.path || (await api.stat(r.path)).exists })));
  if (settings.sideView !== 'recent') return;
  drawRecent($('#side-body'), rows, recentActions);
  markRecentCurrent($('#side-body'), isActivePath);
}

// auto snapshots while writing
setInterval(() => {
  for (const t of tabs) {
    if (t.md === t.lastSnap || (!t.path && !t.md.trim())) continue;
    if (Date.now() - t.lastSnapTime < settings.snapshotMinutes * 60000) continue;
    api.historyAdd(docKey(t), t.md, 'auto').then(() => {
      t.lastSnap = t.md;
      t.lastSnapTime = Date.now();
      if (t.id === activeId && historyPanel.visible()) historyPanel.refresh();
    });
  }
}, 30000);

// ======================================================================
// source mode
// ======================================================================
function setMode(t, mode) {
  if (t.mode === mode) return;
  if (mode === 'source') {
    const md = t.md;
    if (!t.cm) t.cm = createSource(t.src, md, (text) => { if (t.mode === 'source') contentChanged(t, text); }, (sel) => { if (t.id === activeId) showSelectionCount(sel); });
    else t.cm.dispatch({ changes: { from: 0, to: t.cm.state.doc.length, insert: md } });
    syncLockView(t);
    applySpell(t);
    t.mode = 'source';
    t.pane.classList.add('source-mode');
  } else {
    const text = t.cm.state.doc.toString();
    t.mode = 'wysiwyg';
    t.pane.classList.remove('source-mode');
    if (text !== documentMarkdown(t.crepe)) {
      const wasBaseline = text === t.baseline;
      setMarkdown(t.crepe, text);
      t.md = documentMarkdown(t.crepe);
      if (wasBaseline) t.baseline = t.md;
      contentChanged(t, t.md);
    }
  }
  if (t.id === activeId) {
      renderTabs(); updateStatus(); renderOutline(); focusEditor(t);
    if (findOpen()) runFind();
  }
}
function toggleSource() {
  const t = active();
  if (t) setMode(t, t.mode === 'source' ? 'wysiwyg' : 'source');
}

// ======================================================================
// sidebar: files + outline
// ======================================================================
// In a small window the sidebar steps aside by itself; the main menu still opens it by hand.
let sidebarAutoHidden = false;
function toggleSidebar() {
  if (sidebarAutoHidden) { sidebarAutoHidden = false; applySidebar(); return; }
  if (document.body.classList.contains('compact') && settings.sidebar) { sidebarAutoHidden = true; applySidebar(); return; }
  updateSettings({ sidebar: !settings.sidebar });
}
const COMPACT_W = 980, NARROW_SIDEBAR_W = 900, VTABS_MIN_W = 760;
let wasNarrow: boolean;
function applyCompact() {
  const compact = innerWidth < COMPACT_W;
  document.body.classList.toggle('compact', compact);
  if (document.body.classList.contains('vertical-tabs') !== vertTabsOn()) applySidebar();
  const small = innerWidth < NARROW_SIDEBAR_W;
  if (small !== wasNarrow) {
    wasNarrow = small;
    sidebarAutoHidden = small;
    applySidebar();
  }
  checkNarrow();
}
// the block handle (⋮ +) hangs this far (px at 100% zoom) outside the page box, so the margin beside the page must hold it
const BLOCK_HANDLE_OVERHANG = 26;
const NARROW_EDITOR_W = 760;
/** true when the margin beside the page is too thin for the block handle */
function pageTooNarrow(editorWidth: number): boolean {
  if (editorWidth < NARROW_EDITOR_W) return true;
  const zoom = settings.zoom || 1;
  const page = Math.min(editorWidth, settings.pageWidth * zoom);
  return (editorWidth - page) / 2 < BLOCK_HANDLE_OVERHANG * zoom;
}
function checkNarrow() {
  const ed = $('#editors');
  if (!ed) return;
  const ed2 = $('#editors2');
  const w = document.body.classList.contains('split-on') && ed2 ? Math.min(ed.clientWidth, ed2.clientWidth) : ed.clientWidth;
  document.body.classList.toggle('narrow-page', pageTooNarrow(w));
}
window.addEventListener('resize', () => { applyCompact(); applySplit(); updateOutlineActive(false); });
keepScrollAnchors();
document.addEventListener('scroll', (e) => onOutlineScroll(e), true);
document.addEventListener('scrollend', (e) => onOutlineScrollEnd(e), true);
document.addEventListener('mousedown', (e) => {
  const sb = $('#statusbar');
  if (sb && sb.classList.contains('open') && !closestFrom(e.target, '#st-extra, #st-more, .menu, .popover, .size-panel, .zoom-panel')) sb.classList.remove('open');
});
function setSideView(v) { updateSettings({ sideView: v === 'recent' ? 'recent' : 'files' }); }
const outlineShown = () => settings.sidebar && !sidebarAutoHidden && settings.sideOutline !== false;
const filesShown = () => settings.sidebar && !sidebarAutoHidden && settings.sideFiles !== false;
/** show or hide one part of the sidebar; with both parts hidden the sidebar closes (and opens again with both) */
function setSidePart(key, on) {
  const other = key === 'sideOutline' ? 'sideFiles' : 'sideOutline';
  if (on) {
    // from a closed sidebar only the part asked for opens
    updateSettings(settings.sidebar && !sidebarAutoHidden ? { [key]: true } : { sidebar: true, [key]: true, [other]: false });
    sidebarAutoHidden = false; applySidebar(); return;
  }
  if (!settings.sidebar || settings[other] === false) updateSettings({ sidebar: false, sideOutline: true, sideFiles: true });
  else updateSettings({ [key]: false });
}
/** the line between the two parts: drag (or arrow keys) to share the height */
function setupSideSplit(sidebar) {
  const bar = sidebar.querySelector('#side-split');
  const set = (f, save) => {
    const v = Math.min(0.85, Math.max(0.15, f));
    sidebar.style.setProperty('--side-split', v);
    if (save) updateSettings({ sideSplit: Math.round(v * 100) / 100 });
  };
  bar.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    const r = sidebar.getBoundingClientRect();
    const move = (ev) => set((ev.clientY - r.top) / r.height, false);
    const up = (ev) => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); set((ev.clientY - r.top) / r.height, true); };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    set((settings.sideSplit || 0.42) + (e.key === 'ArrowDown' ? 0.05 : -0.05), true);
  });
}
const vertTabsOn = () => !!settings.verticalTabs && innerWidth >= VTABS_MIN_W;
function applySidebar() {
  const vert = vertTabsOn();
  if (document.body.classList.contains('vertical-tabs') !== vert) { document.body.classList.toggle('vertical-tabs', vert); renderTabs(); }
  if (settings.sideView === 'outline') settings.sideView = 'files'; // the outline is its own part now
  const showO = outlineShown(), showF = filesShown();
  const sb = $('#sidebar');
  sb.hidden = !(showO || showF);
  $('#side-outline').hidden = !showO;
  $('#side-files').hidden = !showF;
  $('#side-split').hidden = !(showO && showF);
  sb.classList.toggle('both', showO && showF);
  sb.style.setProperty('--side-split', String(settings.sideSplit || 0.42));
  requestAnimationFrame(() => { applySplit(); checkNarrow(); });
  document.querySelectorAll<HTMLElement>('.side-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings.sideView));
  $('#recent-opts').hidden = settings.sideView !== 'recent';
  if (showF) { if (settings.sideView === 'recent') renderRecent(); else renderTree(); }
  if (showO) renderOutline();
}

let treeCache = null;
async function openFolder(dir?) {
  if (!dir) dir = await api.openFolderDialog();
  if (!dir) return;
  treeCache = null;
  updateSettings({ folder: dir, sidebar: true, sideFiles: true, sideView: 'files' });
}
async function renderTree(force = false) {
  if (settings.sideView === 'recent' || !filesShown()) return;
  const body = $('#side-body');
  if (!settings.folder) {
    body.innerHTML = '';
    body.append(el('div', { class: 'side-empty' }, tr('sidebar.noFolder'), el('br'),
      el('button', { class: 'btn', onclick: () => openFolder() }, tr('sidebar.openFolder'))));
    return;
  }
  if (!treeCache || force) treeCache = await api.tree(settings.folder);
  body.innerHTML = '';
  body.append(el('div', { class: 'tree-root', title: settings.folder },
    el('span', {}, basename(settings.folder)),
    el('span', { class: 'tree-tools' },
      el('button', { class: 'icon-btn', title: tr('sidebar.refresh'), html: ICON.refresh, onclick: () => renderTree(true) }),
      el('button', { class: 'icon-btn', title: tr('sidebar.closeFolder'), html: ICON.x, onclick: () => { treeCache = null; updateSettings({ folder: null }); } }))));
  const build = (nodes) => nodes.map((n) => {
    if (n.type === 'dir') {
      const head = el('div', { class: 'tree-item tree-dir', html: ICON.folder }, el('span', { dir: bidi(n.name) }, markedName(n.name)));
      head.addEventListener('click', () => head.classList.toggle('collapsed'));
      return [head, el('div', { class: 'tree-children' }, build(n.children).flat())];
    }
    const item = el('div', { class: 'tree-item', 'data-path': n.path, title: n.path, html: ICON.page }, el('span', { dir: bidi(n.name) }, markedName(n.name.replace(/\.(md|markdown|mdown|mkd)$/i, ''))));
    item.addEventListener('click', () => openPath(n.path));
    return item;
  });
  if (!treeCache.length) body.append(el('div', { class: 'side-empty' }, tr('sidebar.noMdFiles')));
  body.append(...build(treeCache).flat());
  highlightTreeCurrent();
}
function highlightTreeCurrent() {
  const t = active();
  document.querySelectorAll<HTMLElement>('.tree-item[data-path]').forEach((n) => n.classList.toggle('current', !!t && samePath(n.dataset.path, t.path)));
}

let outlineT = null;
function scheduleOutline() { clearTimeout(outlineT); outlineT = setTimeout(renderOutline, 350); }
/**
 * The outline follows the reading position (like an "On this page" list):
 * the heading of the section in view is marked on the rail, and only the subheadings of that section are open
 * (unless "keep all subheadings open" is on). A single H1 at the top is the document's title; the shallowest
 * level after it is the main level, anything deeper hangs off the rail with a short tick.
 */
const outline: OutlineState = { tab: null, items: [], rows: [], active: -1, lock: 0, raf: 0 };
const outlineScroller = (t) => t.pane; // the page scrolls in both modes (the source editor grows to its full height)
function outlineModel(items) {
  const one = items.filter((h) => h.level === 1).length === 1;
  const title = items.length > 1 && items[0].level === 1 && one ? 0 : -1;
  const rest = items.filter((_, i) => i !== title);
  const main = rest.length ? Math.min(...rest.map((h) => h.level)) : 1;
  let lastMain = -1;
  return items.map((h, i) => {
    if (i === title) return { ...h, kind: 'title', parent: -1, depth: 0 };
    if (h.level <= main || lastMain < 0) { lastMain = i; return { ...h, kind: 'main', parent: -1, depth: 0 }; }
    return { ...h, kind: 'sub', parent: lastMain, depth: Math.min(4, h.level - items[lastMain].level) };
  });
}
function outlineListDir(t, items) {
  const a = tabAlign(t);
  if (a !== 'auto') return a;
  let l = 0, r = 0;
  for (const h of items) { const d = dirOfText(h.text || ''); if (d === 'ltr') l++; else if (d === 'rtl') r++; }
  return l > r ? 'ltr' : r > l ? 'rtl' : langDir();
}
function renderOutline() {
  if (!outlineShown()) return;
  const body = $('#outline-body');
  const t = active();
  body.innerHTML = '';
  outline.tab = t; outline.items = []; outline.rows = []; outline.active = -1; outline.rail = null;
  if (!t) return;
  const raw = t.mode === 'source' ? sourceHeadings(t.cm.state.doc.toString()) : headingsFromView(t.crepe);
  if (!raw.length) {
    body.append(el('div', { class: 'side-empty ol-empty' }, el('div', { class: 'ol-e1' }, tr('sidebar.noOutline')),
      el('div', { class: 'ol-e2' }, tr('sidebar.noOutlineHint1'), el('kbd', { dir: 'ltr' }, '#'), tr('sidebar.noOutlineHint2'))));
    return;
  }
  const items = outlineModel(raw);
  const numbers = headingNumbers(items.map((h: { parent: number }) => h.parent));
  const rail = el('nav', { class: 'ol-rail', dir: outlineListDir(t, items), 'aria-label': tr('sidebar.outline'), style: `--ol-lines:${outlineLines()}` });
  const letters = outlineNumFormat() === 'letters';
  items.forEach((h, i) => {
    const parts = settings.outlineNumbers === false ? [] : numbers[i] ?? [];
    const key = parts.length ? el('kbd', { class: 'ol-key' + (letters ? ' lt' : ''), dir: 'ltr', 'aria-hidden': 'true' }, letters ? headingLetter(parts[parts.length - 1] ?? 1) : headingKeyLabel(parts)) : null;
    const name = el('span', { dir: bidi(h.text) }, h.text || '…');
    isolatePhrases(name);
    const row = el('button', { type: 'button', class: 'outline-item k-' + h.kind + (key ? ' has-key' : ''), 'data-l': h.level, style: h.kind === 'sub' ? `--d:${h.depth}` : null, title: h.text || null },
      key, name);
    row.addEventListener('click', () => outlineGo(t, i));
    // a mouse press doesn't focus the row: focusing a half-hidden row scrolled the list under the pointer
    row.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      body.focus({ preventScroll: true });
    });
    rail.append(row);
    outline.rows.push(row);
  });
  outline.items = items;
  outline.fill = el('i', { class: 'ol-fill', 'aria-hidden': 'true' });
  outline.mark = el('i', { class: 'ol-mark', 'aria-hidden': 'true' });
  rail.prepend(outline.fill, outline.mark);
  outline.rail = rail;
  // rows opening or closing change the rail's height after the marks were placed: place them again
  // whenever the rail changes size and when a row finishes collapsing, so the line never stays behind (#31)
  if (outline.ro) outline.ro.disconnect();
  outline.ro = new ResizeObserver(() => { if (outline.rail === rail) placeOutlineMarks(); });
  outline.ro.observe(rail);
  rail.addEventListener('transitionend', (e) => { if (e.target !== rail && e.propertyName === 'max-height' && outline.rail === rail) placeOutlineMarks(); });
  body.append(rail);
  rail.classList.add('ol-still'); // the first placement doesn't animate
  outline.fresh = true;
  updateOutlineActive(true);
  outline.fresh = false;
  requestAnimationFrame(() => requestAnimationFrame(() => rail.classList.remove('ol-still')));
}
/** top of heading i relative to the top of the visible scroll area (px); null when it can't be measured */
function outlineTop(t, h, sc) {
  const top = sc.getBoundingClientRect().top;
  if (t.mode === 'source') {
    if (!t.cm || h.line == null || h.line >= t.cm.state.doc.lines) return null;
    return t.cm.lineBlockAt(t.cm.state.doc.line(h.line + 1).from).top + t.cm.documentTop - top;
  }
  if (!h.dom || !h.dom.isConnected) return null;
  return h.dom.getBoundingClientRect().top - top;
}
function outlineActiveIndex(t) {
  const sc = outlineScroller(t);
  if (!sc || !outline.items.length) return -1;
  if (sc.scrollTop <= 2) { outline.frac = 0; return 0; } // at the very top, the first heading
  if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 4) { outline.frac = 1; return outline.items.length - 1; } // at the very end, the last heading
  const line = Math.min(80, sc.clientHeight * 0.25);
  let a = 0, ya = null, yn = null;
  for (let i = 0; i < outline.items.length; i++) {
    const y = outlineTop(t, outline.items[i], sc);
    if (y == null) { if (t.mode !== 'source') { scheduleOutline(); break; } continue; }
    if (y <= line) { a = i; ya = y; } else { yn = y; break; }
  }
  // how far through this section the reading line is (0..1), for the rail's progress fill
  outline.frac = ya == null ? 0 : yn == null
    ? Math.min(1, sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight))
    : Math.max(0, Math.min(1, (line - ya) / Math.max(1, yn - ya)));
  return a;
}
function updateOutlineActive(force) {
  const t = outline.tab;
  if (!t || t !== active() || !outline.rows.length) return;
  const locked = Date.now() < outline.lock;
  const a = locked ? outline.active : outlineActiveIndex(t);
  if (a === outline.active && !force) { if (!locked) placeOutlineMarks(); return; }
  outline.active = a;
  paintOutline();
}
/** the marker sits on the active row; the fill runs down the rail to the reading position */
function placeOutlineMarks() {
  const { rows, rail, mark, fill } = outline;
  let row = rows[outline.active];
  // a heading inside a group that stays closed (the list is held still under the pointer): mark its group
  if (row && row.classList.contains('shut')) { const h = outline.items[outline.active]; row = h && h.parent >= 0 ? rows[h.parent] : null; }
  if (!rail || !row) { if (mark) mark.style.opacity = '0'; if (fill) fill.style.height = '0px'; return; }
  const top = row.offsetTop, h = row.offsetHeight;
  mark.style.opacity = '1';
  mark.style.transform = `translateY(${top + 5}px)`;
  mark.style.height = Math.max(8, h - 10) + 'px';
  let next = null;
  for (let i = outline.active + 1; i < rows.length; i++) if (!rows[i].classList.contains('shut')) { next = rows[i]; break; }
  const end = next ? next.offsetTop : rail.scrollHeight;
  fill.style.height = Math.round(top + 5 + (outline.frac || 0) * Math.max(0, end - top - 5)) + 'px';
}
/** while rows open or close, keep the marks glued to them */
function followOutlineMarks(ms = 420) {
  const stop = performance.now() + ms;
  const step = () => { placeOutlineMarks(); if (performance.now() < stop) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function paintOutline() {
  const { items, rows } = outline;
  const a = outline.active;
  const cur = items[a];
  const openMain = !cur ? -1 : cur.kind === 'sub' ? cur.parent : cur.kind === 'main' ? a : -1;
  const all = !!settings.outlineAll;
  // While the pointer is over the list, the row under it must not move (the next click would land on
  // another heading). Only rows above the one under the pointer can move it, so only those wait: a clicked heading's
  // sub-headings (below it) open at once, groups further down close at once, groups above it close
  // when the pointer leaves the list.
  const anchor = !outline.fresh && outlineHovered() && outline.hoverRow ? rows.indexOf(outline.hoverRow) : -1;
  outline.pending = false;
  items.forEach((h, i) => {
    const row = rows[i];
    const show = h.kind !== 'sub' || all || h.parent === openMain;
    if (i < anchor) { if (show === row.classList.contains('shut')) outline.pending = true; }
    else {
      row.classList.toggle('shut', !show);
      row.tabIndex = show ? 0 : -1;
      if (show) row.removeAttribute('aria-hidden'); else row.setAttribute('aria-hidden', 'true');
    }
    row.classList.toggle('on', i === a);
    row.classList.toggle('par', !!cur && cur.kind === 'sub' && i === cur.parent);
    if (i === a) row.setAttribute('aria-current', 'location'); else row.removeAttribute('aria-current');
  });
  followOutlineMarks();
  // keep the marked row in view inside the list, once the rows have settled
  clearTimeout(outline.keepT);
  outline.keepT = setTimeout(() => {
    const row = rows[outline.active], box = $('#outline-body');
    if (!row || !box || outlineHovered()) return;
    const r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.top < b.top + 6) box.scrollBy({ top: r.top - b.top - 6, behavior: 'smooth' });
    else if (r.bottom > b.bottom - 6) box.scrollBy({ top: r.bottom - b.bottom + 6, behavior: 'smooth' });
  }, 300);
}
/** the pointer is over the outline list (see paintOutline) */
function outlineHovered() {
  const box: HTMLElement & { _nvHover?: boolean } = $('#outline-body');
  if (!box) return false;
  if (!box._nvHover) {
    box._nvHover = true;
    box.addEventListener('pointerleave', () => { outline.hoverRow = null; if (outline.pending) paintOutline(); });
    box.addEventListener('pointerover', (e) => { const r = closestFrom(e.target, '.outline-item'); if (r && !r.classList.contains('shut')) outline.hoverRow = r; });
    window.addEventListener('blur', () => { if (outline.pending) setTimeout(() => { if (!box.matches(':hover')) paintOutline(); }, 0); });
  }
  return box.matches(':hover');
}
/** a click scrolls the document to the heading; the caret stays where it was */
function outlineGo(t, i) {
  const h = outline.items[i];
  const sc = outlineScroller(t);
  if (!h || !sc) return;
  const y = outlineTop(t, h, sc);
  if (y == null) { if (t.mode !== 'source') jumpTo(t.crepe, h.pos); return; }
  outline.lock = Date.now() + 1500;
  outline.active = i;
  outline.frac = 0;
  paintOutline();
  sc.scrollTo({ top: Math.max(0, sc.scrollTop + y - 24), behavior: 'smooth' });
}
type OutlineNumFormat = (typeof OUTLINE_NUM_FORMATS)[number];
function outlineNumFormat(): OutlineNumFormat {
  return OUTLINE_NUM_FORMATS.find((f) => f === settings.outlineNumFormat) ?? 'digits';
}
function outlineLines(): number {
  const n = Math.round(Number(settings.outlineLines));
  return Number.isFinite(n) ? Math.min(OUTLINE_MAX_LINES, Math.max(1, n)) : 2;
}
function setOutlineLines(n: number) {
  updateSettings({ outlineLines: Math.min(OUTLINE_MAX_LINES, Math.max(1, n)) });
  renderOutline();
}
function outlineOptions(btn: HTMLElement) {
  const r = btn.getBoundingClientRect();
  btn.classList.add('on');
  const numbersOn = settings.outlineNumbers !== false;
  const format = outlineNumFormat();
  showMenu([
    { label: tr('sidebar.outlineAllOpen'), switch: () => !!settings.outlineAll, run: () => { updateSettings({ outlineAll: !settings.outlineAll }); paintOutline(); } },
    'sep',
    { label: tr('sidebar.outlineNumbers'), switch: () => settings.outlineNumbers !== false,
      run: () => { updateSettings({ outlineNumbers: !numbersOn }); renderOutline(); outlineOptions(btn); } },
    { label: tr('sidebar.outlineNumFormat'), dim: !numbersOn, keepOpen: true, segment: OUTLINE_NUM_FORMATS.map((f) => ({
      text: tr('sidebar.outlineFormat.' + f), title: tr('sidebar.outlineFormatTip.' + f), on: f === format,
      run: () => { updateSettings({ outlineNumFormat: f }); renderOutline(); } })) },
    'sep',
    { label: tr('sidebar.outlineLines'), stepper: { value: () => fa(outlineLines()),
      up: () => setOutlineLines(outlineLines() + 1), down: () => setOutlineLines(outlineLines() - 1),
      canUp: () => outlineLines() < OUTLINE_MAX_LINES, canDown: () => outlineLines() > 1 } },
    { note: tr('sidebar.outlineLinesNote') },
  ], langDir() === 'rtl' ? r.right : r.left, r.bottom + 4, () => btn.classList.remove('on'));
}
// one listener for every editor: scroll events don't bubble, so catch them on the way down
function onOutlineScroll(e) {
  const t = outline.tab;
  if (!t || !outline.rows.length || e.target !== outlineScroller(t)) return;
  if (outline.raf) return;
  outline.raf = requestAnimationFrame(() => { outline.raf = 0; updateOutlineActive(false); });
}
function onOutlineScrollEnd(e) {
  const t = outline.tab;
  if (!t || e.target !== outlineScroller(t) || !outline.lock) return;
  outline.lock = 0;
  // the clicked heading stays marked even if the page couldn't bring it to the top; the fill catches up
  if (outlineActiveIndex(t) !== outline.active) outline.frac = 0;
  placeOutlineMarks();
}

// ======================================================================
// status bar, title
// ======================================================================
let statusT = null;
let statusTab = null;
let savedMsgTimer: number;
function scheduleStatus() { clearTimeout(statusT); statusT = setTimeout(() => updateStatus(), 250); }
function updateStatus(savedMsg?) {
  const t = active();
  if (!t) return;
  const { words, chars } = countWords(t.md);
  const wordsText = tr('status.words', { n: fa(words) });
  const fewerDigits = wordsText.length < $('#st-words').textContent.length;
  const switched = statusTab !== t.id;
  statusTab = t.id;
  setSteadyText($('#st-words'), wordsText, switched || fewerDigits);
  $('#st-words').title = tr('status.wordsTip', { chars: fa(chars), mins: fa(Math.max(1, Math.round(words / 200))) });
  if (savedMsg) {
    const sv = $('#st-saved');
    sv.innerHTML = ICON.check;
    sv.append(el('span', {}, savedMsg));
    clearTimeout(savedMsgTimer);
    savedMsgTimer = setTimeout(() => { sv.textContent = ''; }, 2500);
  }
  $('#st-mode').hidden = t.mode !== 'source';
  $('#st-lock').innerHTML = (t.locked ? ICON.lock : ICON.unlock) + `<span>${t.locked ? tr('safeMode.on') : tr('safeMode.title')}</span>`;
  $('#st-lock').classList.toggle('on', !!t.locked);
  $('#st-zoom').textContent = tr('status.percent', { n: fa(Math.round((settings.zoom || 1) * 100)) });
  paintDirSeg(t);
  paintMiniBars();
}
function updateTitle() {
  const t = active();
  const title = t ? `${t.dirty ? '• ' : ''}${tabTitle(t)} · Fedo` : 'Fedo';
  document.title = title;
  api.setTitle(title);
}

// ======================================================================
// themes & settings
// ======================================================================
function applyTheme() {
  const id = settings.theme;
  let style = $('#custom-theme');
  const custom = customThemes.find((x) => x.id === id);
  const more = !custom && String(id).startsWith('mt:') ? MORE_THEMES.find((x) => x.id === id) : null;
  if (custom || more) {
    if (!style) { style = el('style', { id: 'custom-theme' }); document.head.append(style); }
    style.textContent = custom ? custom.css : moreThemeCss(more);
    document.documentElement.dataset.theme = more && more.dark ? 'dark' : 'light';
    document.documentElement.dataset.custom = '1';
  } else {
    if (style) style.remove();
    delete document.documentElement.dataset.custom;
    document.documentElement.dataset.theme = THEMES.find((x) => x.id === id) ? id : 'light';
  }
  if (tabs.length) renderTabs(); // group names take readable colours for the theme
  fitTelegramInk();
  const root = document.documentElement.style;
  root.setProperty('--text-size', settings.fontSize + 'px');
  root.setProperty('--page-width', settings.pageWidth + 'px');
  root.setProperty('--line-height', String(settings.lineHeight));
  root.setProperty('--zoom', String(settings.zoom || 1));
  checkNarrow();
  const SANS = "'Vazirmatn', 'Segoe UI', system-ui, sans-serif";
  // the document: Persian letters in the Persian font, everything else (Latin, digits) in the English font
  for (const v of ['--font-text', '--font-head', '--font-ui']) root.removeProperty(v);
  const cs = getComputedStyle(document.documentElement);
  const firstFamily = (stack) => (String(stack).split(',')[0] || '').replace(/["']/g, '').trim();
  const themeText = firstFamily(cs.getPropertyValue('--font-text')) || 'Vazirmatn';
  const themeHead = firstFamily(cs.getPropertyValue('--font-head')) || themeText;
  const en = settings.textFontEn || DEFAULT_EN_FONT;
  const q = (f) => `'${String(f).replace(/'/g, '')}'`;
  const docStack = (faFont, enFont) => `${q(faOnly(faFont))}, ${q(enFont)}, ${q(faFont)}, 'Segoe UI', system-ui, sans-serif`;
  root.setProperty('--font-text', docStack(settings.textFont || themeText, en));
  // headings: their own Persian and English fonts, each «same as text» unless chosen
  root.setProperty('--font-head', docStack(settings.headFont || settings.textFont || themeHead, settings.headFontEn || en));
  // the interface: the chosen font, else by the interface language (Inter in English, Vazirmatn in Persian)
  if (settings.uiFont) root.setProperty('--font-ui', (getLang() === 'en' ? "'NvLatinDigits', " : '') + fontStack(settings.uiFont, SANS));
  else if (getLang() === 'en') root.setProperty('--font-ui', "'Inter', 'Vazirmatn', 'Segoe UI', system-ui, sans-serif");
  if (THEMES.find((x) => x.id === id) && id === 'sepia') root.setProperty('--text-size', settings.fontSize + 2 + 'px');
  syncTitleBar();
  redrawDiagrams();
  remeasureTables();
}
// the native caption buttons (− □ ✕) are drawn by Windows over the top bar: keep their colours in step with the theme
const toHex = (css) => {
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = '#000'; c.fillStyle = css;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
};
function syncTitleBar() {
  if (!api.setTitleBar) return;
  requestAnimationFrame(() => {
    try {
      const cs = getComputedStyle(document.body);
      api.setTitleBar({ color: toHex(cs.backgroundColor), symbolColor: toHex(cs.color) });
    } catch { /* cosmetic only */ }
  });
}
// keyboard or pointer: a selected image draws a focus halo only when it was reached with the keys
document.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey) document.documentElement.dataset.input = 'keys'; }, true);
document.addEventListener('pointerdown', () => { document.documentElement.dataset.input = 'pointer'; }, true);
function applyAll() {
  applyTheme();
  for (const t of tabs) applyTabDir(t);
  document.documentElement.setAttribute('spellcheck', settings.spellcheck ? 'true' : 'false');
  for (const t of tabs) applySpell(t);
  api.setSpellcheck(!!settings.spellcheck);
  api.setLogo(settings.logo);
  document.body.classList.toggle('no-ext-color', settings.extColor === false);
  document.body.classList.toggle('no-ext-image', settings.extImage === false);
  document.body.classList.toggle('img-soft', settings.imgFrame !== false);
  document.body.classList.toggle('no-ext-translate', settings.extTranslate === false);
  document.body.classList.toggle('no-ext-google', settings.extGoogle === false);
  if (settings.extTranslate === false) closeTranslate();
  const lc = settings.lastColor || DEFAULTS.lastColor;
  document.documentElement.style.setProperty('--nv-last-color', lc.bg || lc.color || '#D93A3A');
  if (api.updateConfig) api.updateConfig({ auto: settings.updateAuto !== false, download: !!settings.updateDownload, installOnQuit: settings.updateInstallOnQuit !== false });
  Object.assign(typingOpts, { autoPair: settings.autoPair !== false, pasteLink: settings.pasteLink !== false, plainAfterPaste: settings.plainAfterPaste !== false });
  applySidebar();
  updateStatus();
}
let persistT = null;
function persistSettings() { clearTimeout(persistT); persistT = setTimeout(() => api.setSettings(settings), 300); }
function updateSettings(patch) {
  Object.assign(settings, patch);
  applyAll();
  persistSettings();
  if (['aiName', 'aiIcon', 'aiIconCustom', 'aiChar', 'aiCharFace', 'aiCharFull', 'aiEnabled', 'aiShowName'].some((k) => k in patch)) { paintBrand(); renderTabs(); refreshAiViews(); }
  if ('aiMarks' in patch) refreshAiViews();
}
function fontItems(key) {
  return FONTS.map((f) => ({
    label: f.name, checked: settings[key] === f.id,
    style: f.id ? `font-family: '${f.id}'` : null,
    run: () => updateSettings({ [key]: f.id }),
  }));
}
// ---------- updates (GitHub Releases) ----------
let upd: UpdateState = { status: 'idle', current: '', manual: false };
const updListeners = new Set<() => void>();
const faVer = (v) => String(v || '').split('.').map((n) => fa(Number(n) || 0)).join('.');
const updReady = () => upd.status === 'available' || upd.status === 'downloading' || upd.status === 'downloaded';
function onUpdateState(next, initial = false) {
  const prev = upd;
  upd = next;
  paintUpdatePill();
  updListeners.forEach((f) => f());
  if (initial || prev.status === next.status) return;
  if (next.status === 'available' && prev.status !== 'downloading') {
    toast(tr('update.versionReady', { v: faVer(next.version) }), 12000, [
      { label: next.manual ? tr('update.downloadPage') : tr('update.downloadInstall'), run: () => api.updateDownload() },
      { label: tr('common.later'), run: () => {} },
    ], 'info');
  } else if (next.status === 'downloaded') {
    toast(tr('update.versionDownloaded', { v: faVer(next.version) }), 15000, [{ label: tr('update.installRestart'), run: installUpdate }], 'ok');
  } else if (next.status === 'error' && prev.status === 'downloading') {
    toast(tr('update.downloadIncomplete'), 6000, [{ label: tr('common.retry'), run: () => api.updateDownload() }], 'err');
  }
}
// ---------- the update pill next to the menu: quiet, but it stays until the update is done ----------
const mb = (b) => new Intl.NumberFormat(langLocale(), { maximumFractionDigits: b >= 10485760 ? 0 : 1 }).format(b / 1048576);
function updEta() {
  if (!upd.speed || !upd.total) return '';
  const s = Math.max(1, Math.round((upd.total - upd.transferred) / upd.speed));
  return s < 60 ? tr('update.lessThanMin') : tr('update.aboutMins', { n: fa(Math.round(s / 60)) });
}
const ringSvg = (pct) => {
  const c = 2 * Math.PI * 8;
  return `<svg class="ring" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="2.5"/><circle cx="11" cy="11" r="8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 11 11)"/></svg>`;
};
function updPillState() {
  if (upd.status === 'available') return 'avail';
  if (upd.status === 'downloading') return 'down';
  if (upd.status === 'downloaded') return 'ready';
  if (upd.status === 'error' && upd.failedDownload && upd.version) return 'fail';
  return null;
}
function paintUpdatePill() {
  const b = $('#upd-pill');
  if (!b) return;
  const st = updPillState();
  b.hidden = !st;
  if (!st) return;
  b.className = 'upd-pill ' + st;
  const v = faVer(upd.version);
  if (st === 'avail') {
    b.innerHTML = `<span class="ic">${ICON.download}</span><span class="lb">${tr('settings.sec.update')}</span>`;
    b.title = tr('update.fedoReady', { v });
  } else if (st === 'down') {
    b.innerHTML = `${ringSvg(upd.percent || 0)}<span class="pc">${tr('status.percent', { n: fa(upd.percent || 0) })}</span>`;
    b.title = tr('update.downloadingFedo', { v });
  } else if (st === 'ready') {
    b.innerHTML = `<span class="ic">${ICON.check}</span><span class="lb">${tr('update.install')}</span>`;
    b.title = tr('update.fedoReadyToInstall', { v });
  } else {
    b.innerHTML = `<span class="ic">${ICON.refresh || ICON.download}</span><span class="lb">${tr('update.resumeDownload')}</span>`;
    b.title = tr('update.downloadFailedTitle');
  }
  b.setAttribute('aria-label', b.title);
}
/** the small panel under the pill; it follows the download live */
function openUpdatePop(anchor) {
  if (upd.manual && upd.status === 'available') { api.updateDownload(); return; }
  const panel = () => {
    const root = el('div', { class: 'upd-pop' });
    const paint = () => {
      if (!root.isConnected && root.dataset.done) { updListeners.delete(paint); return; }
      root.dataset.done = '1';
      root.innerHTML = '';
      const v = faVer(upd.version);
      const st = updPillState();
      if (st === 'avail') {
        root.append(el('b', {}, tr('update.versionReady', { v })),
          el('p', {}, tr('update.availBody')),
          el('div', { class: 'upd-acts' },
            el('button', { class: 'btn', onclick: () => api.updateOpenPage('notes') }, tr('update.releaseNotes')),
            el('button', { class: 'btn primary', onclick: () => api.updateDownload() }, tr('update.downloadInstall'))));
      } else if (st === 'down') {
        const total = upd.total ? tr('update.mbProgress', { cur: mb(upd.transferred || 0), total: mb(upd.total) }) : tr('update.preparing');
        const slow = upd.speed && upd.speed < 100 * 1024;
        root.append(el('div', { class: 'upd-h' }, el('b', {}, tr('update.downloadingFedo', { v })), el('span', { class: 'pc' }, tr('status.percent', { n: fa(upd.percent || 0) }))),
          el('div', { class: 'upd-track' }, el('div', { class: 'upd-fill', style: `width:${upd.percent || 0}%` })),
          el('div', { class: 'upd-meta' }, el('span', {}, total), el('span', {}, updEta())));
        if (upd.speed) root.append(el('div', { class: 'upd-meta' }, el('span', {}, tr('update.speed', { kbps: fa(Math.round(upd.speed / 1024)) }))));
        if (slow) root.append(el('p', { class: 'upd-note' }, tr('update.slowNet')));
      } else if (st === 'ready') {
        root.append(el('b', {}, tr('update.fedoReadyToInstall', { v })),
          el('p', {}, tr('update.readyBody')),
          el('div', { class: 'upd-acts' },
            el('button', { class: 'btn', onclick: () => closeMenu() }, tr('update.onQuit')),
            el('button', { class: 'btn primary', onclick: () => { closeMenu(); installUpdate(); } }, tr('update.installNow'))));
      } else if (st === 'fail') {
        root.append(el('b', {}, tr('update.downloadFailedTitle')),
          el('p', {}, tr('update.downloadFailedBody')),
          el('div', { class: 'upd-acts' }, el('button', { class: 'btn primary', onclick: () => api.updateDownload() }, tr('update.resume'))));
      } else { closeMenu(); }
    };
    updListeners.add(paint);
    paint();
    return root;
  };
  const r = anchor.getBoundingClientRect();
  showMenu([{ panel, className: 'upd-menu' }], r.right, r.bottom + 8, null, true);
}

/** what is not saved yet comes back after the update; it only asks about a document that could not be kept */
async function installUpdate() {
  const lost = await keepUnsaved();
  if (lost.length) {
    const r = await modal({
      title: tr('update.saveBeforeInstallTitle'),
      text: tr('update.saveBeforeInstallText', { target: lost.length === 1 ? tr('common.quote', { text: tabTitle(lost[0]) }) : tr('update.nDocs', { n: fa(lost.length) }) }),
      buttons: [{ label: tr('common.cancel'), value: null }, { label: tr('update.installWithoutSaving'), value: 'drop', danger: true, aside: true }, { label: tr('update.saveAndInstall'), value: 'save', primary: true }],
    });
    if (!r) return;
    if (r === 'save') for (const t of lost) if (!(await save(t))) return;
  }
  await persistNow();
  api.updateInstall();
}
function updateStatusLine() {
  // right after a check the time adds nothing; it shows once a minute has passed
  const ago = upd.checkedAt && Date.now() - upd.checkedAt >= 60000 ? relTime(upd.checkedAt) : '';
  switch (upd.status) {
    case 'checking': return ['muted', tr('update.checking')];
    case 'available': return ['new', tr('update.statusAvail', { v: faVer(upd.version) })];
    case 'downloading': return ['new', tr('update.statusDownloading', { v: faVer(upd.version), pct: fa(upd.percent || 0) })];
    case 'downloaded': return ['ok', tr('update.statusDownloaded', { v: faVer(upd.version) })];
    case 'none': return ['ok', ago ? tr('update.statusLatestAgo', { ago }) : tr('update.statusLatest')];
    case 'error': return ['err', tr('update.statusError')];
    default: return ['muted', tr('update.statusNever')];
  }
}

// ---------- built-in extensions (switched on and off in Settings) ----------
const TRANSLATE_SQ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5h9M7.5 3.5v2M5 5.5c.9 3.2 3.2 5.8 6.5 7.3M10 5.5c-.9 3.2-3.2 5.8-6.5 7.3M12.5 20.5l4-9l4 9M13.8 17.5h5.4"/></svg>';
const EXTENSIONS = [
  { key: 'extColor', get name() { return tr('ext.color.name'); }, builtin: true, icon: ICON.palette, color: '#D6407F',
    get hint() { return tr('ext.color.hint'); }, details: true },
  { key: 'extImage', get name() { return tr('ext.image.name'); }, builtin: true, icon: ICON.image, color: '#0E7AE6',
    get hint() { return tr('ext.image.hint'); } },
  { key: 'extTranslate', get name() { return tr('ext.translate.name'); }, builtin: true, icon: TRANSLATE_SQ, color: '#2F7BF6',
    get hint() { return tr('ext.translate.hint'); }, keyHint: 'Alt+T', details: () => translatorDetails() },
  { key: 'extGoogle', get name() { return tr('ext.google.name'); }, builtin: true, icon: ICON.search, color: '#0E9F8E',
    get hint() { return tr('ext.google.hint'); } },
  // off until switched on; its own switch and connection live in the main process (electron/telegram)
  { key: 'extTelegram', get name() { return tr('telegram.name'); }, builtin: true, icon: SEND_ICON, color: '#1787C2',
    get hint() { return tr('telegram.hint'); }, details: () => telegramSheet(), foot: telegramCardFoot,
    isOn: () => telegramState().enabled, toggle: () => setTelegramEnabled(!telegramState().enabled), needsSetup: () => telegramState().enabled && !telegramConnected() },
  { key: 'spellcheck', get name() { return tr('menu.view.spellcheck'); }, get tag() { return tr('ext.englishOnly'); }, icon: ICON.tickSquare, color: '#2FA84F', get hint() { return tr('ext.spellcheck.hint'); } },
];
// Extensions are cards (two per row): icon, name, a switch and one line on what it does. One with settings has
// a «تنظیمات» link that opens its settings in a panel sliding over the window's edge, so the list stays short.
function extCard(x, sw) {
  const on = x.isOn || (() => (x.builtin ? settings[x.key] !== false : !!settings[x.key]));
  const card = el('div', { class: 'ex-card', 'data-s': x.name + ' ' + x.hint + ' ' + tr('ext.searchTag') });
  const toggleBtn = sw(on, async () => {
    if (x.toggle) await x.toggle(); else updateSettings({ [x.key]: !on() });
    card.classList.toggle('off', !on());
    // switched on but not usable yet: go straight to its setup
    if (x.needsSetup && x.needsSetup()) openExtSheet(x, sw, toggleBtn);
  }, x.name);
  const foot = el('div', { class: 'ex-foot' });
  const paint = () => {
    const own = x.foot ? x.foot() : null;
    card.classList.toggle('off', !on());
    toggleBtn.classList.toggle('on', on());
    toggleBtn.setAttribute('aria-checked', String(on()));
    foot.replaceChildren(own ? el('span', {}, own.text) : x.keyHint ? kbd(x.keyHint) : el('span', {}, [x.builtin ? tr('ext.builtin') : null, x.tag || null].filter(Boolean).join(' · ')));
    if (x.details && (!x.foot || own)) foot.append(el('button', { class: 'ex-more', onclick: (e) => openExtSheet(x, sw, e.currentTarget) }, own ? own.action : tr('settings.title'), el('span', { class: 'ic', html: ICON.chevron })));
  };
  paint();
  if (x.foot) whileShown(card, paint);
  card.append(
    el('div', { class: 'ex-top' }, el('span', { class: 'sq', style: `background:${x.color}`, html: x.icon }), el('b', {}, x.name), toggleBtn),
    el('p', {}, x.hint), foot);
  return card;
}
function extDetails(x, sw) {
  if (typeof x.details === 'function') return x.details(sw);
  const sw2 = (list, text) => el('span', { class: 'ex-sw' }, list.map((c) => el('span', { class: 'sw' + (text ? '' : ' bg'), title: c.name, style: text ? `color:${c.c}` : `background:${c.c}` }, text ? tr('color.glyph') : '')));
  return [
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l' }, tr('color.text')), sw2(TEXT_COLORS, true)),
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l' }, tr('ext.color.bgShort')), sw2(BG_COLORS, false)),
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l' }, tr('color.last')), kbd('Alt+H')),
    el('div', { class: 'xd-r' }, el('span', { class: 'row-mut wrap' }, tr('ext.color.lastHint'))),
  ];
}
function openExtSheet(x, sw, opener) {
  const box = opener.closest('.set-modal');
  if (!box) return;
  box.querySelector('.ex-sheet-wrap')?.remove();
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); opener.focus(); };
  const dialogOnTop = () => [...document.querySelectorAll('.overlay')].pop() !== box.closest('.overlay');
  const onKey = (e) => { if (e.key === 'Escape' && !dialogOnTop()) { e.preventDefault(); e.stopPropagation(); close(); } };
  const sheet = el('div', { class: 'ex-sheet', role: 'dialog', 'aria-label': x.name },
    el('div', { class: 'ex-sheet-hd' }, el('span', { class: 'sq', style: `background:${x.color}`, html: x.icon }), el('b', {}, x.name),
      el('button', { class: 'icon-btn', title: tr('common.close'), 'aria-label': tr('common.close'), html: ICON.x, onclick: close })),
    el('div', { class: 'ex-sheet-body' }, extDetails(x, sw)));
  const wrap = el('div', { class: 'ex-sheet-wrap' }, el('div', { class: 'ex-scrim', onclick: close }), sheet);
  box.append(wrap);
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => (sheet.querySelector<HTMLElement>('select, button:not(.icon-btn)') || sheet.querySelector<HTMLElement>('.icon-btn')).focus());
}
function translatorDetails() {
  const isEn = getLang() === 'en';
  const target = el('select', { class: 'set-select', 'aria-label': tr('translate.targetLang') },
    el('option', { value: 'auto' }, tr('ext.translate.autoPair')),
    el('optgroup', { label: tr('ext.translate.alwaysTo') }, LANGS.map((l) => el('option', { value: l[0] }, isEn ? l[2] : l[1]))));
  target.value = settings.trTo || 'auto';
  target.addEventListener('change', () => updateSettings({ trTo: target.value }));
  const alts = el('button', { class: 'tg big' + (settings.trAlts !== false ? ' on' : ''), role: 'switch', 'aria-checked': String(settings.trAlts !== false), 'aria-label': tr('ext.translate.alts') });
  alts.addEventListener('click', () => { const on = settings.trAlts === false; updateSettings({ trAlts: on }); alts.classList.toggle('on', on); alts.setAttribute('aria-checked', String(on)); });
  const altClick = el('button', { class: 'tg big' + (settings.trAltClick !== false ? ' on' : ''), role: 'switch', 'aria-checked': String(settings.trAltClick !== false), 'aria-label': tr('ext.translate.instant') });
  altClick.addEventListener('click', () => { const on = settings.trAltClick === false; updateSettings({ trAltClick: on }); altClick.classList.toggle('on', on); altClick.setAttribute('aria-checked', String(on)); });
  return [
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l w' }, tr('translate.targetLang')), target),
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l w' }, ''), el('span', { class: 'row-mut wrap' }, tr('ext.translate.targetHint'))),
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l w' }, tr('ext.translate.alts')), alts, el('span', { class: 'row-mut' }, tr('ext.translate.altsHint'))),
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l w' }, tr('ext.translate.instant')), altClick, el('span', { class: 'row-mut' }, tr('ext.translate.instantHint'))),
    el('div', { class: 'xd-r' }, el('span', { class: 'xd-l w' }, tr('ext.translate.shortcut')), kbd('Alt+T')),
  ];
}

// ---------- settings window: sections on the right, changes apply at once ----------
const THEME_SWATCH = { light: ['#ffffff', '#1d1d1f'], dark: ['#1e1f22', '#dcdde1'], sepia: ['#f7f1e3', '#3b2f22'], nord: ['#2e3440', '#e5e9f0'], garden: ['#fbfdf9', '#1d2a20'] };
const PAGE_WIDTHS: [width: number, labelKey: string][] = [[720, 'settings.font.narrow'], [860, 'settings.font.medium'], [1040, 'settings.font.wide']];
const AI_SPARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 4l1.6 4.4L16.5 10l-4.4 1.6L10.5 16l-1.6-4.4L4.5 10l4.4-1.6zM17.5 14.5l.8 2.2l2.2.8l-2.2.8l-.8 2.2l-.8-2.2l-2.2-.8l2.2-.8z"/></svg>';
const KEY_LIST = [
  [['menu.file.newTab', 'Ctrl+T'], ['menu.file.newWindow', 'Ctrl+N'], ['common.open', 'Ctrl+O'], ['menu.file.quickOpen', 'Ctrl+P'], ['sidebar.openFolder', 'Ctrl+Shift+O'], ['common.save', 'Ctrl+S'], ['menu.file.saveAs', 'Ctrl+Shift+S'], ['common.saveAll', 'Ctrl+Alt+S'],
    ['keys.closeTab', 'Ctrl+W'], ['keys.reopenClosed', 'Ctrl+Shift+T'], ['keys.renameTab', 'F2'], ['keys.nextTab', 'Ctrl+Tab'], ['toolbar.history', 'Ctrl+Shift+H'], ['settings.title', 'Ctrl+,'], ['keys.fullscreen', 'F11']],
  [['keys.find', 'Ctrl+F'], ['find.replace', 'Ctrl+H'], ['context.copyPlain', 'Ctrl+Shift+C'], ['context.pastePlain', 'Ctrl+Shift+V'], ['editor.toolbar.strike', 'Alt+Shift+5'], ['keys.slashMenu', '/'], ['keys.openLink', 'Ctrl+Click'], ['status.sourceCode', 'Ctrl+/'], ['sidebar.title', 'Ctrl+Shift+L'],
    ['sidebar.outline', 'Ctrl+Shift+1'], ['keys.translateSel', 'Alt+T'], ['keys.instantTranslate', 'Alt+Double-click'], ['safeMode.title', 'F8'], ['keys.safeHeading', '1, 2.1'], ['keys.safeHeadingStep', '← →'], ['keys.aiAssistant', 'Ctrl+J'], ['keys.aiWholeDoc', 'Ctrl+Shift+J'], ['status.zoomIn', 'Ctrl+='], ['status.zoomOut', 'Ctrl+-'], ['keys.actualSize', 'Ctrl+0']],
];
let settingsOpen = null;
async function openSettings(section = 'look') {
  if (typeof section !== 'string') section = 'look';
  if (settingsOpen) { settingsOpen(section); return; }
  // open at once: the Windows font list (slow the first time) and custom themes fill in when they arrive
  const sysP = loadSystemFonts();
  api.customThemes().then((list) => { if (JSON.stringify(list) !== JSON.stringify(customThemes)) { customThemes = list; paintThemes(); } }).catch(() => {});

  // --- small controls ---
  // a label may carry a small tag after it: 'غلط‌یابی املایی|فقط انگلیسی'
  const row = (label, hint, control, tall?) => {
    const [text, tag] = String(label).split('|');
    return el('div', { class: 'row' + (hint || tall ? ' tw' : ''), 'data-s': text + ' ' + (tag || '') + ' ' + (hint || '') },
      el('span', {}, text, tag ? el('span', { class: 'pill' }, tag) : null, hint ? el('small', {}, hint) : null), control);
  };
  const sw = (get, set, label) => {
    const b = el('button', { class: 'tg big' + (get() ? ' on' : ''), role: 'switch', 'aria-checked': String(!!get()), 'aria-label': label });
    b.addEventListener('click', async () => { await set(!get()); const on = !!get(); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    return b;
  };
  const toggle = (key, label, hint?, key2?) => { const name = String(label).split('|')[0]; return row(label, hint, key2
    ? el('span', { class: 'row-end' }, kbd(key2), sw(() => settings[key], () => updateSettings({ [key]: !settings[key] }), name))
    : sw(() => settings[key] !== false && !!settings[key], () => updateSettings({ [key]: !settings[key] }), name)); };
  const seg = (opts, get, set) => {
    const box = el('div', { class: 'sg' });
    const paint = () => box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(get())));
    for (const [v, l] of opts) box.append(el('button', { 'data-v': v, onclick: () => { set(v); paint(); } }, l));
    paint();
    return box;
  };
  const step = (get, change, fmt) => {
    const val = el('span', {}, fmt(get()));
    const go = (d) => () => { change(d); val.textContent = fmt(get()); paintPreview(); };
    return el('div', { class: 'st' }, ...plusValMinus(el('button', { title: tr('common.more'), html: ICON.plus, onclick: go(1) }), val, el('button', { title: tr('common.less'), html: ICON.minus, onclick: go(-1) })));
  };
  const clampSet = (key, stepBy, min, max) => (d) => updateSettings({ [key]: Math.round(Math.min(max, Math.max(min, settings[key] + d * stepBy)) * 100) / 100 });
  const fontSel = (key, first?, list?) => {
    const own = [first || FONTS[0], ...(list || FONTS.slice(1))];
    const sel = el('select', { class: 'set-select', 'aria-label': tr('imgedit.font') },
      el('optgroup', { label: tr('settings.font.appFonts') }, own.map((f) => el('option', { value: f.id, selected: f.id === settings[key] }, f.name))));
    // a Windows font that is already chosen shows right away; the full list follows
    if (settings[key] && !own.some((f) => f.id === settings[key])) sel.append(el('option', { value: settings[key], selected: true }, settings[key]));
    sysP.then((sys) => {
      if (!sys.length) return;
      const cur = sel.value;
      sel.querySelectorAll(':scope > option').forEach((o) => o.remove());
      sel.append(el('optgroup', { label: tr('settings.font.windowsFonts') }, sys.map((f) => el('option', { value: f }, f))));
      sel.value = cur;
    });
    sel.addEventListener('change', () => { updateSettings({ [key]: sel.value }); paintPreview(); });
    return sel;
  };
  const group = (...rows) => el('div', { class: 'grp' }, rows);
  // "my defaults": changing one also applies it now; a small note shows Fedo's own value when they differ
  const defHints = [];
  const paintDefs = () => {
    for (const f of defHints) f();
    resetFedo.hidden = !settings.userDefaults;
  };
  const setDefaults = (patch) => {
    const next = { ...docDefaults(), ...patch };
    const own = Object.fromEntries(DOC_KEYS.filter((k) => next[k] !== FEDO_DOC[k]).map((k) => [k, next[k]]));
    updateSettings({ ...patch, userDefaults: Object.keys(own).length ? own : null });
    paintDefs();
  };
  const setDef = (key, stepBy, min, max) => (d) => setDefaults({ [key]: Math.round(Math.min(max, Math.max(min, docDefaults()[key] + d * stepBy)) * 100) / 100 });
  const defRow = (text, control, key, fmt) => {
    const hint = el('small', {});
    const r = el('div', { class: 'row tw', 'data-s': text + ' ' + tr('ext.builtin') }, el('span', {}, text, hint), control);
    defHints.push(() => { const v = docDefaults()[key]; hint.textContent = v !== FEDO_DOC[key] ? tr('settings.font.appDefaultVal', { val: fmt(FEDO_DOC[key]) }) : ''; hint.hidden = v === FEDO_DOC[key]; });
    return r;
  };
  const resetFedo = el('button', { class: 'sv-link', onclick: () => { setDefaults({ ...FEDO_DOC }); built.set('font', secEl(SECTIONS.find((x) => x.id === 'font'))); show('font'); } }, tr('settings.font.resetToApp'));
  const label = (t) => el('div', { class: 'lbl' }, t);

  // --- sections ---
  const preview = el('div', { class: 'grp set-preview set-free' },
    el('div', { class: 'pv-h' }, tr('settings.font.sampleHeading')),
    el('div', { class: 'pv-t' }, tr('settings.font.sampleText')));
  function paintPreview() {
    const cs = getComputedStyle(document.documentElement);
    preview.querySelector<HTMLElement>('.pv-h').style.fontFamily = cs.getPropertyValue('--font-head');
    Object.assign(preview.querySelector<HTMLElement>('.pv-t').style, { fontFamily: cs.getPropertyValue('--font-text'), fontSize: settings.fontSize + 'px', lineHeight: settings.lineHeight });
  }
  const themeGrid = el('div', { class: 'th-grid set-free' });
  const paintThemes = () => {
    themeGrid.innerHTML = '';
    const tile = (th, sw2) => themeGrid.append(el('button', { class: 'th' + (settings.theme === th.id ? ' on' : ''), onclick: () => { updateSettings({ theme: th.id }); paintThemes(); } },
      el('span', { class: 'tp', style: sw2 ? `background:${sw2[0]};color:${sw2[1]}` : null }, el('i', { style: 'width:60%;opacity:.75' }), el('i', { style: 'width:90%' }), el('i', { style: 'width:75%' })),
      el('span', { class: 'th-n' }, th.name)));
    for (const th of THEMES) tile(th, THEME_SWATCH[th.id]);
    const more = MORE_THEMES.find((x) => x.id === settings.theme) || MORE_THEMES.find((x) => x.id === settings.lastMoreTheme);
    if (more) {
      themeGrid.append(el('button', { class: 'th' + (settings.theme === more.id ? ' on' : ''), title: more.name, onclick: () => { updateSettings({ theme: more.id }); paintThemes(); } },
        el('span', { class: 'tp', style: `background:${more.bg};color:${more.text}` }, el('i', { style: 'width:60%;opacity:.75' }), el('i', { style: 'width:90%' }), el('i', { style: 'width:75%' })),
        el('span', { class: 'th-n', dir: 'ltr' }, more.name)));
    }
    for (const th of customThemes) tile(th, null);
    themeGrid.append(el('button', { class: 'th more', title: tr('settings.look.moreThemesTip', { n: fa(MORE_THEMES.length) }), onclick: () => openThemeGallery(paintThemes) },
      el('span', { class: 'tp' }, ['#bd93f9', '#e2b714', '#ff7a90'].map((c) => el('span', { class: 'sw', style: `background:${c}` }))),
      el('span', { class: 'th-n' }, tr('gallery.title'))));
  };
  paintThemes();
  // two groups: the official icons and the fun ones
  const logoGrid = el('div', { class: 'set-free logo-groups' });
  const paintLogos = () => {
    logoGrid.innerHTML = '';
    const sections: [label: string, fun: boolean][] = [[tr('logo.official'), false], [tr('logo.parallelWorld'), true]];
    for (const [label, fun] of sections) {
      const grid = el('div', { class: 'ic-grid' });
      for (const l of LOGOS.filter((x) => x.fun === fun)) {
        const on = settings.logo === l.id;
        grid.append(el('button', { class: 'logo-tile' + (on ? ' on' : ''), 'aria-label': l.name, 'aria-pressed': String(on), onclick: () => { updateSettings({ logo: l.id, logoChosen: true }); paintLogos(); } },
          el('img', { src: l.url, alt: '' }), on ? el('span', { class: 'bd', html: ICON.check }) : null));
      }
      if (grid.childNodes.length) logoGrid.append(el('div', { class: 'lbl' }, label), grid);
    }
  };
  paintLogos();
  const recentInfo = el('span', { class: 'row-mut' });
  const paintRecent = () => { recentInfo.textContent = settings.recent.length ? tr('settings.files.recentCount', { n: fa(settings.recent.length) }) : tr('settings.files.recentEmpty'); };
  paintRecent();
  const lockNow = () => !!(active() && active().locked);

  const SECTIONS = [
    { id: 'look', name: tr('settings.sec.look'), icon: ICON.palette, color: '#2F7BF6', body: () => [
      label(tr('settings.look.theme')), themeGrid,
      label(tr('settings.look.language')), group(
        row(tr('settings.look.uiLang'), tr('settings.look.uiLangHint'), seg(
          Object.entries(UI_LANGS).map(([id, info]) => [id, info.name]),
          () => settings.uiLang || 'fa',
          async (v) => {
            if (v === (settings.uiLang || 'fa')) return;
            settings.uiLang = v;
            await persistNow();
            api.reloadWindows();
            await startOver();
          },
        ))),
      label(tr('settings.look.window')), group(
        toggle('verticalTabs', tr('settings.look.verticalTabs'), tr('settings.look.verticalTabsHint')),
        toggle('sidebar', tr('sidebar.title'), null, 'Ctrl+Shift+L')),
      label(tr('settings.look.document')), group(
        row(tr('settings.look.imgFrame'), tr('settings.look.imgFrameHint'), el('span', { class: 'row-end' },
          el('span', { class: 'img-frame-thumb', 'aria-hidden': 'true' }),
          sw(() => settings.imgFrame !== false, () => updateSettings({ imgFrame: settings.imgFrame === false }), tr('settings.look.imgFrame'))))),
    ] },
    { id: 'write', name: tr('settings.sec.write'), icon: ICON.edit, color: '#E8830C', body: () => [
      label(tr('settings.write.typing')), group(
        toggle('autoPair', tr('settings.write.autoPair'), tr('settings.write.autoPairHint')),
        toggle('pasteLink', tr('settings.write.pasteLink'), tr('settings.write.pasteLinkHint')),
        toggle('plainAfterPaste', tr('settings.write.plainAfterPaste'), tr('settings.write.plainAfterPasteHint')),
        row(tr('settings.write.defaultDir'), tr('settings.write.defaultDirHint'), seg(rtlFirst([['rtl', tr('dir.rtlShort')], ['auto', tr('dir.auto')], ['ltr', tr('dir.ltrShort')]]), () => settings.dirMode || 'auto', (v) => updateSettings({ dirMode: v })))),
      label(tr('settings.write.tools')), group(
        toggle('spellcheck', tr('settings.write.spellcheckTag')),
        row(tr('safeMode.title'), tr('settings.write.safeModeHint'), el('span', { class: 'row-end' }, kbd('F8'),
          sw(lockNow, () => { const a = active(); if (a) setLocked(a, !a.locked, true); }, tr('safeMode.title'))))),
    ] },
    { id: 'ai', name: tr('settings.sec.ai'), icon: AI_SPARK, color: 'linear-gradient(135deg, #5B6CF0, #C04BD8 55%, #F0557A)', body: () => fedoraSettings({ row, group, label, sw, seg }) },
    { id: 'font', name: tr('settings.sec.font'), icon: ICON.textSize, color: '#8E5BD9', body: () => (defHints.length = 0, [
      // three groups: body text and headings each take a Persian and an English font; the interface has its own
      el('div', { class: 'lbl lbl-act' }, el('span', {}, tr('settings.font.body')), el('span', { class: 'lbl-note' }, tr('settings.font.docFontsHint'))),
      group(
        row(tr('settings.font.fa'), tr('settings.font.faHint'), fontSel('textFont')),
        row(tr('settings.font.en'), tr('settings.font.enHint'), fontSel('textFontEn', { id: '', name: DEFAULT_EN_FONT + ' · ' + tr('common.defaultTag') }, [{ id: 'Vazirmatn', name: 'Vazirmatn' }]))),
      label(tr('settings.font.headGroup')),
      group(
        row(tr('settings.font.fa'), null, fontSel('headFont', { id: '', name: tr('font.sameAsText') })),
        row(tr('settings.font.en'), null, fontSel('headFontEn', { id: '', name: tr('font.sameAsText') }, [{ id: 'Inter', name: 'Inter' }, { id: 'Vazirmatn', name: 'Vazirmatn' }]))),
      label(tr('settings.font.interface')),
      group(
        row(tr('settings.font.ui'), tr('settings.font.uiHint'), fontSel('uiFont', { id: '', name: tr('font.byLanguage') }))),
      el('div', { class: 'lbl lbl-act' }, el('span', {}, tr('settings.font.myDefaults')), resetFedo),
      group(
        defRow(tr('settings.font.textSize'), step(() => docDefaults().fontSize, setDef('fontSize', 1, 12, 32), (v) => fa(v)), 'fontSize', (v) => fa(v)),
        defRow(tr('settings.font.lineHeight'), step(() => docDefaults().lineHeight, setDef('lineHeight', 0.05, 1.2, 3), (v) => fa2(v)), 'lineHeight', (v) => fa2(v)),
        defRow(tr('settings.font.pageWidth'), seg(PAGE_WIDTHS.map(([v, k]) => [String(v), tr(k)]), () => docDefaults().pageWidth, (v) => setDefaults({ pageWidth: Number(v) })), 'pageWidth', (v) => { const w = PAGE_WIDTHS.find(([x]) => x === v); return w ? tr(w[1]) : fa(v); })),
      el('div', { class: 'lbl plain set-free' }, tr('settings.font.defaultsNote')),
      label(tr('settings.font.preview')), preview,
    ]) },
    { id: 'files', name: tr('settings.sec.files'), icon: ICON.save, color: '#2FA84F', body: () => [
      label(tr('common.save')), group(
        toggle('autosave', tr('settings.files.autosave'), tr('settings.files.autosaveHint')),
        row(tr('settings.files.defaultExt'), null, seg([['md', 'Markdown'], ['txt', tr('save.format.txt')]], () => settings.defaultExt || 'md', (v) => updateSettings({ defaultExt: v })))),
      label(tr('settings.files.startupHistory')), group(
        toggle('restoreSession', tr('settings.files.restoreSession')),
        row(tr('settings.files.autoSnapshot'), tr('settings.files.autoSnapshotHint'), step(() => settings.snapshotMinutes, clampSet('snapshotMinutes', 1, 1, 60), (v) => tr('settings.files.minutes', { n: fa(v) }))),
        row(tr('menu.file.recent'), null, el('span', { class: 'row-end' }, recentInfo,
          el('button', { class: 'set-select as-btn', onclick: () => { void clearRecent(); paintRecent(); } }, tr('settings.files.clearList'))))),
    ] },
    { id: 'keys', name: tr('settings.sec.keys'), icon: ICON.keyboard, color: '#6E6E78', body: () => [
      el('div', { class: 'keys-grid' }, KEY_LIST.map((col) => el('div', { class: 'grp' }, col.map(([l, k]) => el('div', { class: 'kr', 'data-s': tr(l) + ' ' + k }, el('span', {}, tr(l)), kbd(k)))))),
    ] },
    { id: 'ext', name: tr('settings.sec.ext'), icon: ICON.group, color: '#5B5BD6', body: () => [
      el('div', { class: 'lbl set-free plain' }, tr('settings.ext.note')),
      el('div', { class: 'grp ex-grid' }, EXTENSIONS.map((x) => extCard(x, sw))),
    ] },
    { id: 'icon', name: tr('settings.sec.icon'), icon: ICON.image, color: '#E0457B', body: () => [
      el('div', { class: 'lbl set-free' }, tr('settings.icon.note')), logoGrid,
    ] },
    { id: 'update', name: tr('settings.sec.update'), icon: ICON.download, color: '#0E9F8E', body: () => {
      const card = el('div', { class: 'grp up-card set-free' });
      const paint = () => {
        const logo = (LOGOS.find((l) => l.id === settings.logo) || LOGOS[0] || {}).url;
        const [tone, line] = updateStatusLine();
        const acts = el('div', { class: 'up-acts' });
        const b = (label, run, primary?) => acts.append(el('button', { class: 'hb' + (primary ? ' primary' : ''), onclick: run }, label));
        if (upd.status === 'available') { b(upd.manual ? tr('update.downloadPage') : tr('update.downloadInstall'), () => api.updateDownload(), true); b(tr('update.releaseNotes'), () => api.updateOpenPage('notes')); }
        else if (upd.status === 'downloaded') { b(tr('update.installRestart'), installUpdate, true); b(tr('update.releaseNotes'), () => api.updateOpenPage('notes')); }
        else if (upd.status === 'downloading') acts.append(el('span', { class: 'up-bar' }, el('i', { style: `width:${upd.percent || 0}%` })));
        else acts.append(el('button', { class: 'hb', disabled: upd.status === 'checking', onclick: () => api.updateCheck() }, upd.status === 'checking' ? tr('update.checking') : tr('update.checkAgain')));
        card.replaceChildren(
          logo ? el('img', { src: logo, alt: '' }) : null,
          el('div', { class: 'up-info' },
            el('b', {}, `Fedo ${faVer(upd.current || (appInfo && appInfo.version) || '')}`),
            el('span', { class: 'up-line ' + tone }, updReady() ? el('i', { class: 'dot' }) : null, line),
            upd.manual ? el('small', {}, tr('update.portableHint')) : null),
          acts);
      };
      paint();
      updListeners.add(paint);
      const auto = group(
        toggle('updateAuto', tr('update.autoCheck'), tr('update.autoCheckHint')),
        upd.manual ? null : toggle('updateDownload', tr('update.bgDownload'), tr('update.bgDownloadHint')),
        upd.manual ? null : toggle('updateInstallOnQuit', tr('update.installOnQuit'), tr('update.installOnQuitHint')));
      const link = (label, hint, text, which) => row(label, hint, el('button', { class: 'sv-link', onclick: () => api.updateOpenPage(which) }, text));
      return [card, label(tr('update.checkAndInstall')), auto, label('GitHub'), group(
        link(tr('update.allReleases'), null, tr('update.openInBrowser'), 'all'),
        link(tr('update.manualDownload'), tr('update.manualDownloadHint'), tr('update.downloadPage'), 'all')),
        el('p', { class: 'set-license set-free', dir: 'ltr' }, 'Licensed under ', el('b', {}, 'Doneshe'), ' technology.')];
    } },
  ];

  // --- shell ---
  const search = el('input', { type: 'text', placeholder: tr('settings.searchPlaceholder'), 'aria-label': tr('settings.searchPlaceholder'), spellcheck: 'false' });
  const nav = el('div', { class: 'set-nav' }, el('label', { class: 'set-search' }, el('span', { class: 'ic', html: ICON.search }), search));
  const content = el('div', { class: 'set-content' });
  const secEl = (sc) => el('section', { class: 'set-sec', 'data-title': sc.name }, el('h2', {}, sc.name), sc.body());
  const built = new Map(SECTIONS.map((sc) => [sc.id, secEl(sc)]));
  let current = SECTIONS.find((x) => x.id === section) ? section : 'look';
  // search hides rows (and whole sections) with a marker, so leaving the search restores only what it hid
  const unhideSearched = (sec: HTMLElement) => {
    for (const n of [sec, ...sec.querySelectorAll<HTMLElement>('[data-sh]')]) { n.hidden = false; delete n.dataset.sh; }
  };
  const show = (id) => {
    current = id; search.value = '';
    nav.querySelectorAll<HTMLElement>('.nv').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    const sec = built.get(id);
    content.replaceChildren(sec);
    unhideSearched(sec);
    content.scrollTop = 0;
    if (id === 'font') { paintPreview(); paintDefs(); }
  };
  for (const sc of SECTIONS) {
    nav.append(el('button', { class: 'nv', 'data-id': sc.id, title: sc.name, onclick: () => show(sc.id) },
      el('span', { class: 'sq', style: `background:${sc.color}`, html: sc.icon }), el('span', { class: 'nv-n' }, sc.name),
      sc.id === 'update' && updReady() ? el('span', { class: 'nv-dot', role: 'img', 'aria-label': tr('update.newReady') }) : null));
  }
  const hideS = (n, h) => { n.hidden = h; if (h) n.dataset.sh = '1'; else delete n.dataset.sh; };
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    if (!q) { show(current); return; }
    nav.querySelectorAll('.nv').forEach((b) => b.classList.remove('on'));
    let any = false;
    content.replaceChildren(...SECTIONS.map((sc) => {
      const node = built.get(sc.id);
      const whole = sc.name.toLowerCase().includes(q);
      let hit = whole;
      for (const r of node.querySelectorAll<HTMLElement>('[data-s]')) { const ok = whole || r.dataset.s.toLowerCase().includes(q); hideS(r, !ok); hit = hit || ok; }
      for (const g of node.querySelectorAll('.grp:not(.set-free)')) hideS(g, !g.querySelector('[data-s]:not([hidden])'));
      for (const f of node.querySelectorAll<HTMLElement>('.set-free')) hideS(f, !whole);
      for (const l of node.querySelectorAll<HTMLElement>('.lbl:not(.set-free)')) hideS(l, !l.nextElementSibling || l.nextElementSibling.hasAttribute('hidden'));
      hideS(node, !hit);
      any = any || hit;
      return node;
    }));
    if (!any) content.append(el('div', { class: 'set-none' }, tr('settings.noResults')));
    paintPreview();
  });
  const close = () => {
    ov.remove(); document.removeEventListener('keydown', onEsc, true); settingsOpen = null; updListeners.clear();
    for (const n of built.values()) unhideSearched(n);
  };
  const onEsc = (e) => { if (e.key === 'Escape' && !document.querySelector('.menu, .fd-mpop, .ex-sheet-wrap')) { e.preventDefault(); e.stopPropagation(); close(); } };
  const box = el('div', { class: 'modal set-modal', dir: langDir(), role: 'dialog', 'aria-label': tr('settings.title') }, nav,
    el('div', { class: 'set-main' }, el('button', { class: 'set-close', title: tr('common.close'), html: ICON.x, onclick: close }), content));
  const ov = el('div', { class: 'overlay' }, box);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', onEsc, true);
  document.body.append(ov);
  settingsOpen = show;
  show(current);
}

// ======================================================================
// main menu
// ======================================================================
function openMainMenu(anchor) {
  const r = anchor.getBoundingClientRect();
  const fontNow = (key) => (settings[key] && !FONTS.find((f) => f.id === settings[key]) ? [{ label: settings[key], checked: true, style: `font-family: '${settings[key]}'`, run: () => {} }] : []);
  anchor.classList.add('open');
  showMenu([
    { tiles: [
      { icon: ICON.plusSquare, label: tr('menu.file.newTab'), title: 'Ctrl+T', run: () => newTab() },
      { icon: ICON.folder, label: tr('common.open'), title: 'Ctrl+O', run: openDialog },
      { icon: ICON.save, label: tr('common.save'), title: 'Ctrl+S', run: () => save() },
      { icon: ICON.download, label: tr('menu.file.export'), title: tr('menu.file.exportTip'), run: () => save(active(), true) },
    ] },
    { icon: ICON.search, label: tr('menu.file.quickOpen'), key: 'Ctrl+P', run: openQuickOpen },
    telegramConnected() ? { icon: CLOUD_ICON, label: tr('telegram.open.menu'), run: openFromTelegram } : null,
    { icon: ICON.folder, label: tr('menu.file.openFolder'), key: 'Ctrl+Shift+O', run: () => openFolder() },
    { icon: ICON.save, label: tr('menu.file.saveAsDots'), key: 'Ctrl+Shift+S', run: () => save(active(), true) },
    { icon: ICON.copy, label: tr('common.saveAll'), key: 'Ctrl+Alt+S', run: saveAll },
    { icon: ICON.window, label: tr('menu.file.newWindow'), key: 'Ctrl+N', run: () => api.newWindow() },
    'sep',
    { icon: ICON.sidebar, label: tr('sidebar.outline'), key: 'Ctrl+Shift+1', switch: outlineShown, run: () => setSidePart('sideOutline', !outlineShown()) },
    { icon: ICON.folder, label: tr('sidebar.filesRecent'), key: 'Ctrl+Shift+3', switch: filesShown, run: () => setSidePart('sideFiles', !filesShown()) },
    vtabsSwitch(),
    { icon: ICON.code, label: tr('status.sourceCode'), key: 'Ctrl+/', switch: () => !!(active() && active().mode === 'source'), run: toggleSource },
    'sep',
    { icon: ICON.palette, label: tr('settings.sec.look'), sub: [
      { header: tr('settings.look.theme') },
      ...THEMES.map((th) => ({ label: th.name, checked: settings.theme === th.id, run: () => updateSettings({ theme: th.id }) })),
      ...customThemes.map((th) => ({ label: th.name, checked: settings.theme === th.id, run: () => updateSettings({ theme: th.id }) })),
      ...MORE_THEMES.filter((th) => th.id === settings.theme).map((th) => ({ label: th.name, checked: true, run: () => {} })),
      'sep',
      { label: tr('menu.look.moreThemes'), run: () => openThemeGallery() },
      'sep',
      { label: tr('settings.font.fa'), sub: [...fontItems('textFont'), ...fontNow('textFont')] },
      { label: tr('settings.font.en'), sub: [{ id: '', name: DEFAULT_EN_FONT }, { id: 'Vazirmatn', name: 'Vazirmatn' }].map((f) => ({ label: f.name, checked: (settings.textFontEn || '') === f.id, style: `font-family: '${f.id || DEFAULT_EN_FONT}'`, run: () => updateSettings({ textFontEn: f.id }) })).concat(fontNow('textFontEn')) },
      { label: tr('settings.font.headings'), sub: [{ label: tr('font.sameAsText'), checked: !settings.headFont, run: () => updateSettings({ headFont: '' }) }, ...fontItems('headFont').slice(1), ...fontNow('headFont')] },
      { label: tr('settings.font.ui'), sub: [...fontItems('uiFont'), ...fontNow('uiFont')] },
      'sep',
      { label: tr('menu.look.windowsFonts'), run: () => openSettings('font') },
      { label: tr('menu.look.appIcon'), run: () => openSettings('icon') },
    ] },
    { icon: ICON.settings, label: tr('settings.title'), key: 'Ctrl+,', run: () => openSettings() },
    { icon: ICON.keyboard, label: tr('menu.shortcuts'), run: showShortcuts },
    { icon: ICON.download, label: tr('settings.sec.update'), badge: updReady() ? tr('update.versionReadyBadge', { v: faVer(upd.version) }) : null, run: () => openSettings('update') },
  ], r.right, r.bottom + 8, () => anchor.classList.remove('open'), true);
}

const showShortcuts = () => openSettings('keys');

// ======================================================================
// find / replace: a floating card in its document's top corner (#51)
// ======================================================================
type FindScope = 'doc' | 'all';
const findOpts = { matchCase: false, wholeWord: false };
let findScope: FindScope = 'doc';
let findOwner: Tab | null = null;
const NARROW_FIND = 470;
const findQ = () => $<HTMLInputElement>('#find-q');
const findR = () => $<HTMLInputElement>('#find-r');
function engineFor(t: Tab | null | undefined) {
  if (!t) return null;
  return t.mode === 'source' && t.cm ? cmEngine(t.cm) : pmEngine(getView(t.crepe));
}
function findOpen() { return !$('#findbar').hidden; }
const findIsNarrow = () => { const sh = $('#findbar').closest('#sheet, #sheet2'); return !!sh && sh.clientWidth < NARROW_FIND; };

function buildFindCard() {
  const btn = (id: string, icon: string, title: string, run: () => void, extra = {}) =>
    el('button', { class: 'fb-btn', id, type: 'button', title, 'aria-label': title, html: icon, onclick: run, ...extra });
  const field = el('label', { class: 'fld', id: 'find-fld' },
    el('span', { class: 'ic', html: ICON.search }),
    el('input', { id: 'find-q', placeholder: tr('find.placeholder'), 'aria-label': tr('find.labelFind'), dir: 'auto', spellcheck: 'false' }),
    el('span', { class: 'count', id: 'find-count', 'aria-live': 'polite' }),
    el('button', { class: 'fb-opt', id: 'find-case', type: 'button', dir: 'ltr', title: tr('find.matchCase'), 'aria-pressed': 'false', onclick: () => toggleFindOpt('matchCase') }, 'Aa'));
  // «next» sits before «previous», so in Persian it is the one on the right
  const nav = (sfx: string) => [
    btn(`find-next${sfx}`, ICON.chevDown, tr('find.next'), () => findStep(1)),
    btn(`find-prev${sfx}`, ICON.chevUp, tr('find.prev'), () => findStep(-1)),
  ];
  const more = (id: string) => btn(id, DOTS_ICON, tr('find.more'), () => openFindMore($(`#${id}`)), { 'aria-haspopup': 'menu' });
  const pill = el('div', { class: 'fc-pill' }, field, ...nav(''),
    el('button', { class: 'fb-text', id: 'find-rep-toggle', type: 'button', title: tr('find.replaceToggle'), 'aria-expanded': 'false', onclick: () => setFindReplace(true) },
      el('span', { class: 'ic', html: ICON.swap }), el('span', { class: 'lb' }, tr('find.replaceToggle'))),
    more('find-more'), btn('find-close', ICON.x, tr('find.close'), closeFind));
  const row = (label: string, ...kids: (HTMLElement | null)[]) => el('div', { class: 'fc-row' }, el('span', { class: 'fc-lb' }, label), ...kids);
  const panel = el('div', { class: 'fc-panel' },
    el('div', { class: 'fc-head' }, el('b', {}, tr('find.panelTitle')), more('find-more2'), btn('find-close2', ICON.x, tr('find.close'), closeFind)),
    row(tr('find.labelFind'), el('div', { class: 'fc-slot', id: 'find-slot' })),
    row(tr('find.labelReplace'), el('label', { class: 'fld' },
      el('span', { class: 'ic', html: ICON.swap }),
      el('input', { id: 'find-r', placeholder: tr('find.replacePlaceholder'), 'aria-label': tr('find.labelReplace'), dir: 'auto', spellcheck: 'false' }))),
    row(tr('find.labelScope'), el('button', { class: 'fc-dd', id: 'find-scope-dd', type: 'button', 'aria-haspopup': 'menu', onclick: () => openScopeMenu($('#find-scope-dd')) },
      el('span', { id: 'find-scope-l' }, tr('find.scopeDoc')), el('span', { class: 'ic', html: ICON.chevDown }))),
    el('div', { class: 'fc-acts' }, ...nav('2'), el('span', { class: 'grow' }),
      btn('find-presets', ICON.wand, tr('find.presets'), () => openPresetMenu($('#find-presets')), { 'aria-haspopup': 'menu' }),
      el('button', { class: 'fb-sec', type: 'button', title: tr('find.replaceAllTip'), onclick: replaceAllText }, tr('find.replaceAllBtn')),
      el('button', { class: 'fb-pri', type: 'button', title: tr('find.replaceOneTip'), onclick: replaceOne }, tr('find.replace'))));
  const other = el('button', { class: 'fc-other', id: 'find-other', type: 'button', hidden: true, onclick: () => setFindScope('all') });
  const card = el('div', { id: 'findbar', class: 'fcard', hidden: true, dir: langDir(), role: 'search' }, pill, panel, other);
  // a dimmed card (its document is not the one being edited) wakes its document on click
  card.addEventListener('pointerdown', () => { if (card.classList.contains('idle') && findOwner) activateTab(findOwner.id, { keepFocus: true }); });
  return card;
}

function setFindReplace(on: boolean) {
  const bar = $('#findbar');
  const t = findOwner || active();
  if (on && t && t.locked) { showLockedToast(); return; }
  bar.classList.toggle('rep', on);
  $('#find-rep-toggle').setAttribute('aria-expanded', String(on));
  const fld = $('#find-fld');
  if (on) $('#find-slot').append(fld); else $('#findbar .fc-pill').prepend(fld);
  (on ? findR() : findQ()).focus();
}
function setFindScope(scope: FindScope) {
  findScope = scope;
  $('#find-scope-l').textContent = tr(scope === 'all' ? 'find.scopeAll' : 'find.scopeDoc');
  runFind();
  refocusFind();
}
/** After a menu choice, typing goes back into the card's field. */
function refocusFind() {
  (($('#findbar').classList.contains('rep') ? findR() : findQ())).focus();
}
function scopeItems() {
  return [
    { header: tr('find.labelScope') },
    { label: tr('find.scopeDoc'), checked: findScope === 'doc', run: () => setFindScope('doc') },
    { label: tr('find.scopeAll'), title: tr('find.scopeAllTip'), checked: findScope === 'all', run: () => setFindScope('all') },
  ];
}
function menuAt(anchor: HTMLElement, items: unknown[]) {
  const r = anchor.getBoundingClientRect();
  anchor.classList.add('on');
  showMenu(items, langDir() === 'rtl' ? r.right : r.left, r.bottom + 6, () => anchor.classList.remove('on'));
}
function openScopeMenu(anchor: HTMLElement) { menuAt(anchor, scopeItems()); }
function openFindMore(anchor: HTMLElement) {
  menuAt(anchor, [
    ...scopeItems(),
    'sep',
    findIsNarrow() ? { label: tr('find.matchCase'), checked: findOpts.matchCase, run: () => toggleFindOpt('matchCase') } : null,
    { label: tr('find.wholeWordTip'), checked: findOpts.wholeWord, run: () => toggleFindOpt('wholeWord') },
    { label: tr('find.presets'), sub: presetItems() },
  ].filter(Boolean));
}
function toggleFindOpt(k: keyof typeof findOpts) {
  findOpts[k] = !findOpts[k];
  const b = $('#find-case');
  b.classList.toggle('on', findOpts.matchCase); b.setAttribute('aria-pressed', String(findOpts.matchCase));
  runFind();
  refocusFind();
}

/** Puts the card in its document's sheet; it is dimmed while another document is being edited. */
function placeFindCard() {
  const bar = $('#findbar');
  if (!bar || bar.hidden) return;
  const t = active();
  if (!findOwner || !tabs.includes(findOwner)) findOwner = t || null;
  const sheet = findOwner?.pane.closest('#sheet, #sheet2') || $('#sheet');
  if (bar.parentNode !== sheet) sheet.append(bar);
  bar.classList.toggle('idle', !!t && findOwner !== t);
}
/** Called when another tab becomes active while the card is open. */
function findFollowTab() {
  const t = active();
  if (!t) return;
  const ownerShown = !!findOwner && findOwner !== t && splitOn() && findOwner.pane.classList.contains('shown');
  if (ownerShown && findScope === 'doc') { placeFindCard(); return; }
  findOwner = t;
  placeFindCard();
  runFind();
}

function openFind(withReplace = false) {
  const t = active();
  const bar = $('#findbar');
  const wasOpen = !bar.hidden;
  bar.hidden = false;
  if (!wasOpen) { findScope = 'doc'; $('#find-scope-l').textContent = tr('find.scopeDoc'); }
  $('#btn-find').classList.add('open');
  findOwner = t || null;
  placeFindCard();
  $('#find-rep-toggle').hidden = !!t?.locked;
  const q = findQ();
  let sel = '';
  if (t && t.mode === 'source' && t.cm) sel = sourceSelectionText(t.cm.state);
  else if (t) { sel = selectedTextOf(getView(t.crepe).state, ' ', ''); }
  if (sel && sel.length < 100 && !sel.includes('\n')) q.value = sel;
  if (withReplace && !t?.locked) setFindReplace(true);
  else { if (bar.classList.contains('rep') && !withReplace && !wasOpen) setFindReplace(false); q.focus(); q.select(); }
  runFind();
}
function closeFind() {
  const bar = $('#findbar');
  bar.hidden = true;
  if (bar.classList.contains('rep')) setFindReplace(false);
  $('#btn-find').classList.remove('open');
  for (const t of tabs) { try { engineFor(t).clear(); } catch {} }
  findScope = 'doc';
  $('#find-count').textContent = '';
  paintFindBadges();
  const t = findOwner || active();
  findOwner = null;
  if (t) focusEditor(t);
}

const searchedTabs = () => (findScope === 'all' ? tabs : findOwner ? [findOwner] : []);
const countOf = (t: Tab) => { try { return engineFor(t).info().count; } catch { return 0; } };
function countInText(text: string, regex: RegExp) {
  return (text.match(new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g')) || []).length;
}
function updateFindCount() {
  const owner = findOwner || active();
  const q = findQ().value;
  const box = $('#find-count'), fld = $('#find-fld'), other = $('#find-other');
  other.hidden = true;
  let total = 0, pos = 0, capped = false;
  if (owner && q) {
    const info = engineFor(owner).info();
    capped = info.capped;
    if (findScope === 'all') {
      const counts = tabs.map(countOf);
      total = counts.reduce((a, b) => a + b, 0);
      pos = overallPosition(counts, tabs.indexOf(owner), info.current);
    } else { total = info.count; pos = info.current + 1; }
  }
  box.textContent = !q ? '' : total ? (pos ? tr('find.countShort', { cur: fa(pos), total: fa(total), cap: capped ? '+' : '' }) : fa(total)) : tr('find.nothingFound');
  box.classList.toggle('none', !!q && !total);
  fld.classList.toggle('bad', !!q && !total);
  document.querySelectorAll('#findbar [id^="find-next"], #findbar [id^="find-prev"]').forEach((b) => b.classList.toggle('dis', !total));
  // nothing here but the same words are in other open documents: offer to look there
  const regex = q && !total && findScope === 'doc' ? buildRegex({ text: q, ...findOpts }) : null;
  if (regex) {
    const n = tabs.filter((t) => t !== owner).reduce((a, t) => a + countInText(t.md || '', regex), 0);
    if (n) { other.hidden = false; other.textContent = tr('find.otherDocs', { n: fa(n) }); }
  }
  paintFindBadges();
}
/** In «all open documents», each tab shows how many matches it has. */
function paintFindBadges() {
  document.querySelectorAll('.tab .find-bd').forEach((n) => n.remove());
  if (!findOpen() || findScope !== 'all' || !findQ().value) return;
  for (const t of tabs) {
    const n = countOf(t);
    if (!n) continue;
    document.querySelectorAll(`#tabs .tab[data-id="${t.id}"] .t-title, #vtabs-list .tab[data-id="${t.id}"] .t-title`)
      .forEach((title) => title.after(el('span', { class: 'find-bd' }, fa(n))));
  }
}
function runFind() {
  const t = active();
  if (!t || !findOpen()) return;
  if (!findOwner || !tabs.includes(findOwner)) findOwner = t;
  const regex = buildRegex({ text: findQ().value, ...findOpts });
  const searched = new Set(searchedTabs());
  for (const x of tabs) {
    try {
      const e = engineFor(x);
      if (regex && searched.has(x)) e.setQuery(regex, x === findOwner); else e.clear();
    } catch {}
  }
  updateFindCount();
}
function findStep(dir: 1 | -1) {
  const owner = findOwner || active();
  const e = engineFor(owner);
  if (!e) return;
  if (!e.info().count && findScope === 'doc') runFind();
  const { count, current } = e.info();
  if (findScope === 'all' && stepLeavesDoc(count, current, dir)) {
    const counts = tabs.map(countOf);
    const next = nextDocWithMatches(counts, tabs.indexOf(owner), dir);
    if (next != null) {
      const t = tabs[next];
      findOwner = t;
      activateTab(t.id, { keepFocus: true });
      engineFor(t).goTo(dir > 0 ? 0 : -1);
      updateFindCount();
      return;
    }
  }
  e.step(dir);
  updateFindCount();
}
function guardLocked() {
  const t = findOwner || active();
  if (t && t.locked) { showLockedToast(); return true; }
  return false;
}
function replaceOne() {
  if (guardLocked()) return;
  const e = engineFor(findOwner || active());
  if (!e) return;
  if (!e.info().count) { runFind(); if (!e.info().count) return; }
  if (e.info().current < 0) { e.step(1); updateFindCount(); return; }
  e.replaceCurrent(findR().value);
  updateFindCount();
}
const nameList = (list: Tab[]) => list.map((t) => tr('common.quote', { text: tabTitle(t) })).join(langDir() === 'rtl' ? '، ' : ', ');
async function replaceAllText() {
  const q = findQ().value;
  if (!q) return;
  runFind();
  const r = findR().value;
  const withHits = searchedTabs().filter((t) => countOf(t) > 0);
  if (!withHits.length) { toast(tr('find.nothingFound')); return; }
  if (findScope === 'doc' || withHits.length === 1) {
    if (guardLocked()) return;
    const e = engineFor(withHits[0]);
    const n = e.info().count;
    const ok = await modal({
      title: tr('find.foundN', { n: fa(n) }),
      text: r ? tr('find.replaceAllConfirm', { q, r }) : tr('find.deleteAllConfirm', { q }),
      buttons: [{ label: tr('common.cancel'), value: false }, { label: r ? tr('find.replaceAllBtn') : tr('find.deleteAllBtn'), value: true, primary: true }],
    });
    if (!ok) return;
    const done = e.replaceAll(r);
    updateFindCount();
    // the toast offers Ctrl+Z, and undo only works with the editor focused
    focusEditor(withHits[0]);
    toast(tr('find.replacedToast', { n: fa(done), key: 'Ctrl+Z' }), 4000);
    return;
  }
  const open = withHits.filter((t) => !t.locked), locked = withHits.filter((t) => t.locked);
  if (!open.length) { showLockedToast(); return; }
  const n = open.reduce((a, t) => a + countOf(t), 0);
  const text = [
    r ? tr('find.replaceAllDocsText', { q, r, names: nameList(open) }) : tr('find.deleteAllDocsText', { q, names: nameList(open) }),
    locked.length ? tr('find.lockedSkipped', { names: nameList(locked) }) : '',
    tr('find.undoPerDoc', { key: 'Ctrl+Z' }),
  ].filter(Boolean).join(' ');
  const ok = await modal({
    title: tr('find.replaceAllDocsTitle', { n: fa(n), d: fa(open.length) }),
    text,
    buttons: [{ label: tr('common.cancel'), value: false }, { label: r ? tr('find.replaceAllBtn') : tr('find.deleteAllBtn'), value: true, primary: true }],
  });
  if (!ok) return;
  let done = 0;
  for (const t of open) done += engineFor(t).replaceAll(r);
  updateFindCount();
  focusEditor(findOwner || active());
  toast(tr('find.replacedDocsToast', { n: fa(done), d: fa(open.length), key: 'Ctrl+Z' }), 5000);
}
// each ready-made action shows how many places it would touch, before anything is applied
function presetCount(t: Tab, p) {
  try {
    if (p.find) { const re = buildRegex({ text: p.find }); return re ? countInText(t.md, re) : 0; }
    if (t.mode === 'source') return null;
    return pmCollectEdits(getView(t.crepe), p.rule).length;
  } catch { return null; }
}
/** Tabs a preset works on: the current document, or every open one that isn't in safe mode. */
const presetTabs = () => (findScope === 'all' ? tabs.filter((t) => !t.locked) : [findOwner || active()].filter(Boolean));
function presetItems() {
  const list = presetTabs();
  return [
    { header: tr('find.presetsHeader') },
    ...PRESETS.map((p) => {
      const counts = list.map((t) => presetCount(t, p));
      const n = counts.every((c) => c == null) ? null : counts.reduce((a, c) => a + (c || 0), 0);
      return { label: p.label, count: n == null ? null : n ? tr('find.nItems', { n: fa(n) }) : tr('find.notInText'), disabled: n === 0, run: () => runPreset(p) };
    }),
    { note: findScope === 'all' ? tr('find.presetsScopeNote') : tr('find.presetsNote') },
  ];
}
function openPresetMenu(anchor: HTMLElement) { menuAt(anchor, presetItems()); }
async function runPreset(p) {
  const list = presetTabs();
  if (!list.length) return;
  if (p.find) {
    findQ().value = p.find;
    runFind();
    const n = searchedTabs().reduce((a, t) => a + countOf(t), 0);
    toast(n ? tr('find.foundNamed', { n: fa(n), name: p.name || p.find }) : tr('find.notFoundNamed', { name: p.name || p.find }));
    return;
  }
  if (findScope === 'doc' && guardLocked()) return;
  const owner = findOwner || active();
  if (findScope === 'doc' && owner.mode === 'source') { setMode(owner, 'wysiwyg'); toast(tr('find.switchedToLive')); }
  const jobs = list.filter((t) => t.mode !== 'source').map((t) => ({ t, edits: pmCollectEdits(getView(t.crepe), p.rule) })).filter((j) => j.edits.length);
  const n = jobs.reduce((a, j) => a + j.edits.length, 0);
  if (!n) { toast(tr('find.presetNone')); return; }
  const ok = await modal({
    title: tr('find.foundN', { n: fa(n) }),
    text: tr('find.presetConfirm', { label: p.label, sample: p.sample }),
    buttons: [{ label: tr('common.cancel'), value: false }, { label: tr('find.applyAll'), value: true, primary: true }],
  });
  if (!ok) return;
  for (const j of jobs) pmApplyEdits(getView(j.t.crepe), j.edits);
  runFind();
  focusEditor(owner);
  toast(tr('find.fixedToast', { n: fa(n), key: 'Ctrl+Z' }), 4000);
}
function setupFindInputs() {
  const q = findQ();
  const r = findR();
  let timer = null;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runFind, 120); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); }
  });
  r.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if ((e.ctrlKey || e.metaKey) && e.altKey) replaceAllText(); else replaceOne(); }
  });
}

// ======================================================================
// zoom, text size, quick open
// ======================================================================
const fa2 = (v) => new Intl.NumberFormat(langLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
function setZoom(z) {
  z = Math.min(3, Math.max(0.5, Math.round(z * 100) / 100));
  const t = active();
  // keep the same part of the document on screen while zooming
  const ratio = t ? t.pane.scrollTop / Math.max(1, t.pane.scrollHeight) : 0;
  updateSettings({ zoom: z });
  if (t) t.pane.scrollTop = ratio * t.pane.scrollHeight;
}
function zoomBy(dir) {
  const cur = settings.zoom || 1;
  const next = dir > 0 ? ZOOMS.find((z) => z > cur + 0.001) : [...ZOOMS].reverse().find((z) => z < cur - 0.001);
  if (next) setZoom(next);
}
document.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey) || !closestFrom(e.target, '#editors')) return;
  e.preventDefault();
  zoomBy(e.deltaY < 0 ? 1 : -1);
}, { passive: false });

const RESET_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/></svg>';
let popover = null;
function closePopover() { if (popover) { popover.el.remove(); popover = null; } }
function openPopover(id, anchor, build) {
  if (popover && popover.id === id) { closePopover(); return; }
  closePopover();
  const node = el('div', { class: 'size-panel', dir: langDir() });
  build(node);
  document.body.append(node);
  const r = anchor.getBoundingClientRect();
  const w = node.getBoundingClientRect();
  node.style.left = Math.max(12, Math.min(r.right - w.width, innerWidth - w.width - 12)) + 'px';
  node.style.top = r.top - w.height - 8 + 'px';
  popover = { id, el: node };
  setTimeout(() => document.addEventListener('mousedown', function h(e) {
    if (popover && popover.el === node && !isInside(node, e.target) && !isInside(anchor, e.target)) closePopover();
    if (!popover || popover.el !== node) document.removeEventListener('mousedown', h, true);
  }, true), 0);
}
const stepper = (label, get, change, fmt) => {
  const val = el('span', { class: 'sp-val' });
  const show = () => { val.textContent = fmt(get()); };
  show();
  return el('div', { class: 'sp-row' }, el('span', { class: 'sp-label' }, label),
    el('span', { class: 'sp-step' },
      ...plusValMinus(el('button', { class: 'sp-btn', title: tr('common.more'), html: ICON.plus, onclick: () => { change(1); show(); } }), val,
        el('button', { class: 'sp-btn', title: tr('common.less'), html: ICON.minus, onclick: () => { change(-1); show(); } }))));
};
const resetButton = (run, text?) => el('button', { class: 'btn sp-reset', onclick: run, html: `${RESET_ICON}<span>${text || tr('common.resetDefault')}</span>` });

function openSizePanel(anchor) {
  openPopover('size', anchor, (node) => {
    const num = (key, step, min, max) => (d) => updateSettings({ [key]: Math.round(Math.min(max, Math.max(min, settings[key] + d * step)) * 100) / 100 });
    node.append(
      stepper(tr('settings.font.textSize'), () => settings.fontSize, num('fontSize', 1, 12, 32), (v) => fa(v)),
      stepper(tr('settings.font.lineHeight'), () => settings.lineHeight, num('lineHeight', 0.05, 1.2, 3), (v) => fa2(v)),
      stepper(tr('settings.font.pageWidth'), () => settings.pageWidth, num('pageWidth', 40, 560, 1600), (v) => fa(v)),
      el('div', { class: 'sp-foot' },
        el('button', { class: 'btn sp-reset', title: tr('popover.saveAsDefaultTip'), onclick: () => {
          updateSettings({ userDefaults: Object.fromEntries(DOC_KEYS.map((k) => [k, settings[k]])) });
          closePopover(); toast(tr('toast.defaultSaved'), 'ok');
        } }, tr('popover.saveAsDefault')),
        resetButton(() => { updateSettings(docDefaults()); closePopover(); }, settings.userDefaults ? tr('popover.resetToMine') : null)));
  });
}
function openZoomPanel(anchor) {
  openPopover('zoom', anchor, (node) => {
    const presets = el('div', { class: 'zoom-presets' }, [0.75, 1, 1.25, 1.5, 2].map((z) =>
      el('button', { class: 'zp' + (Math.abs((settings.zoom || 1) - z) < 0.001 ? ' on' : ''), onclick: () => { setZoom(z); closePopover(); } }, tr('status.percent', { n: fa(z * 100) }))));
    node.append(
      stepper(tr('status.zoom'), () => settings.zoom || 1, (d) => zoomBy(d), (v) => tr('status.percent', { n: fa(Math.round(v * 100)) })),
      presets,
      el('div', { class: 'sp-foot' }, resetButton(() => { setZoom(1); closePopover(); })));
  });
}

// ---------- Telegram: the card over the status bar ----------
let repaintSyncCard = null;
function openTelegramSettings() {
  closePopover();
  void openSettings('ext').then(() => {
    const x = EXTENSIONS.find((e) => e.key === 'extTelegram');
    const card = [...document.querySelectorAll<HTMLElement>('.set-modal .ex-card')].find((c) => c.dataset.s.startsWith(x.name));
    card?.querySelector<HTMLElement>('.ex-more')?.click();
  });
}
function openFromTelegram() {
  closePopover();
  void openTelegramList({
    tabFor: (doc) => tabs.find((t) => samePath(t.path, doc.path) || t.telegramId === doc.id),
    show: (t) => activateTab(t.id),
    openFile: (p) => { void openPath(p); },
    openFetched: (doc, content, light) => { void openFetched(doc, content, light); },
    closed: () => { const t = active(); if (t) focusEditor(t); },
  });
}
/** a document whose only copy is in Telegram: it stays linked to its message, and is saved here like a new one */
async function openFetched(doc: TelegramDoc, content: string, light: boolean) {
  const left = (await shelvedDocs()).find((x) => x.telegramId === doc.id);
  if (left) { await unshelve(left.id); return; }
  const cur = active();
  const reuse = cur && !cur.path && !cur.dirty && !cur.telegramId && !cur.md.trim() ? cur : null;
  const t = await newTab({ content, title: nameOnly(doc.name) });
  linkToTelegram(t, doc.id, true, light);
  void loadMarks(t);
  saveTabMeta(t);
  scheduleDraft(t);
  if (reuse) await closeTab(reuse);
}
function linkToTelegram(t: Tab, id: string, fetched: boolean, light = false) {
  t.telegramId = id;
  t.fromTelegram = fetched;
  t.lightImages = light;
  if (fetched && !keptInTelegram(t)) t.pane.prepend(fetchedNote(() => { void save(t, true); }, light));
  renderTabs();
}
const paintTabMarks = () => paintSyncMarks((id) => { const t = tabById(id); return t ? syncMark(t, id === activeId, openTabSyncCard) : null; });
/** the card of one document, under the mark on its tab */
function openTabSyncCard(anchor: HTMLElement, t: Tab) {
  repaintSyncCard = null;
  openPopover(`telegram-${t.id}`, anchor, (node) => {
    const below = (anchor.closest('.tab') ?? anchor).getBoundingClientRect().bottom + 8;
    const paint = buildSyncCard(node, t, { openSettings: openTelegramSettings });
    repaintSyncCard = () => { if (node.isConnected) paint(); else repaintSyncCard = null; };
    requestAnimationFrame(() => { node.style.top = `${Math.max(12, Math.min(below, innerHeight - node.offsetHeight - 12))}px`; });
  });
}
function openSyncCard(anchor) {
  repaintSyncCard = null;
  openPopover('telegram', anchor, (node) => {
    // it grows and shrinks while it is open: keep its lower edge on the status bar
    node.style.bottom = `${innerHeight - anchor.getBoundingClientRect().top + 8}px`;
    const paint = buildSyncCard(node, active(), { openSettings: openTelegramSettings, openList: openFromTelegram });
    repaintSyncCard = () => { if (node.isConnected) paint(); else repaintSyncCard = null; };
    requestAnimationFrame(() => { node.style.top = 'auto'; });
  });
}
function onTelegramState() {
  paintSyncChip($('#st-telegram'));
  paintTabMarks();
  markCrowding();
  repaintSyncCard?.();
}

/** file name with the letters that matched the query emphasised */
function markMatch(name, q) {
  const out = el('span', { class: 'qn', dir: bidi(name) });
  if (!q) { out.textContent = markedName(name); return out; }
  const low = name.toLowerCase();
  const at = low.indexOf(q);
  if (at >= 0) { out.append(name.slice(0, at), el('b', {}, name.slice(at, at + q.length)), name.slice(at + q.length)); isolatePhrases(out); return out; }
  let ti = 0;
  for (const ch of q) {
    const k = low.indexOf(ch, ti);
    if (k < 0) break;
    out.append(name.slice(ti, k), el('b', {}, name[k]));
    ti = k + 1;
  }
  out.append(name.slice(ti));
  isolatePhrases(out);
  return out;
}
async function openQuickOpen() {
  if (document.querySelector('.qo-overlay')) return;
  interface QuickItem { name: string; sub: string; group: number; path?: string; tabId?: TabId; left?: Shelved }
  const items = new Map<string, QuickItem>();
  const add = (p: string, group: number, extra: Partial<QuickItem> = {}) => { if (p && !items.has(posKey(p))) items.set(posKey(p), { name: basename(p), sub: dirname(p), path: p, group, ...extra }); };
  for (const t of tabs) {
    if (t.path) add(t.path, 0, { tabId: t.id });
    else if (t.md.trim()) items.set(`tab ${t.id}`, { name: t.title || nameOnly(fileNameOf(t)), sub: tr(livesInTelegram(t) ? 'telegram.open.onlyThere' : 'status.unsaved'), group: 0, tabId: t.id });
  }
  for (const r of await recentRows()) {
    if (r.path) add(r.path, 1, { left: r.left });
    else items.set(r.left.id, { name: r.left.name, sub: whereKept(r.left), group: 1, left: r.left });
  }
  if (settings.folder) {
    if (!treeCache) treeCache = await api.tree(settings.folder);
    const walk = (nodes) => nodes.forEach((n) => (n.type === 'dir' ? walk(n.children) : add(n.path, 2)));
    walk(treeCache);
  }
  const GROUPS = [tr('qo.openTabs'), tr('sidebar.recent'), tr('qo.inOpenFolder')];
  let all = [...items.values()];
  let sel = 0;
  let shown: QuickItem[] = [];
  const input = el('input', { type: 'text', placeholder: tr('qo.placeholder'), 'aria-label': tr('save.fileName'), dir: 'auto', spellcheck: 'false' });
  const list = el('div', { class: 'qo-list' });
  const total = el('span', {});
  const hint = (keys, text) => el('span', { class: 'qo-hint' }, el('span', { class: 'kb', dir: 'ltr' }, keys.map((k) => el('kbd', {}, k))), text);
  const ov = el('div', { class: 'overlay qo-overlay' }, el('div', { class: 'qo', dir: langDir(), role: 'dialog', 'aria-label': tr('menu.file.quickOpen') },
    el('label', { class: 'qo-head' }, el('span', { class: 'ic', html: ICON.search }), input, kbd('Esc')),
    list,
    el('div', { class: 'qo-foot' }, hint(['↑', '↓'], tr('qo.move')), hint(['Enter'], tr('common.open')), el('span', { class: 'grow' }), total)));
  // Escape closes it even if the focus has slipped back to the editor
  const onEsc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  const close = () => { ov.remove(); document.removeEventListener('keydown', onEsc, true); const t = active(); if (t) focusEditor(t); };
  const pick = (i) => { const it = shown[i]; close(); if (!it) return; if (it.tabId && tabs.some((t) => t.id === it.tabId)) activateTab(it.tabId); else if (it.path) openPath(it.path); else unshelve(it.left.id); };
  const drop = (it: QuickItem) => { void dropShelved(it.left); if (it.path) delete it.left; else all = all.filter((x) => x !== it); render(); };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    shown = all.map((it) => ({ it, s: fuzzyScore(q, it.name) || (it.path ? fuzzyScore(q, it.path) * 0.5 : 0) }))
      .filter(({ s }) => s > 0).sort((a, b) => a.it.group - b.it.group || (q ? b.s - a.s : 0)).slice(0, 50).map(({ it }) => it);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.innerHTML = '';
    total.textContent = shown.length ? tr('emoji.results', { count: fa(shown.length) }) : '';
    if (!shown.length) list.append(el('div', { class: 'qo-empty' }, all.length ? tr('qo.notFound') : tr('qo.empty')));
    let group = -1;
    shown.forEach((it, i) => {
      if (it.group !== group) { group = it.group; list.append(el('div', { class: 'qo-hd' }, GROUPS[group])); }
      const row = el('div', { class: 'qo-item' + (i === sel ? ' sel' : ''), role: 'option', 'aria-selected': String(i === sel) },
        el('span', { class: 'ic', html: ICON.file }),
        el('span', { class: 'nm' }, markMatch(it.name, q), el('small', { class: it.path ? '' : 'unsaved-own' }, it.path ? markedPath(it.sub) : it.sub)),
        it.left ? el('span', { class: 'unsaved-side' }, dropButton(it.left, () => drop(it)), unsavedChip()) : null,
        it.tabId ? el('span', { class: 'qo-kind' }, tr('qo.goToTab')) : null);
      row.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
      list.append(row);
    });
    const cur = list.querySelector('.sel');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (ov.isConnected) input.focus(); }, 0));
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', onEsc, true);
  document.body.append(ov);
  render();
  input.focus();
}

// hold Ctrl to see that links are clickable
window.addEventListener('keydown', (e) => { if (e.key === 'Control' || e.key === 'Meta') document.body.classList.add('ctrl-down'); });
window.addEventListener('keyup', (e) => { if (e.key === 'Control' || e.key === 'Meta') document.body.classList.remove('ctrl-down'); });
window.addEventListener('blur', () => document.body.classList.remove('ctrl-down'));

// ======================================================================
// safe mode (read-only lock), spellcheck
// ======================================================================
function setLocked(t, on, silent = false) {
  t.locked = !!on;
  if (!t.locked) closeSafeBar();
  try { t.crepe.setReadonly(t.locked); } catch {}
  syncLockView(t);
  t.pane.classList.toggle('locked', t.locked);
  if (t.path) {
    const k = posKey(t.path);
    const list = settings.locked.filter((x) => x !== k);
    if (t.locked) list.push(k);
    settings.locked = list.slice(-500);
    persistSettings();
  }
  renderTabs();
  if (t.id === activeId) { updateStatus(); if (outlineShown()) renderOutline(); }
  if (!silent) toast(t.locked ? tr('safeMode.turnedOnToast') : tr('safeMode.turnedOffToast'));
  if (!t.locked && t.id === activeId) focusEditor(t);
}
let lockToastAt = 0;
function showLockedToast() {
  if (Date.now() - lockToastAt < 1800) return;
  lockToastAt = Date.now();
  toast(tr('safeMode.blockedToast'), 4000, { label: tr('safeMode.turnOff'), run: () => { const t = active(); if (t) setLocked(t, false); } });
}
/** keep the source editor read-only while safe mode is on */
function syncLockView(t: Tab): void {
  if (!t.cm) return;
  t.cm.dispatch({ effects: readOnlyComp.reconfigure(CMState.readOnly.of(!!t.locked)) });
}
interface NavHeading { text: string; dom?: unknown; line?: number }
function docHeadings(t: Tab): NavHeading[] {
  if (t.mode === 'source') return t.cm ? sourceHeadings(t.cm.state.doc.toString()) : [];
  return t.crepe ? headingsFromView(t.crepe) : [];
}
/** a menu, a dialog or a text field owns the keys */
function headingNavBlocked(): boolean {
  return isTypingField() || !!document.querySelector('.menu, .popover, .fd-card, .ie-root');
}
function currentHeadingIndex(t: Tab, headings: NavHeading[]): number {
  if (outline.tab === t && outline.items.length === headings.length && Date.now() < outline.lock && outline.active >= 0) return outline.active;
  const line = Math.min(80, t.pane.clientHeight * 0.25);
  return headingIndexAt(headings.map((h) => outlineTop(t, h, t.pane)), line);
}
function goLockedHeading(t: Tab, index: number): void {
  const headings = docHeadings(t);
  const h = headings[index];
  if (!h) return;
  const y = outlineTop(t, h, t.pane);
  if (y != null) t.pane.scrollTo({ top: Math.max(0, t.pane.scrollTop + y - 24) });
  else if (t.mode !== 'source' && h.dom instanceof Element) h.dom.scrollIntoView({ block: 'start' });
  if (!outlineShown() || outline.tab !== t) return;
  if (outline.items.length !== headings.length) renderOutline();
  if (outline.items.length !== headings.length) return;
  outline.lock = Date.now() + 1500;
  outline.active = index;
  outline.frac = 0;
  paintOutline();
}
/** digits of the heading number still being typed, such as 2.1 */
let headingDigitSeq: HeadingDigitSeq | null = null;
/** 2.1, with each part in the interface's own digits */
function headingKeyLabel(parts: readonly number[]): string {
  return parts.map((n) => fa(n)).join('.');
}
/** the same heading list the outline numbers, so 2.1 is the first subheading under 2 */
function headingNumberParts(t: Tab): number[][] {
  const raw = t.mode === 'source'
    ? (t.cm ? sourceHeadings(t.cm.state.doc.toString()) : [])
    : (t.crepe ? headingsFromView(t.crepe) : []);
  return headingNumbers(outlineModel(raw).map((h: { parent: number }) => h.parent));
}
/** focus is in the outline, so number keys jump even while the document is unlocked */
function outlineFocused(): boolean {
  const side = $('#side-outline');
  const a = document.activeElement;
  return a instanceof Node && !!side && side.contains(a);
}
/** number keys and, while locked, left and right jump between headings */
function headingNavKey(e: KeyboardEvent, t: Tab, arrows: boolean): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || headingNavBlocked()) return false;
  const digit = headingDigitFromCode(e.code);
  const dot = digit == null && isHeadingDot(e.code, e.key);
  if (digit == null && !dot) {
    if (!arrows) return false;
    const step = headingStepFromKey(e.key);
    if (step == null) return false;
    e.preventDefault();
    e.stopPropagation();
    headingDigitSeq = null;
    const headings = docHeadings(t);
    const target = headingAfterStep(currentHeadingIndex(t, headings), headings.length, step);
    if (target != null) goLockedHeading(t, target);
    return true;
  }
  e.preventDefault();
  e.stopPropagation();
  // a held key repeats; that is not another digit of 11 or 2.1
  if (e.repeat) return true;
  const key: HeadingSeqKey = digit == null ? { kind: 'dot' } : { kind: 'digit', digit };
  const seq = nextHeadingSequence(headingDigitSeq, key, Date.now(), HEADING_DIGIT_GAP_MS);
  if (seq == null) return true;
  headingDigitSeq = seq;
  const index = headingIndexForParts(headingNumberParts(t), seq.parts);
  if (index != null) goLockedHeading(t, index);
  return true;
}
function isEditKey(e) {
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') ) return false;
  if (document.querySelector('.overlay')) return false;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl) return ['KeyV', 'KeyX', 'KeyZ', 'KeyY', 'KeyB', 'KeyI', 'KeyK', 'Enter', 'Backspace', 'Delete'].includes(e.code) && !(e.shiftKey && e.code === 'KeyV' && false);
  if (e.altKey) return ['ArrowUp', 'ArrowDown'].includes(e.key);
  return e.key.length === 1 || ['Backspace', 'Delete', 'Enter', 'Tab'].includes(e.key);
}
function applySpell(t) {
  const v = settings.spellcheck ? 'true' : 'false';
  try { getView(t.crepe).dom.setAttribute('spellcheck', v); } catch {}
  if (t.cm) t.cm.contentDOM.setAttribute('spellcheck', v);
}

/** all the extra themes: search, light / dark, and a preview of each in its own colours; a click applies it */
const STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.8l2.5 5.1l5.6.8l-4 3.9l1 5.6L12 16.6l-5.1 2.6l1-5.6l-4-3.9l5.6-.8z"/></svg>';
// background colour groups, in kinship order: neutrals light to dark, then warm, then cool.
// Each has four stripes (dark to light) for its tile; white, grey and black are one flat colour.
const BG_FAMILIES: [id: string, nameKey: string, colors: string[]][] = [
  ['white', 'color.white', ['#FFFFFF']], ['silver', 'color.silver', ['radial-gradient(circle at 35% 30%,#FAFAFA,#C9C9CC 70%,#B5B5B9)']], ['gray', 'color.gray', ['#A3A3A8']], ['black', 'color.black', ['#000000']],
  ['brown', 'color.brown', ['#5E4438', '#86716A', '#B3A6A0', '#D9D2CE']], ['red', 'color.red', ['#D2333A', '#E06A6F', '#ECA2A5', '#F6D2D3']],
  ['orange', 'color.orange', ['#F5800B', '#F8A04A', '#FBC28A', '#FDE0C3']], ['yellow', 'color.yellow', ['#F6BE2C', '#F9CF5E', '#FBDF94', '#FDEFC8']],
  ['green', 'color.green', ['#5B9A3B', '#7FB25F', '#A9CC90', '#D4E6C7']], ['blue', 'color.blue', ['#1F6FD1', '#4E92E3', '#8DB9EE', '#C9DEF7']],
  ['purple', 'color.purple', ['#7B2BA8', '#9E5CC4', '#C39BDC', '#E3CDEF']], ['pink', 'color.pink', ['#C71F5E', '#D85C8A', '#E79DB8', '#F4CEDC']],
];
/** background colour group, background lightness and text contrast of each gallery theme, worked out once */
let themeMeta = null;
function THEME_META() {
  if (themeMeta) return themeMeta;
  const rgb = (h) => { const n = parseInt(String(h).slice(1, 7), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (h) => { const c = rgb(h).map(lin); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const group = (h) => {
    const c = rgb(h), mx = Math.max(...c), mn = Math.min(...c), d = mx - mn, l = (mx + mn) / 2, s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let H = 0;
    if (d) { H = mx === c[0] ? ((c[1] - c[2]) / d) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4; H *= 60; if (H < 0) H += 360; }
    if (d < 0.045) return { fam: l > 0.9 ? 'white' : l > 0.7 ? 'silver' : l > 0.2 ? 'gray' : 'black', hue: 0 };
    if (H >= 10 && H < 50 && ((l < 0.5 && s < 0.65) || l < 0.3)) return { fam: 'brown', hue: H };
    return { fam: H < 15 || H >= 345 ? 'red' : H < 40 ? 'orange' : H < 65 ? 'yellow' : H < 178 ? 'green' : H < 250 ? 'blue' : H < 290 ? 'purple' : 'pink', hue: H };
  };
  themeMeta = new Map();
  for (const t of MORE_THEMES) {
    const a = lum(t.bg), b = lum(t.text), g = group(t.bg);
    themeMeta.set(t.id, { fam: g.fam, hue: g.hue, L: a, cr: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) });
  }
  return themeMeta;
}
/** «تم‌های بیشتر»: filters in a side panel, the themes beside it */
function openThemeGallery(onChange?) {
  // filters and order start fresh every time the gallery opens; a picked colour lists light to dark
  const st = { mode: 'all', hue: 'all', hc: false, fav: false, sort: null };
  const favs = new Set(settings.themeFavs || []);
  const sortOf = () => st.sort || (st.hue !== 'all' ? 'light' : 'name');
  const SORTS = [['name', tr('gallery.sort.name')], ['light', tr('gallery.sort.light')], ['dark', tr('gallery.sort.dark')], ['color', tr('gallery.sort.color')], ['recent', tr('gallery.sort.recent')]];
  const meta = THEME_META();
  const q = el('input', { type: 'text', placeholder: tr('gallery.searchPlaceholder'), 'aria-label': tr('gallery.searchPlaceholder'), spellcheck: 'false', dir: 'auto' });
  const modeSeg = el('div', { class: 'tg-seg', role: 'radiogroup', 'aria-label': tr('gallery.modeLabel') });
  const allBtn = el('button', { class: 'tg-all', type: 'button' });
  const tiles = el('div', { class: 'tg-tiles', role: 'radiogroup', 'aria-label': tr('gallery.bgColor') });
  const feats = el('div', { class: 'tg-feats' });
  const clear = el('button', { class: 'tg-clear', type: 'button' }, tr('gallery.clearFilters'));
  const count = el('span', { class: 'tg-count' });
  const sortBtn = el('button', { class: 'tg-sort', type: 'button', 'aria-haspopup': 'menu' });
  const grid = el('div', { class: 'tg-grid' });
  const filtered = () => st.mode !== 'all' || st.hue !== 'all' || st.hc || st.fav;
  const pass = (t, skipHue, nq) => (st.mode === 'all' || (st.mode === 'dark') === t.dark) && (skipHue || st.hue === 'all' || meta.get(t.id).fam === st.hue)
    && (!st.hc || meta.get(t.id).cr >= 7) && (!st.fav || favs.has(t.id)) && (!nq || t.name.toLowerCase().includes(nq));
  const stripes = (list) => el('span', { class: 'cin' }, list.map((c) => el('i', { style: `background:${c}` })));
  const refresh = () => { paintSide(); paint(); };
  const paintSide = () => {
    const nq = q.value.trim().toLowerCase();
    modeSeg.innerHTML = '';
    for (const [k, label] of [['all', tr('gallery.modeAll')], ['light', tr('theme.light')], ['dark', tr('theme.dark')]]) {
      modeSeg.append(el('button', { class: st.mode === k ? 'on' : '', role: 'radio', 'aria-checked': String(st.mode === k), onclick: () => { st.mode = k; refresh(); } }, label));
    }
    const inAll = MORE_THEMES.filter((t) => pass(t, true, nq));
    allBtn.className = 'tg-all' + (st.hue === 'all' ? ' on' : '');
    allBtn.setAttribute('aria-pressed', String(st.hue === 'all'));
    allBtn.innerHTML = '';
    allBtn.append(stripes(['#e5484d', '#f2d33f', '#3fb26b', '#3e7bfa']), el('span', { class: 'grow' }, tr('gallery.allColors')), el('span', { class: 'n' }, fa(inAll.length)));
    tiles.innerHTML = '';
    for (const [k, nameKey, cols] of BG_FAMILIES) {
      const name = tr(nameKey);
      const n = inAll.filter((t) => meta.get(t.id).fam === k).length;
      tiles.append(el('button', { class: 'tg-tile' + (st.hue === k ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(st.hue === k), 'aria-label': tr('gallery.colorCountAria', { name, n: fa(n) }), title: name,
        onclick: () => { st.hue = k; st.sort = null; refresh(); } },
        el('span', { class: 'cbox' }, stripes(cols)), el('span', { class: 'cn' }, name), el('span', { class: 'n' }, fa(n))));
    }
    feats.innerHTML = '';
    const feat = (key, label, icon) => feats.append(el('button', { class: 'tg-feat', type: 'button', role: 'checkbox', 'aria-checked': String(!!st[key]),
      onclick: () => { st[key] = !st[key]; refresh(); } }, el('span', { class: 'cb' + (st[key] ? ' on' : '') }), el('span', { class: 'ic', html: icon }), el('span', { class: 'grow' }, label)));
    feat('hc', tr('gallery.highContrast'), '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/></svg>');
    feat('fav', tr('gallery.favoritesOnly'), STAR);
    clear.hidden = !filtered();
    sortBtn.innerHTML = '';
    sortBtn.append(el('span', { class: 'ic', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5v14M4 16l3 3l3-3M14 7h6M14 12h4M14 17h2"/></svg>' }),
      el('span', { class: 'k' }, tr('gallery.sortBy')), el('span', {}, SORTS.find((x) => x[0] === sortOf())[1]), el('span', { class: 'ic chev', html: ICON.chevDown }));
  };
  allBtn.addEventListener('click', () => { st.hue = 'all'; st.sort = null; refresh(); });
  sortBtn.addEventListener('click', () => {
    const r = sortBtn.getBoundingClientRect();
    const m = showMenu(SORTS.map(([k, label]) => ({ label, checked: sortOf() === k, run: () => { st.sort = k; refresh(); } })), r.left, r.bottom + 6);
    m.style.zIndex = '2100'; // above the gallery's overlay
    m.style.minWidth = Math.max(200, r.width) + 'px';
    m.style.left = r.left + 'px'; m.style.right = 'auto'; m.style.top = r.bottom + 6 + 'px';
  });
  clear.addEventListener('click', () => { Object.assign(st, { mode: 'all', hue: 'all', hc: false, fav: false, sort: null }); q.value = ''; refresh(); });
  const paint = () => {
    const nq = q.value.trim().toLowerCase();
    const sort = sortOf();
    const recent = settings.themeRecent || [];
    const m = (t) => meta.get(t.id);
    const by = {
      name: (a, b) => a.name.localeCompare(b.name),
      light: (a, b) => m(b).L - m(a).L,
      dark: (a, b) => m(a).L - m(b).L,
      color: (a, b) => BG_FAMILIES.findIndex((f) => f[0] === m(a).fam) - BG_FAMILIES.findIndex((f) => f[0] === m(b).fam) || m(b).L - m(a).L,
      recent: (a, b) => { const i = recent.indexOf(a.id), j = recent.indexOf(b.id); return (i < 0 ? 1e3 : i) - (j < 0 ? 1e3 : j) || a.name.localeCompare(b.name); },
    }[sort];
    const list = MORE_THEMES.filter((t) => pass(t, false, nq)).sort(by);
    count.textContent = filtered() || nq ? tr('gallery.countOf', { n: fa(list.length), total: fa(MORE_THEMES.length) }) : tr('gallery.count', { n: fa(list.length) });
    grid.innerHTML = '';
    if (!list.length) { grid.append(el('div', { class: 'tg-empty' }, tr('gallery.empty'))); return; }
    for (const t of list) {
      const on = settings.theme === t.id, fav = favs.has(t.id);
      const star = el('button', { class: 'tg-star' + (fav ? ' on' : ''), type: 'button', 'aria-pressed': String(fav), 'aria-label': fav ? tr('gallery.unfav') : tr('gallery.fav'), title: fav ? tr('gallery.unfav') : tr('gallery.fav'), html: STAR });
      star.addEventListener('click', (e) => {
        e.stopPropagation();
        if (favs.has(t.id)) favs.delete(t.id); else favs.add(t.id);
        updateSettings({ themeFavs: [...favs] });
        paintSide(); paint();
      });
      grid.append(el('div', { class: 'tg-card' + (on ? ' on' : '') },
        el('button', { class: 'tg-pv', type: 'button', style: `background:${t.bg}`, title: t.name, 'aria-label': t.name, 'aria-pressed': String(on),
          onclick: () => { updateSettings({ theme: t.id, lastMoreTheme: t.id, themeRecent: [t.id, ...(settings.themeRecent || []).filter((x) => x !== t.id)].slice(0, 20) }); paint(); onChange && onChange(); } },
          el('i', { style: `width:55%;background:${t.text}` }), el('i', { style: `width:85%;background:${t.sub}` }), el('b', { style: `background:${t.main}` })),
        star,
        el('span', { class: 'tg-n', dir: 'ltr' }, t.name)));
    }
  };
  q.addEventListener('input', () => { paintSide(); paint(); });
  paintSide(); paint();
  // Escape: the sort menu first, then the gallery; Settings underneath stays open either way
  const close = () => { ov.remove(); window.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (document.querySelector('.menu')) closeMenu(); else close();
  };
  const lbl = (t) => el('span', { class: 'tg-lbl' }, t);
  const side = el('aside', { class: 'tg-side' },
    el('label', { class: 'tg-search' }, el('span', { class: 'ic', html: ICON.search }), q),
    el('div', { class: 'tg-sec' }, lbl(tr('gallery.mode')), modeSeg),
    el('div', { class: 'tg-sec' }, lbl(tr('gallery.bgColor')), allBtn, tiles),
    el('div', { class: 'tg-sec' }, lbl(tr('gallery.features')), feats),
    clear);
  const main = el('div', { class: 'tg-main' }, el('div', { class: 'tg-top' }, count, el('span', { class: 'grow' }), sortBtn), grid);
  const box = el('div', { class: 'modal theme-gallery', dir: langDir(), role: 'dialog', 'aria-label': tr('gallery.title') },
    el('div', { class: 'tg-head' }, el('h3', {}, tr('gallery.title')), el('span', { class: 'grow' }), el('button', { class: 'tg-x', title: tr('common.close'), 'aria-label': tr('common.close'), html: ICON.x, onclick: close })),
    el('div', { class: 'tg-body' }, side, main));
  const ov = el('div', { class: 'overlay' }, box);
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  window.addEventListener('keydown', onKey, true);
  document.body.append(ov);
  q.focus();
  const cur = grid.querySelector('.tg-card.on');
  if (cur) cur.scrollIntoView({ block: 'center' });
}

/** first run: pick the app language (the window itself switches language and side as you pick) */
function firstRunLanguage(current) {
  return new Promise<string>((resolve) => {
    let lang = UI_LANGS[current] ? current : 'en';
    const s = (k) => UI_LANGS[lang].dict[k];
    const h = el('h3'), p = el('p'), note = el('div', { class: 'lang-note' }), step = el('span', { class: 'lang-step' });
    const go = el('button', { class: 'btn primary', onclick: () => done() });
    const opts = Object.entries(UI_LANGS).sort(([a], [b]) => (a === 'en' ? -1 : b === 'en' ? 1 : 0)).map(([id, info]) =>
      el('button', { class: 'lang-opt', 'data-id': id, dir: info.dir, role: 'radio', onclick: () => { lang = id; paint(); } }, el('span', { class: 'lang-ck', html: ICON.check }), el('b', {}, info.name)));
    const box = el('div', { class: 'modal lang-modal', role: 'dialog' },
      el('div', { class: 'm-body' }, h, p, el('div', { class: 'lang-opts', role: 'radiogroup' }, opts), note),
      el('div', { class: 'row' }, step, go));
    const ov = el('div', { class: 'overlay' }, box);
    function paint() {
      box.dir = UI_LANGS[lang].dir; box.lang = lang;
      box.style.fontFamily = lang === 'en' ? "'Inter', 'Vazirmatn', sans-serif" : "'Vazirmatn', sans-serif";
      box.setAttribute('aria-label', s('firstRun.title'));
      h.textContent = s('firstRun.title'); p.textContent = s('firstRun.text'); note.textContent = s('firstRun.note');
      step.textContent = s('firstRun.step'); go.textContent = s('firstRun.continue');
      for (const o of opts) { const on = o.dataset.id === lang; o.classList.toggle('on', on); o.setAttribute('aria-checked', String(on)); }
    }
    const onKey = (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    function done() { ov.remove(); document.removeEventListener('keydown', onKey, true); resolve(lang); }
    paint();
    document.addEventListener('keydown', onKey, true);
    document.body.append(ov);
    go.focus();
  });
}
function openLogoPicker(firstRun = false) {
  const grid = el('div', { class: 'logo-grid' });
  const pick = (id) => {
    grid.querySelectorAll<HTMLElement>('.logo-opt').forEach((n) => n.classList.toggle('on', n.dataset.id === id));
    updateSettings({ logo: id });
  };
  for (const fun of [false, true]) {
    if (fun) grid.append(el('div', { class: 'logo-sep' }, tr('logo.parallelWorld')));
    for (const l of LOGOS.filter((x) => x.fun === fun)) {
      const b = el('button', { class: 'logo-opt' + (settings.logo === l.id ? ' on' : ''), 'data-id': l.id, 'aria-label': l.name }, el('img', { src: l.url, alt: '' }));
      b.addEventListener('click', () => pick(l.id));
      grid.append(b);
    }
  }
  modal({
    title: firstRun ? tr('logo.firstRunTitle') : tr('settings.sec.icon'),
    text: firstRun ? tr('logo.firstRunText') : tr('logo.pickerText'),
    body: grid,
    buttons: [{ label: firstRun ? tr('logo.start') : tr('common.close'), value: true, primary: true }],
  }).then(() => { if (!settings.logoChosen || !settings.memeLogosOffered) updateSettings({ logoChosen: true, memeLogosOffered: true }); });
}
/**
 * Once, for people who had Fedo before the fun icons arrived (version 2.7): offer them. A new install
 * sees every icon in its first-run picker instead, and later versions never show this again.
 */
function openMemeLogos() {
  let chosen = null;
  const current = LOGOS.find((l) => l.id === settings.logo) || LOGOS.find((l) => l.id === '08');
  const grid = el('div', { class: 'meme-grid' });
  const useBtn = el('button', { class: 'btn primary', disabled: true }, tr('logo.useThis'));
  for (const l of LOGOS.filter((x) => x.fun)) {
    const b = el('button', { class: 'meme-opt', 'aria-label': l.name, 'aria-pressed': 'false' }, el('img', { src: l.url, alt: '' }), el('span', { class: 'bd', html: ICON.check }));
    b.addEventListener('click', () => {
      chosen = l.id;
      grid.querySelectorAll('.meme-opt').forEach((n) => { const on = n === b; n.classList.toggle('on', on); n.setAttribute('aria-pressed', String(on)); });
      useBtn.disabled = false;
    });
    grid.append(b);
  }
  const close = (apply) => {
    ov.remove();
    document.removeEventListener('keydown', onKey, true);
    updateSettings(apply && chosen ? { logo: chosen, memeLogosOffered: true } : { memeLogosOffered: true });
    if (apply && chosen) toast(tr('logo.changedToast'), 'ok');
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); } };
  useBtn.addEventListener('click', () => close(true));
  const box = el('div', { class: 'modal meme-modal', dir: langDir(), role: 'dialog', 'aria-label': tr('logo.funTitle') },
    el('div', { class: 'mm-body' },
      el('div', { class: 'mm-head' },
        el('div', { class: 'mm-t' }, el('h3', {}, tr('logo.funHeading')), el('p', {}, tr('logo.funSub'))),
        current ? el('div', { class: 'mm-cur' }, el('img', { src: current.url, alt: tr('logo.current') }), el('span', {}, tr('logo.current'))) : null),
      grid),
    el('div', { class: 'mm-foot' },
      el('span', { class: 'mm-hint' }, tr('logo.funHint')),
      el('button', { class: 'btn', onclick: () => close(false) }, tr('logo.keepCurrent')),
      useBtn));
  const ov = el('div', { class: 'overlay' }, box);
  document.addEventListener('keydown', onKey, true);
  document.body.append(ov);
}

document.addEventListener('copy', (e) => {
  const t = active();
  if (!t || !t.locked || t.mode !== 'wysiwyg') return;
  const v = getView(t.crepe);
  const sel = window.getSelection();
  if (!sel.rangeCount || !v.dom.contains(sel.anchorNode)) return;
  // whole document selected → clean copy of the content (no editor buttons or labels)
  const all = sel.containsNode(v.dom.firstElementChild, true) && sel.containsNode(v.dom.lastElementChild, true);
  if (!all) return;
  e.preventDefault();
  e.clipboardData.setData('text/plain', v.state.doc.textBetween(0, v.state.doc.content.size, '\n\n', ' '));
  e.clipboardData.setData('text/html', htmlForClipboard(getEditorHTML(t.crepe)));
  toast(tr('toast.allTextCopied'), 'ok');
}, true);
for (const ev of ['copy', 'cut'] as const) {
  document.addEventListener(ev, (e) => {
    if (!e.clipboardData || !closestFrom(e.target, '.milkdown')) return;
    if (closestFrom(e.target, '.cm-editor')) return; // code blocks copy their own text as it is
    const text = e.clipboardData.getData('text/plain');
    const html = e.clipboardData.getData('text/html');
    // «<br />» for an empty line, «\» for a Shift+Enter line break and Markdown escapes: never paste them as text
    if (text && /<br\s*\/?>|\\/i.test(text)) e.clipboardData.setData('text/plain', plainForClipboard(text));
    if (html && /<p(\s[^>]*)?>\s*<\/p>/i.test(html)) e.clipboardData.setData('text/html', htmlForClipboard(html));
  });
}
function isTypingField() {
  const a = document.activeElement;
  return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) || !!document.querySelector('.overlay');
}
/** Ctrl+A: select the document only (never the whole window), also in safe mode; in a table the cell and the table come first */
function selectAllDoc(t) {
  if (t.mode === 'source' && t.cm) {
    t.cm.dispatch({ selection: { anchor: 0, head: t.cm.state.doc.length } });
    if (!t.locked) t.cm.focus();
    else { const s = window.getSelection(); s.removeAllRanges(); s.selectAllChildren(t.cm.contentDOM); }
    return;
  }
  const v = getView(t.crepe);
  if (t.locked ? selectAllInReadOnlyTable(v.dom) : selectAllInTable(v)) return;
  if (!t.locked) {
    v.dispatch(v.state.tr.setSelection(new AllSelection(v.state.doc)));
    v.focus();
    return;
  }
  // read-only: select the rendered document so Ctrl+C copies just the content
  const s = window.getSelection();
  s.removeAllRanges();
  s.selectAllChildren(v.dom);
}

/**
 * A click inside the document must never move the page. Right after a click, any scroll that
 * did not come from the wheel, the keyboard or dragging (selection / scrollbar) is undone.
 */
function installClickScrollGuard(t) {
  const pane = t.pane;
  const g = { down: false, moved: false, y: 0, until: 0, x0: 0, y0: 0 };
  // a click anywhere else (scrollbar, sidebar, outline, menus) is a deliberate move: stop guarding
  window.addEventListener('mousedown', (e) => {
    if (e.target === pane || !t.wys.contains(e.target)) { g.until = 0; g.down = false; }
  }, true);
  pane.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target === pane) return; // the scrollbar belongs to the pane itself
    g.down = true; g.moved = false; g.y = pane.scrollTop; g.x0 = e.clientX; g.y0 = e.clientY;
  }, true);
  window.addEventListener('mousemove', (e) => {
    if (g.down && !g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 4) g.moved = true;
  }, true);
  window.addEventListener('mouseup', () => {
    if (!g.down) return;
    g.down = false;
    g.y = pane.scrollTop;
    g.until = Date.now() + 700;
  }, true);
  const release = () => { g.until = 0; g.down = false; };
  pane.addEventListener('wheel', release, { passive: true });
  pane.addEventListener('keydown', release, true);
  window.addEventListener('keydown', () => { if (t.id === activeId) release(); }, true);
  pane.addEventListener('scroll', () => {
    if (g.down) { if (!g.moved && Math.abs(pane.scrollTop - g.y) > 1) pane.scrollTop = g.y; return; }
    if (Date.now() < g.until && Math.abs(pane.scrollTop - g.y) > 1) pane.scrollTop = g.y;
  });
}

// ======================================================================
// session
// ======================================================================
let sessionT = null;
function saveSessionSoon() { clearTimeout(sessionT); sessionT = setTimeout(saveSession, 800); }
/**
 * Every window keeps its own part of the session (the main process adds its place and size):
 * saved files by path, unsaved documents by their draft, each with its group.
 */
let restoring = false;
/** restored documents whose file changed outside Fedo while it was closed */
const changedOutside = new Set<Tab>();
const nameOnly = (p: string): string => basename(p).replace(/\.[^.]+$/, '');
/** brings a document back from its draft; null when the draft holds nothing */
async function openDraft(draft: FedoDraft, group: GroupId | null = null): Promise<Tab | null> {
  const about = parseDraftAbout(draft.about);
  if (about.path && (await api.stat(about.path)).exists) {
    const t = await openPath(about.path, { activate: false, group, changes: false });
    if (t && !t.dirty) { applyDraft(t, draft); return t; }
  }
  if (!draft.content.trim()) { void api.draftDelete(draft.id); return null; }
  const meta = settings.draftMeta?.[draft.id];
  // the file is gone: its text lives on as a new document with the same name
  const t = await newTab({ content: draft.content, draftId: draft.id, activate: false, align: meta?.align ?? about.align, title: meta?.title || about.title || (about.path ? nameOnly(about.path) : null), group });
  if (about.telegram) linkToTelegram(t, about.telegram, !!about.fetched, !!about.light);
  if (!about.clean) { t.baseline = ''; t.dirty = true; renderTabs(); }
  if (about.path) scheduleDraft(t);
  saveTabMeta(t);
  void loadMarks(t);
  return t;
}
/** puts the changes kept in a draft into the tab of the file they belong to */
function applyDraft(t: Tab, draft: FedoDraft): void {
  setContent(t, draft.content);
  if (!t.dirty) { void api.draftDelete(draft.id); return; }
  t.draftId = draft.id;
  if (fingerprint(t.diskContent) !== parseDraftAbout(draft.about).base) { clearTimeout(t.saveTimer); changedOutside.add(t); }
}
function sessionState(): SessionWindow {
  const list = tabs.filter((t) => t.path || t.draftId).map((t) => ({
    ...(t.path ? { path: t.path } : null), ...(t.draftId ? { draft: t.draftId } : null), mode: t.mode, group: t.groupId || null, align: t.align || null,
  }));
  const used = new Set(list.map((x) => x.group).filter(Boolean));
  const a = active();
  const keyOf = (id) => { const x = tabById(id); return x ? x.path || x.draftId || null : null; };
  const sp = split && split.b != null && keyOf(split.a) && keyOf(split.b) ? { a: keyOf(split.a), b: keyOf(split.b), ratio: split.ratio, vert: !!split.vert, sync: !!split.sync } : null;
  return {
    tabs: list, active: a ? a.path || a.draftId || null : null, split: sp,
    groups: [...groups.values()].filter((g) => used.has(g.id)),
  };
}
function saveSession() {
  return restoring ? Promise.resolve() : api.setSession(sessionState());
}
/**
 * Bring back this window's tabs from the last session. `drafts` are the unsaved documents on disk;
 * the main window also takes those no window claims (left by a crash).
 */
async function restoreWindow(entry: SessionWindow, drafts: FedoDraft[], claimed: Set<string> | null) {
  restoring = true;
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const used = new Set();
  let restoredDrafts = 0;
  try {
    for (const g of entry.groups || []) groups.set(g.id, { ...g });
    for (const st of entry.tabs || []) {
      const draft = st.draft && !used.has(st.draft) ? byId.get(st.draft) : null;
      if (draft) used.add(draft.id);
      let t = draft ? await openDraft(draft, st.group) : null;
      if (t?.dirty) restoredDrafts++;
      if (!t && st.path && (await api.stat(st.path)).exists) t = await openPath(st.path, { activate: false, group: st.group });
      if (!t) continue;
      if (st.mode === 'source') setMode(t, 'source');
      if (st.align) { t.align = st.align; applyTabDir(t); }
    }
    // unsaved documents nobody claims (e.g. after a crash) come back in the main window, as before
    if (claimed) {
      for (const d of drafts) {
        if (used.has(d.id) || claimed.has(d.id)) continue;
        const t = await openDraft(d);
        if (t?.dirty) restoredDrafts++;
      }
    }
  } finally {
    restoring = false;
  }
  if (entry.split) {
    const find = (k) => tabs.find((t) => samePath(t.path, k) || t.draftId === k);
    const a = find(entry.split.a), b = find(entry.split.b);
    if (a && b && a !== b) split = { a: a.id, b: b.id, ratio: Math.min(0.8, Math.max(0.2, Number(entry.split.ratio) || 0.5)), vert: !!entry.split.vert, sync: !!entry.split.sync };
  }
  renderTabs();
  const a = tabs.find((t) => (entry.active && (samePath(t.path, entry.active) || t.draftId === entry.active)));
  if (a) activateTab(a.id);
  if (restoredDrafts) toast(tr('toast.draftsRestored', { n: fa(restoredDrafts) }));
  saveSession();
}

// In a text field, pressing on text that is already selected and moving starts a new selection, as in
// Windows' own fields, instead of dragging the selected text away (#37, second video)
document.addEventListener('mousedown', (e) => {
  const f = e.target;
  if (e.button !== 0 || e.shiftKey || e.detail !== 1 || !(f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement)) return;
  if (f.selectionStart == null || f.selectionStart === f.selectionEnd) return;
  f.setSelectionRange(f.selectionEnd, f.selectionEnd);
}, true);
document.addEventListener('dragstart', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) e.preventDefault();
}, true);

// ======================================================================
// keyboard, drag & drop, paste
// ======================================================================
function onKey(e) {
  const ctrl = e.ctrlKey || e.metaKey;
  const code = e.code;
  const t = active();
  const handled = () => { e.preventDefault(); e.stopPropagation(); };
  // while a dialog is open the app's own shortcuts are off (Ctrl+W must not stack «save changes?» dialogs, #32);
  // the dialog handles its own keys, and copy / paste / undo still work in its fields
  if (document.querySelector('.overlay')) {
    if ((ctrl && !['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY', 'Enter', 'NumpadEnter'].includes(code)) || /^F\d+$/.test(e.key)) e.preventDefault();
    return;
  }
  if (e.key === 'Escape' && !$('#findbar').hidden) { handled(); closeFind(); return; }
  if (e.key === 'Escape' && splitOn() && !$('#split-pick').hidden && !document.querySelector('.menu, .overlay')) { handled(); endSplit(); return; }
  if (e.key === 'Escape' && tabSel.size > 1 && !document.querySelector('.menu, .overlay')) { handled(); clearTabSel(); return; }
  if (e.key === 'F8') { handled(); if (t) setLocked(t, !t.locked); return; }
  if (t && t.locked && headingNavKey(e, t, true)) return;
  if (t && !t.locked && outlineFocused() && headingNavKey(e, t, false)) return;
  if (ctrl && e.shiftKey && !e.altKey && code === 'KeyC' && t && !isTypingField()) { handled(); copyPlainText(t); return; }
  if (t && t.locked && isEditKey(e)) { handled(); showLockedToast(); return; }
  if (ctrl && !e.shiftKey && !e.altKey && e.code === 'KeyA' && t && !isTypingField()) { handled(); selectAllDoc(t); return; }
  if (e.altKey && !ctrl && !e.shiftKey && code === 'KeyH' && t && t.mode === 'wysiwyg' && settings.extColor !== false) { handled(); applyLastColor(t); return; }
  if (e.altKey && !ctrl && !e.shiftKey && code === 'KeyT' && t && t.mode === 'wysiwyg' && settings.extTranslate !== false) { handled(); translateSelection(t); return; }
  if (ctrl && !e.shiftKey && !e.altKey && code === 'KeyJ' && t && !isTypingField()) { handled(); openFedora(t); return; }
  if (ctrl && e.shiftKey && !e.altKey && code === 'KeyJ' && t) { handled(); openDocFedora(t, $('#btn-fedora')); return; }
  if (e.key === 'F11') { handled(); api.fullscreen(); return; }
  if (e.key === 'F2' && !ctrl && !e.altKey && t && !isTypingField()) { handled(); startRename(t); return; }
  if (e.key === 'F12' || (ctrl && e.shiftKey && code === 'KeyI')) { handled(); api.devtools(); return; }
  if (t && t.mode === 'wysiwyg' && t.wys.contains(document.activeElement) && !document.activeElement.closest('.cm-editor')) {
    if (handleTableKey(t.crepe, e)) { handled(); return; }
  }
  if (!ctrl) return;
  if (code === 'Tab') { handled(); cycleTab(e.shiftKey ? -1 : 1); return; }
  if (!e.shiftKey && !e.altKey && /^Digit[1-9]$/.test(code)) {
    handled();
    const n = Number(code.slice(5));
    const target = n === 9 ? tabs[tabs.length - 1] : tabs[n - 1];
    if (target) activateTab(target.id);
    return;
  }
  if (e.altKey && !e.shiftKey && /^Arrow(Left|Right|Up|Down)$/.test(code) && document.body.classList.contains('split-on') && split && split.b != null) {
    handled(); activateTab(code === 'ArrowLeft' || code === 'ArrowDown' ? split.b : split.a); return;
  }
  if (code === 'PageDown') { handled(); cycleTab(1); return; }
  if (code === 'PageUp') { handled(); cycleTab(-1); return; }
  switch (code) {
    case 'KeyN': handled(); api.newWindow(); break;
    case 'KeyO': handled(); e.shiftKey ? openFolder() : openDialog(); break;
    case 'KeyS': handled(); if (e.altKey) saveAll(); else save(t, e.shiftKey); break;
    case 'KeyW': handled(); if (tabSel.size > 1) closeTabs(selectedTabs()); else if (t) closeTab(t); break;
    case 'KeyT': handled(); if (e.shiftKey) void api.reopenClosed(); else newTab(); break;
    case 'Slash': handled(); toggleSource(); break;
    case 'KeyH': handled(); if (e.shiftKey) historyPanel.toggle(); else openFind(true); break;
    case 'KeyF': handled(); openFind(); break;
    case 'KeyL': if (e.shiftKey) { handled(); toggleSidebar(); } break;
    case 'Digit1': if (e.shiftKey) { handled(); setSidePart('sideOutline', true); } break;
    case 'Digit3': if (e.shiftKey) { handled(); updateSettings({ sideView: 'files' }); setSidePart('sideFiles', true); } break;
    case 'Comma': handled(); openSettings(); break;
    case 'Backslash': handled(); toggleSplit(); break;
    case 'Equal': case 'NumpadAdd': handled(); zoomBy(1); break;
    case 'Minus': case 'NumpadSubtract': handled(); zoomBy(-1); break;
    case 'Digit0': case 'Numpad0': if (!e.shiftKey && !e.altKey) { handled(); setZoom(1); } break;
    case 'KeyP': if (!e.shiftKey) { handled(); openQuickOpen(); } break;
    default: break;
  }
}

function setupDnD() {
  let hint = null;
  let inside = false; // a drag that started in this window (selected text, an image) is never a file to open
  const MD = /\.(md|markdown|mdown|mkd|txt)$/i;
  const isMd = (f) => MD.test(f.name);
  const types = (e) => (e.dataTransfer ? [...e.dataTransfer.types].map((x) => x.toLowerCase()) : []);
  const hasFiles = (e) => types(e).includes('files');
  // other apps (code editors, chat apps, browsers) often drag a file as a link or a path instead of a real file
  const LINKY = ['text/uri-list', 'codefiles', 'resourceurls', 'downloadurl'];
  const maybeLinked = (e) => !inside && types(e).some((x) => LINKY.includes(x));
  const removeHint = () => { if (hint) { hint.remove(); hint = null; } };
  document.addEventListener('dragstart', () => { inside = true; }, true);
  document.addEventListener('dragend', () => { inside = false; }, true);
  window.addEventListener('dragover', (e) => {
    const files = hasFiles(e) && [...e.dataTransfer.items].some((i) => i.kind === 'file' && !/^image\//.test(i.type));
    if (!files && !maybeLinked(e)) return;
    e.preventDefault();
    // a dragged link may be a web page rather than a file, so only real files get the hint
    if (files && !hint) { hint = el('div', { class: 'drop-hint' }, tr('dnd.dropHint')); document.body.append(hint); }
  }, true);
  window.addEventListener('dragleave', (e) => { if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) removeHint(); });
  window.addEventListener('drop', async (e) => {
    removeHint();
    const wasInside = inside;
    inside = false;
    if (wasInside || !e.dataTransfer) return;
    let paths = hasFiles(e) ? [...e.dataTransfer.files].filter(isMd).map((f) => api.pathForFile(f)).filter(Boolean) : [];
    if (!paths.length) paths = linkedPaths(e.dataTransfer).filter((p) => MD.test(p));
    if (!paths.length) return;
    e.preventDefault(); e.stopPropagation();
    for (const p of paths) {
      const st = await api.stat(p).catch(() => null);
      if (st && st.exists) await openPath(p);
      else toast(tr('toast.fileNotFound', { name: basename(p) }), 'err');
    }
  }, true);
}
/** file paths hidden in a drag from another app: file:// links, VS Code-style lists, or a plain path */
function linkedPaths(dt) {
  const out = [];
  const add = (s) => {
    s = String(s || '').trim().replace(/^["']|["']$/g, '');
    if (!s || s.startsWith('#')) return;
    let p = null;
    if (/^file:/i.test(s)) {
      try {
        const u = new URL(s);
        p = decodeURIComponent(u.pathname);
        if (u.host) p = `//${u.host}${p}`; // network share
        else if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1); // /C:/… → C:/…
      } catch { return; }
    } else if (/^[A-Za-z]:[\\/]/.test(s) || /^\\\\/.test(s) || s.startsWith('/')) p = s;
    if (!p) return;
    if (navigator.platform.startsWith('Win')) p = p.replace(/\//g, '\\');
    if (!out.includes(p)) out.push(p);
  };
  const get = (k) => { try { return dt.getData(k); } catch { return ''; } };
  for (const k of ['CodeFiles', 'ResourceURLs']) {
    const raw = get(k);
    if (!raw) continue;
    try { for (const x of JSON.parse(raw)) add(typeof x === 'string' ? x : x && (x.fsPath || x.path || x.uri || x.resource)); } catch { /* not JSON */ }
  }
  const dl = get('DownloadURL'); // mime:name:url
  if (dl) { const m = dl.match(/^[^:]*:[^:]*:(file:.*)$/i); if (m) add(m[1]); }
  get('text/uri-list').split(/\r?\n/).forEach(add);
  // a lone path as plain text (only when it is the whole text, so dragged prose is never mistaken for a file)
  const txt = get('text/plain').trim();
  if (!out.length && txt && !/\n/.test(txt)) add(txt);
  return out;
}

/**
 * Image blocks: the editor fixes an image's height once, when it loads, from the page width at that
 * moment. When the page gets narrower later (window, sidebar, split view, a tab opened in the
 * background) the picture was cropped. Keep the height in step with the real width instead.
 */
function setupImageFit() {
  const fit = (host) => {
    const img = host.querySelector(':scope > .image-wrapper img');
    if (!img || !img.naturalWidth || !img.isConnected) return;
    const cs = getComputedStyle(host);
    const hostW = host.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (hostW <= 0) return; // hidden tab: done when it shows
    const w = Math.min(img.naturalWidth, hostW);
    const origin = w * (img.naturalHeight / img.naturalWidth);
    const o = Number(img.dataset.origin);
    const h = Number(img.dataset.height);
    const ratio = o > 0 && h > 0 ? h / o : 1; // a height the user dragged by hand is kept as a ratio
    const next = origin * ratio;
    if (Math.abs((parseFloat(img.style.height) || 0) - next) < 0.5) return;
    img.dataset.origin = origin.toFixed(2);
    img.dataset.height = next.toFixed(2);
    img.style.height = `${next.toFixed(2)}px`;
  };
  const ro = new ResizeObserver((entries) => { for (const en of entries) fit(en.target); });
  document.addEventListener('load', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const host = img.closest('.milkdown-image-block');
    if (!host || !img.closest('.image-wrapper')) return;
    ro.observe(host);
    requestAnimationFrame(() => fit(host)); // after the editor's own sizing on load
  }, true);
}

function setupPaste() {
  document.addEventListener('paste', async (e) => {
    const t = active();
    if (!t || t.mode !== 'wysiwyg' || !t.wys.contains(document.activeElement)) return;
    const files = [...(e.clipboardData.files || [])].filter((f) => /^image\//.test(f.type));
    if (!files.length) return;
    e.preventDefault(); e.stopPropagation();
    for (const f of files) {
      const src = await uploadImage(t, f);
      t.crepe.editor.action(insert(`![](${src.replace(/ /g, '%20')})`));
    }
  }, true);
}

// ======================================================================
// startup & shutdown
// ======================================================================
let booted = false;
const earlyOpen = [];
api.onOpenPath((p) => (booted ? openPath(p) : earlyOpen.push(p)));
api.onFileChanged((p) => onExternalChange(p));
api.onUiLangChanged(async () => {
  // take the new uiLang from disk, or this window's next settings save would write the old language back
  const disk = await api.getSettings().catch(() => null);
  if (disk && disk.uiLang) settings.uiLang = disk.uiLang;
  await startOver();
});
/** Keeps every unsaved document for the next start; with autosave on, files are simply saved. Returns those that could not be kept. */
async function keepUnsaved(): Promise<Tab[]> {
  const lost: Tab[] = [];
  for (const t of [...tabs]) {
    catchUp(t);
    if (settings.autosave && t.path && t.dirty && await save(t, false, true)) continue;
    const kept = await writeDraft(t).then(() => true, () => false);
    if (!kept && t.dirty) lost.push(t);
  }
  return lost;
}
/** loads the page again, for another language: the tabs come back as they are, saved or not */
async function startOver() {
  if ((await keepUnsaved()).length) { toast(tr('settings.look.uiLangRestart'), 6000, null, 'info'); return; }
  await persistNow();
  location.reload();
}
let closing = false;
async function requestClose() {
  if (closing) return;
  closing = true;
  try { await closeWindow(); } finally { closing = false; }
}
api.onRequestClose(requestClose);
/** nothing is asked: what is not saved yet comes back as it was, next time or in a window that stays open */
async function closeWindow() {
  const dirty = await keepUnsaved();
  if (dirty.length) {
    const r = await modal({
      title: dirty.length === 1 ? tr('dialog.unsaved.oneTitle', { name: tabTitle(dirty[0]) }) : tr('dialog.unsaved.manyTitle', { n: fa(dirty.length) }),
      text: tr('dialog.unsaved.quitText'),
      buttons: [{ label: tr('common.closeWithoutSaving'), value: 'discard', danger: true, aside: true }, { label: tr('common.cancel'), value: null }, { label: dirty.length > 1 ? tr('common.saveAll') : tr('common.save'), value: 'save', primary: true }],
    });
    if (!r) return;
    if (r === 'save') for (const t of dirty) if (!(await save(t))) return;
  }
  for (const t of tabs) rememberPos(t);
  for (const t of tabs) if (t.path && t.md !== t.lastSnap) await api.historyAdd(t.path, t.md, 'auto').catch(() => {});
  await persistNow();
  const unsaved = tabs.filter((t) => t.draftId && needsDraft(t, textOf(t)));
  if (unsaved.length) await api.leaveTabs(unsaved.map((t) => ({ ...tabPayload(t), draft: t.draftId })));
  const worthReopening = tabs.some((t) => t.path || textOf(t).trim());
  await api.closeNow(worthReopening ? { session: sessionState() } : undefined);
}
async function askChangedOutside() {
  for (const t of changedOutside) {
    if (tabs.includes(t) && t.dirty) { activateTab(t.id); await askMineOrDisk(t); }
  }
  changedOutside.clear();
}
/** the drafts of documents that were still open */
const openDrafts = async (): Promise<FedoDraft[]> => (await api.draftList()).filter((draft) => !parseDraftAbout(draft.about).closed);
/** forget titles and directions of drafts that no longer exist */
function forgetMissingDraftMeta(drafts) {
  if (!settings.draftMeta) return;
  const keep = new Set(drafts.map((d) => d.id));
  const meta = Object.fromEntries(Object.entries(settings.draftMeta).filter(([id]) => keep.has(id)));
  if (Object.keys(meta).length !== Object.keys(settings.draftMeta).length) { settings.draftMeta = meta; persistSettings(); }
}
async function persistNow() { clearTimeout(persistT); await api.setSettings(settings); await saveSession(); }

export async function start() {
  const disk = (await api.getSettings()) || {};
  settings = { ...DEFAULTS, ...disk };
  // a brand-new install starts in English; the first-run window lets the person switch to Persian
  if (!disk.langChosen && !disk.logoChosen && !disk.welcomed) settings.uiLang = 'en';
  // the UI language is fixed for the window's lifetime, so it must be set before anything is drawn
  setLang(settings.uiLang);
  buildLayout();
  paintBrand();
  settings.recent = (settings.recent || []).map((r) => (typeof r === 'string' ? { path: r, time: 0 } : r)).slice(0, RECENT_MAX);
  customThemes = await api.customThemes();
  applyTheme();
  // the window is shown only now, once its theme is on (two frames: styles applied and painted)
  requestAnimationFrame(() => requestAnimationFrame(() => api.painted && api.painted()));
  document.addEventListener('keydown', onKey, true);
  installKeyboardLang(api);
  installFieldDirection();
  setupFindInputs();
  setupDnD();
  setupImageFit();
  setupPaste();

  const rd = await api.ready();
  const startupFiles = Array.isArray(rd) ? rd : rd.files;
  winRole = (rd && rd.role) || 'main';
  if (rd && rd.alwaysOnTop) { document.body.classList.add('on-top'); }
  paintPin();
  api.info().then((i) => { appInfo = i; }).catch(() => {});
  if (api.onUpdateState) { api.onUpdateState((u) => onUpdateState(u)); api.updateState().then((u) => onUpdateState(u, true)).catch(() => {}); }
  onTelegramChange(onTelegramState);
  const telegramReady = startTelegram(openTelegramSettings, writeDraft);
  api.onReceiveTab((p, at) => { receiving = receiving.then(() => receiveTabs(p, at)).catch(() => {}); });
  api.onReopenTab((tab) => { void reopenTab(tab); });
  api.onGiveBack((request, ids) => { void giveBack(ids).catch(() => {}).finally(() => { void api.gaveBack(request); }); });
  setClosedState(rd.closed);
  api.onClosedState(setClosedState);
  api.onDragHover((p) => onDragHover(p));
  api.onMergeInto((m) => mergeInto(m));
  api.onDragDone(() => { windowDrag = false; document.body.classList.remove('tab-drop'); clearDropMarks(); });
  if (rd && rd.dragging) windowDrag = true;
  api.onSetRole((r) => { winRole = r; saveSession(); });
  if (api.onStripMenu) api.onStripMenu((x, y) => stripMenu(x, y));
  await telegramReady; // the tabs that come back ask it where they are kept
  const restore = rd && rd.payload && rd.payload.restore;
  if (restore) {
    // the main process hands each window its part of the last session
    const { reopened } = rd.payload;
    // of a closed window, a document may also have been closed again in the window that kept it meanwhile
    const drafts = reopened ? await api.draftList() : await openDrafts();
    await restoreWindow(restore, drafts, winRole === 'main' ? new Set(rd.payload.claimed || []) : null);
    if (winRole === 'main') forgetMissingDraftMeta(drafts);
    if (reopened) {
      for (const t of tabs) if (t.draftId && t.dirty) await writeDraft(t); // open again, so no longer among the closed ones
      if (reopened.last) await reopenTab(reopened.last);
    }
    // a window whose files are all gone does not come back empty
    if (winRole !== 'main' && !tabs.length) { await api.closeNow(); return; }
  } else if (winRole !== 'main') {
    await receiveTabs(rd.payload || []);
  } else {
    // no session to restore (or restoring is off): unsaved documents still come back
    const drafts = await openDrafts();
    await restoreWindow({ tabs: [] }, drafts, new Set());
    forgetMissingDraftMeta(drafts);
  }
  for (const f of startupFiles || []) await openPath(f);
  applyCompact();
  booted = true;
  for (const f of earlyOpen.splice(0)) await openPath(f);
  void askChangedOutside();
  // first run: the app language first (English unless the person picks Persian), then the app icon
  if (!settings.langChosen) {
    if (!settings.welcomed && !settings.logoChosen && winRole === 'main' && !tabs.length) {
      const lang = await firstRunLanguage(settings.uiLang);
      settings.langChosen = true;
      if (lang !== settings.uiLang) { settings.uiLang = lang; await api.setSettings(settings); location.reload(); return; }
    }
    settings.langChosen = true;
    persistSettings();
  }
  if (!tabs.length) await newTab({ content: settings.welcomed ? '' : tr('welcome.doc') });
  else if (!activeId) activateTab(tabs[0].id);
  if (!settings.welcomed) { settings.welcomed = true; persistSettings(); }
  if (settings.logo && !LOGOS.some((l) => l.id === settings.logo)) updateSettings({ logo: '08' }); // an icon that was removed
  if (!settings.logoChosen && winRole === 'main') setTimeout(() => openLogoPicker(true), 400);
  else if (!settings.memeLogosOffered && winRole === 'main' && LOGOS.some((l) => l.fun)) setTimeout(() => openMemeLogos(), 900);
  applyAll();
  api.booted();
  // warm up what Settings needs, so its first opening is instant
  // (the font list needs a click or key press: ask with the first one, long before Settings opens)
  const warm = () => { document.removeEventListener('pointerdown', warm, true); document.removeEventListener('keydown', warm, true); loadSystemFonts(); };
  document.addEventListener('pointerdown', warm, true);
  document.addEventListener('keydown', warm, true);
}
