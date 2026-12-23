// Version history panel
import { diffLines } from 'diff';
import { el, ICON, fa, faTime, faDay, faDayRel, faClock, modal, toast } from './ui.js';
import { dirOfText } from './text-direction.js';
import { isolatePhrases } from './ltr-isolate.js';
import { docKey } from './drafts.js';
import { t } from './i18n.js';

const KIND = {
  save: 'history.kind.save', auto: 'history.kind.auto', open: 'history.kind.open',
  restore: 'history.kind.restore', manual: 'history.kind.manual', external: 'history.kind.external', ai: 'history.kind.ai',
};

export function createHistoryPanel(root, { getTab, getContent, restore, snapshotNow, ai = null }) {
  let versions = [];
  let selected = null;
  let compare = 'current'; // 'current' | 'prev'
  let cache = new Map();

  const list = el('div', { class: 'h-list' });
  const diffBox = el('div', { class: 'h-diff' });
  const segCur = el('button', { class: 'on', onclick: () => setCompare('current') }, t('history.diffCurrent'));
  const segPrev = el('button', { onclick: () => setCompare('prev') }, t('history.diffPrev'));
  const btnRestore = el('button', { class: 'hb primary', onclick: doRestore }, t('common.restore'));
  const btnLabel = el('button', { class: 'hb', onclick: doLabel }, t('history.label'));
  const btnCopy = el('button', { class: 'hb', onclick: doCopy }, t('common.copy'));
  const btnDel = el('button', { class: 'hb danger', onclick: doDelete }, t('common.delete'));
  const seg = el('div', { class: 'seg' }, segCur, segPrev);
  const actions = el('div', { class: 'h-actions' }, btnRestore, btnLabel, btnCopy, el('span', { class: 'grow' }), btnDel);
  const detail = el('div', { class: 'h-detail' }, seg, diffBox, actions);
  // two views: the saved versions, and the assistant's changes in this file (with their markers)
  let view = 'versions';
  const vTabs = el('div', { class: 'h-tabs', role: 'tablist', hidden: !ai });
  const aiBox = el('div', { class: 'h-ai', hidden: true });
  const snapBtn = el('button', { class: 'hb', onclick: async () => { const r = await snapshotNow(); if (r) refresh(); } }, t('history.saveVersion'));
  const paintTabs = () => {
    if (!ai) return;
    const n = ai.count(getTab());
    vTabs.replaceChildren(
      el('button', { class: view === 'versions' ? 'on' : '', role: 'tab', 'aria-selected': String(view === 'versions'), onclick: () => setView('versions') }, t('history.tabVersions')),
      el('button', { class: view === 'ai' ? 'on' : '', role: 'tab', 'aria-selected': String(view === 'ai'), onclick: () => setView('ai') },
        el('span', { class: 'ic', html: ai.icon() }), t('history.tabAiChanges', { name: ai.name() }), n ? el('span', { class: 'n' }, fa(n)) : null));
  };
  function setView(v) {
    view = v;
    paintTabs();
    const isAi = v === 'ai';
    list.hidden = isAi; aiBox.hidden = !isAi; snapBtn.hidden = isAi;
    if (isAi) { detail.style.display = 'none'; paintAi(); } else refresh();
  }
  function paintAi() { if (view === 'ai' && visible()) aiBox.replaceChildren(...ai.render(getTab(), paintAi)); }
  root.append(
    el('div', { class: 'h-head' }, el('span', { class: 'grow' }, t('history.title')),
      snapBtn,
      el('button', { class: 'icon-btn', title: t('common.close'), html: ICON.x, onclick: () => hide() })),
    vTabs, list, aiBox, detail);

  function visible() { return !root.hidden; }
  function hide() { root.hidden = true; root.dispatchEvent(new Event('toggle')); }
  async function show() { root.hidden = false; root.dispatchEvent(new Event('toggle')); await refresh(); }
  /** opens the panel with one version selected (e.g. «the version before this AI change») */
  async function showAt(id) { selected = id; if (view !== 'versions') { view = 'versions'; list.hidden = false; aiBox.hidden = true; snapBtn.hidden = false; } if (visible()) await refresh(); else await show(); }
  /** the assistant's changes changed (added, reverted, cleared) */
  function refreshAi() { paintTabs(); paintAi(); }

  async function read(id) {
    const tab = getTab();
    if (!cache.has(id)) cache.set(id, await window.api.historyRead(docKey(tab), id));
    return cache.get(id);
  }

  async function refresh() {
    if (!visible()) return;
    paintTabs();
    if (view === 'ai') { paintAi(); return; }
    const tab = getTab();
    list.innerHTML = '';
    diffBox.innerHTML = '';
    cache = new Map();
    detail.style.display = 'none';
    if (!tab || (!tab.path && !getContent().trim())) {
      list.append(el('div', { class: 'h-empty' }, t('history.unsavedHint')));
      return;
    }
    versions = await window.api.historyList(docKey(tab));
    if (!versions.length) {
      list.append(el('div', { class: 'h-empty' }, t('history.empty')));
      return;
    }
    let day = '';
    versions.forEach((v, i) => {
      const d = faDayRel(v.time);
      if (d !== day) { day = d; list.append(el('div', { class: 'h-day' }, d)); }
      const prev = versions[i + 1];
      const delta = prev ? v.size - prev.size : v.size;
      const item = el('button', { class: 'h-item' + (selected === v.id ? ' sel' : ''), 'data-id': v.id, title: t('history.itemTip', { day: faDay(v.time), time: faTime(v.time), size: fa(v.size) }), onclick: () => select(v.id) },
        el('span', { class: 'h-time' }, faClock(v.time)),
        el('span', { class: 'h-kind' + (v.kind === 'ai' ? ' ai' : '') }, KIND[v.kind] ? t(KIND[v.kind]) : v.kind),
        el('span', { class: 'h-label', dir: dirOfText(v.label || '') || 'auto' }, v.label || ''),
        el('span', { class: 'h-delta ' + (delta > 0 ? 'plus' : delta < 0 ? 'minus' : 'zero'), dir: 'ltr' }, delta > 0 ? `+${fa(delta)}` : delta < 0 ? `−${fa(-delta)}` : fa(0)));
      list.append(item);
    });
    if (!selected || !versions.find((v) => v.id === selected)) selected = versions[0].id;
    select(selected);
  }

  async function select(id) {
    selected = id;
    list.querySelectorAll<HTMLElement>('.h-item').forEach((n) => n.classList.toggle('sel', n.dataset.id === id));
    detail.style.display = '';
    const idx = versions.findIndex((v) => v.id === id);
    const text = await read(id);
    let base;
    if (compare === 'current') base = getContent();
    else base = versions[idx + 1] ? await read(versions[idx + 1].id) : '';
    // show what changes FROM this version TO the comparison target
    renderDiff(compare === 'current' ? text : base, compare === 'current' ? base : text);
  }

  function renderDiff(oldText, newText) {
    diffBox.innerHTML = '';
    const parts = diffLines(oldText, newText);
    if (parts.every((p) => !p.added && !p.removed)) {
      diffBox.append(el('div', { class: 'h-empty' }, compare === 'current' ? t('history.sameAsCurrent') : t('history.sameAsPrev')));
      return;
    }
    const CTX = 3;
    const line = (cls, mark, text) => {
      const words = el('span', { class: 'tx', dir: dirOfText(text) || 'auto' }, text);
      isolatePhrases(words, { raw: true });
      return el('div', { class: 'ln ' + cls }, el('span', { class: 'mk' }, mark), words);
    };
    parts.forEach((p, i) => {
      const lines = p.value.replace(/\n$/, '').split('\n');
      if (p.added || p.removed) {
        lines.forEach((l) => diffBox.append(line(p.added ? 'ins' : 'del', p.added ? '+' : '−', l)));
        return;
      }
      const first = i === 0, last = i === parts.length - 1;
      if (lines.length <= CTX * 2 + 1) {
        lines.forEach((l) => diffBox.append(line('ctx', '', l)));
        return;
      }
      const head = first ? [] : lines.slice(0, CTX);
      const tail = last ? [] : lines.slice(-CTX);
      head.forEach((l) => diffBox.append(line('ctx', '', l)));
      diffBox.append(el('div', { class: 'gap' }, t('history.unchangedLines', { n: fa(lines.length - head.length - tail.length) })));
      tail.forEach((l) => diffBox.append(line('ctx', '', l)));
    });
  }

  function setCompare(c) {
    compare = c;
    segCur.classList.toggle('on', c === 'current');
    segPrev.classList.toggle('on', c === 'prev');
    if (selected) select(selected);
  }

  async function doRestore() {
    const v = versions.find((x) => x.id === selected);
    if (!v) return;
    const ok = await modal({
      title: t('history.restoreTitle'),
      text: t('history.restoreText', { time: faTime(v.time) }),
      buttons: [{ label: t('common.cancel'), value: false }, { label: t('common.restore'), value: true, primary: true }],
    });
    if (!ok) return;
    await restore(await read(v.id));
    toast(t(getTab().path ? 'history.restoredToast' : 'history.restoredShort'), 4000, null, 'ok');
    refresh();
  }
  async function doLabel() {
    const v = versions.find((x) => x.id === selected);
    if (!v) return;
    const name = await modal({ title: t('history.labelTitle'), input: v.label || '', buttons: [{ label: t('common.cancel'), value: null }, { label: t('common.save'), primary: true }] });
    if (name == null) return;
    await window.api.historyLabel(docKey(getTab()), v.id, name.trim());
    refresh();
  }
  async function doCopy() {
    await navigator.clipboard.writeText(await read(selected));
    toast(t('history.copiedToast'), 'ok');
  }
  async function doDelete() {
    const ok = await modal({ title: t('history.deleteTitle'), text: t('history.deleteText'), buttons: [{ label: t('common.cancel'), value: false }, { label: t('common.delete'), value: true, danger: true }] });
    if (!ok) return;
    await window.api.historyDelete(docKey(getTab()), selected);
    selected = null;
    refresh();
  }

  return { show, showAt, hide, visible, refresh, refreshAi, toggle: () => (visible() ? hide() : show()) };
}
