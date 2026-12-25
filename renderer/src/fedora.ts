// Fedora: the AI assistant (name and icon can be changed by the user).
// - menu on the selection toolbar (and Ctrl+J): clean up, tone, shorter, longer, explain, or a free instruction
// - every change is shown as a word diff first (accept / reject / refine), unless the user turned that off
// - an accepted change is one undo step, a version «هوش مصنوعی» in the history, and a small marker beside
//   the text that stays after the file is closed (kept beside the version history, not in the file)
// - questions get an answer card (copy, insert below, follow-up questions) instead of a diff
// - an untitled tab with enough text gets name suggestions, offered when it is renamed
import { diffArrays } from 'diff';
import { Plugin, PluginKey } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose } from '@milkdown/kit/utils';
import { closeHistory } from '@milkdown/kit/prose/history';
import { Slice } from '@milkdown/kit/prose/model';
import { modal } from './dialog.js';
import { messageCard, messageRow } from './file-row.js';
import { notice } from './notice.js';
import type { NoticeAction } from './notice.js';
import { retryAction } from './toast.js';
import { SEND_ICON } from './telegram.js';
import { el, ICON, fa, relTime } from './ui.js';
import { isolateAll, isolatePhrases, orderText } from './ltr-isolate.js';
import { markedText } from './marked-text.js';
import { dirOfText } from './text-direction.js';
import { getView, markdownOf, markdownOfNode, markdownOfDoc, parseMarkdown, setMarkdown, documentMarkdown } from './editor.js';
import { LANGS } from './translate.js';
import { newAiMarkId, newAiRunId } from './ids.js';
import { closestFrom } from './dom.js';
import { docKey } from './drafts.js';
import { askForMore, wholeWords, withMore } from './cut-answer.js';
import type { AiMessage, AnswerRequest, AssistantHost, Card, Character, CharacterPatch, Job, JobResult, MenuOptions, OutputProgress, PopElement, Review } from './fedora-types.js';
import { MAX_BAR, descOf, isSkill, promptIcon } from './fedora-prompts.js';
import { t as tr, getLang, langDir } from './i18n.js';
import FEDORA_FACE from './chars/fedora-face.webp?url';
import FEDORA_FULL from './chars/fedora-full.webp?url';

/** word diff that works for Persian too (the library's word rule only knows Latin letters):
 *  words and the spaces between them are compared as whole tokens */
function wordDiff(a, b) {
  const tok = (s) => String(s).split(/(\s+)/).filter((x) => x !== '');
  const ta = tok(a); const tb = tok(b);
  if (ta.length + tb.length > 4000) return null;
  const parts = diffArrays(ta, tb, { maxEditLength: Math.max(60, Math.round((ta.length + tb.length) * 0.6)), timeout: 150 });
  if (!parts) return null;
  // mostly different (a translation, a full rewrite): word marks would only be noise
  const changed = parts.filter((p) => p.added || p.removed).reduce((n, p) => n + p.value.length, 0);
  if (changed > (ta.length + tb.length) * 0.85) return null;
  const out = [];
  for (const p of parts) {
    const value = p.value.join('');
    const last = out[out.length - 1];
    if (last && !!last.added === !!p.added && !!last.removed === !!p.removed) last.value += value;
    else out.push({ value, added: !!p.added, removed: !!p.removed });
  }
  // a removed word directly followed by its replacement reads better with the shared space outside
  return out;
}
// characters from games, films and series (2B, 9S, Motoko): bundled with the app, the folder is in the repository
const PERSONAL = import.meta.glob('./chars/personal/*.webp', { eager: true, query: '?url', import: 'default' });

// ---------- name and icon ----------
export const S = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const AI_ICONS = [
  ['ai.icon.magicStar', 'M10.5 4l1.6 4.4L16.5 10l-4.4 1.6L10.5 16l-1.6-4.4L4.5 10l4.4-1.6zM17.5 14.5l.8 2.2l2.2.8l-2.2.8l-.8 2.2l-.8-2.2l-2.2-.8l2.2-.8z'],
  ['ai.icon.star', 'M12 3.5l2.6 5.3l5.9.9l-4.25 4.1l1 5.8L12 16.9l-5.25 2.7l1-5.8L3.5 9.7l5.9-.9z'],
  ['ai.icon.bulb', 'M9.5 18.5h5M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2v.5h5V16c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z'],
  ['ai.icon.feather', 'M5 19L15.5 8.5M19.5 4.5C13 4.5 7 9 7 17h4c5.5 0 8.5-6 8.5-12.5zM8.5 15.5h5'],
  ['ai.icon.moon', 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
  ['ai.icon.robot', 'M12 4v3M7 7h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM9.5 12.5h.01M14.5 12.5h.01M9.5 16h5'],
  ['ai.icon.chat', 'M8 10.5h.01M12 10.5h.01M16 10.5h.01M4 7.5C4 5 5.5 4 8 4h8c2.5 0 4 1 4 3.5v5C20 15 18.5 16 16 16h-2.5L9 20v-4H8c-2.5 0-4-1-4-3.5z'],
  ['ai.icon.heart', 'M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z'],
];
const I = {
  clean: S('M5 19l9-9M14 4l1 2.5L17.5 7.5L15 8.5L14 11L13 8.5L10.5 7.5L13 6.5zM19 12l.6 1.4L21 14l-1.4.6L19 16l-.6-1.4L17 14l1.4-.6z'),
  tone: S('M8 17h8M4 7.5C4 5 5.5 4 8 4h8c2.5 0 4 1 4 3.5v5C20 15 18.5 16 16 16h-2.5L9 20v-4H8c-2.5 0-4-1-4-3.5z'),
  shorter: S('M4 8h16M4 12h10M4 16h6'),
  longer: S('M4 6h16M4 10h16M4 14h16M4 18h10'),
  explain: S('M12 17v.01M12 13.5c0-2 2.5-2 2.5-4a2.5 2.5 0 0 0-5 0M21.25 12a9.25 9.25 0 1 1-18.5 0a9.25 9.25 0 0 1 18.5 0z'),
  send: S('M15.83 8.17L10.11 13.96L3.6 9.89C2.67 9.3 2.86 7.89 3.92 7.58L19.37 3.05C20.34 2.77 21.23 3.67 20.95 4.64L16.37 20.09C16.06 21.14 14.65 21.33 14.07 20.4L10.11 13.96'),
  translate: S('M3 5.5h9M7.5 3.5v2M5 5.5c.9 3.2 3.2 5.8 6.5 7.3M10 5.5c-.9 3.2-3.2 5.8-6.5 7.3M12.5 20.5l4-9l4 9M13.8 17.5h5.4'),
  sub: S('M15.5 5l-7 7l7 7'),
  stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/></svg>',
  undo: S('M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11'),
  below: S('M12 5v11M7.5 11.5L12 16l4.5-4.5M5 20h14'),
  ext: S('M14 4h6v6M20 4l-8.5 8.5M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'),
};

let C = null; // the app's context, set by initFedora
const set = () => C.settings();
/** for the assistant's settings pages */
export const assistantHost = (): AssistantHost => C;
// ---------- the assistant's character: a face for small places, a full figure for big moments ----------
const pc = (n) => PERSONAL['./chars/personal/' + n + '.webp'];
export const CHARS: Character[] = [
  { id: 'fedora', get name() { return tr('ai.defaultName'); }, face: FEDORA_FACE, full: FEDORA_FULL },
  pc('2b-face') ? { id: '2b', name: '2B', face: pc('2b-face'), full: pc('2b-full') || pc('2b-face') } : null,
  pc('9s-face') ? { id: '9s', name: '9S', face: pc('9s-face'), full: pc('9s-full') || pc('9s-face') } : null,
  pc('motoko-face') ? { id: 'motoko', get name() { return tr('ai.char.motoko'); }, face: pc('motoko-face'), full: pc('motoko-full') || pc('motoko-face') } : null,
].filter(Boolean);
/** the chosen character; { id: 'plain' } is the simple icon (earlier versions: a picked or uploaded icon) */
export function charOf(st = set()): Character {
  let id = st.aiChar;
  if (!id) id = st.aiIconCustom ? 'own' : (st.aiIcon | 0) ? 'plain' : 'fedora';
  if (id === 'plain') return { id: 'plain' };
  if (id === 'own') {
    const face = st.aiCharFace || st.aiIconCustom;
    return face ? { id: 'own', name: '', face, full: st.aiCharFull || face, own: true } : { id: 'plain' };
  }
  return CHARS.find((c) => c.id === id) || CHARS[0];
}
export const aiName = (st = set()) => String(st.aiName || '').trim() || charOf(st).name || (charOf(st).own ? tr('ai.assistantGeneric') : tr('ai.defaultName'));
export const imgHTML = (src: string, cls: string) => `<img class="${cls}" src="${src}" alt="" draggable="false">`;
/** the full figure (or the face when there is none, or the plain icon) */
export function fullHTML(st = set(), cls = '') {
  const c = charOf(st);
  return c.face ? imgHTML(c.full || c.face, 'fd-face ' + cls) : `<span class="fd-plainfig ${cls}">${aiIconHTML(st)}</span>`;
}
export function aiIconHTML(st = set()) {
  const ch = charOf(st);
  if (ch.face) return imgHTML(ch.face, 'fd-face');
  const d = (AI_ICONS[st.aiIcon | 0] || AI_ICONS[0])[1];
  return S(d);
}
/** the toolbar button: icon + name; the name is painted again when it changes.
 * Milkdown passes toolbar icons through DOMPurify, which drops file: image URLs (the installed app),
 * so the face goes in as a background image instead of an <img>. */
function toolbarInner(st = set()) {
  const ch = charOf(st);
  if (!ch.face) return aiIconHTML(st);
  return `<span class="fd-face fd-face-bg" role="img" style="background-image:url('${String(ch.face).replace(/'/g, '%27')}')"></span>`;
}
export const toolbarIcon = () => `<span class="fd-tbi">${toolbarInner()}</span>`;
export function paintBrand() {
  // the whole assistant can be switched off; its name beside the face is optional
  document.body.classList.toggle('no-ai', !aiOn());
  document.body.classList.toggle('ai-noname', set().aiShowName === false);
  document.querySelectorAll('.fd-tbi:not(.pr)').forEach((n) => { n.innerHTML = toolbarInner(); });
  document.querySelectorAll('.fd-tbn, #btn-fedora .nm').forEach((n) => { n.textContent = aiName(); });
  document.querySelectorAll('#btn-fedora .ic').forEach((n) => { n.innerHTML = aiIconHTML(); });
  document.querySelectorAll<HTMLElement>('.fd-work-tx').forEach((n) => { if (n.dataset.kind) n.textContent = workText(n.dataset.kind); });
  document.querySelectorAll('.fd-workfig').forEach((n) => { n.innerHTML = fullHTML(set(), 'fd-bob'); });
  document.querySelectorAll<HTMLElement>('[data-toolbar-item="nv-ai"]').forEach((n) => { n.setAttribute('aria-label', aiName()); n.title = `${aiName()} (Ctrl+J)`; });
}
// ---------- "{name} is ...ing": one shape for every job that is running ----------
const WORK_KEY = { rewrite: 'ai.working.rewrite', summary: 'ai.working.summary', translate: 'ai.working.translate', explain: 'ai.working.explain', think: 'ai.working.think', prompt: 'ai.working.prompt', waiting: 'ai.working.waiting' };
export const workText = (kind) => tr(WORK_KEY[kind] || WORK_KEY.think, { name: aiName() });
const dots = () => el('span', { class: 'fd-dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'));
/** the full figure, bobbing, inside a pulsing ring */
const workFig = (size = 44) => el('span', { class: 'fd-wring', style: `width:${size}px;height:${size}px` }, el('span', { class: 'fd-workfig', html: fullHTML(set(), 'fd-bob') }));
const workLine = (kind) => [el('span', { class: 'fd-work-tx', 'data-kind': kind }, workText(kind)), dots()];
/** the floating «in progress» bar at the bottom centre of a tab; returns a function that removes it */
/** what is being written for each tab: closing the tab ends it like the «stop» button */
const works = new WeakMap<object, Set<() => void>>();
function addWork(t, stop: () => void): () => void {
  const running = works.get(t) ?? new Set();
  works.set(t, running.add(stop));
  return () => { running.delete(stop); };
}
export function stopWorks(t) { for (const stop of [...works.get(t) ?? []]) stop(); }
function startWork(t, kind, stop) {
  if (!t || !t.pane) return () => {};
  const over = addWork(t, () => { if (stop) stop(); });
  const bar = el('div', { class: 'fd-workbar', role: 'status', 'aria-live': 'polite' }, workFig(44), ...workLine(kind),
    el('button', { class: 'fd-btn sm', onclick: () => stop && stop() }, tr('common.stop')));
  floatBox(t).append(bar);
  return () => { over(); bar.remove(); };
}
/** while every model is busy, the bar of `startWork` says so instead of what is being done */
function sayWaiting(t, waiting: boolean) {
  t.pane?.querySelectorAll('.fd-workbar .fd-work-tx').forEach((line: HTMLElement) => { line.textContent = workText(waiting ? 'waiting' : line.dataset.kind); });
}
/** the short model name for the chat header */
const modelShort = () => {
  const m = String(cfgOf().model || '').replace(/^models\//, '');
  return m.replace(/^gemini-/, 'Gemini ').replace(/-latest$/, '').replace(/-/g, ' ').replace(/\b(\w)/g, (x) => x.toUpperCase());
};
/** the head of a chat card: face, name and what it is doing; a click opens the quick character switch */
function charHead(sub, onSwitched) {
  const b = el('button', { class: 'fd-chd', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': tr('ai.char.switchLabel') },
    el('span', { class: 'fc', html: aiIconHTML() }),
    el('span', { class: 'tx' }, el('b', {}, aiName()), el('small', {}, [sub && markedText(sub, langDir()), modelShort()].filter(Boolean).join(' · '))),
    CHARS.length + (charOf().own ? 1 : 0) > 1 ? el('span', { class: 'cv', html: ICON.chevDown }) : null);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (CHARS.length + (charOf().own ? 1 : 0) < 2) return;
    const old = b.parentNode.querySelector('.fd-chmenu');
    if (old) { old.remove(); b.setAttribute('aria-expanded', 'false'); return; }
    const st = set();
    const list = [...CHARS];
    if (st.aiCharFace || st.aiIconCustom) list.push({ id: 'own', name: (st.aiChar === 'own' && st.aiName) || tr('ai.char.own'), face: st.aiCharFace || st.aiIconCustom });
    const curId = charOf().id;
    const menu = el('div', { class: 'fd-chmenu', role: 'menu', 'aria-label': tr('ai.char.title') },
      list.map((c) => el('button', { class: 'mi' + (c.id === curId ? ' on' : ''), role: 'menuitemradio', 'aria-checked': String(c.id === curId),
        onclick: () => { pickChar(c.id); menu.remove(); onSwitched && onSwitched(); } },
        el('span', { class: 'fc', html: imgHTML(c.face, 'fd-face') }), el('span', { class: 't' }, c.name), c.id === curId ? el('span', { class: 'ck', html: ICON.check }) : null)),
      el('div', { class: 'sep' }),
      el('div', { class: 'ft' }, el('span', {}, tr('ai.char.onlyLookChanges')), el('button', { class: 'fd-link', onclick: () => { closeFedora(); C.openSettings('ai.character'); } }, tr('ai.char.manage'))));
    b.after(menu);
    b.setAttribute('aria-expanded', 'true');
    const off = (ev) => { if (!menu.contains(ev.target) && ev.target !== b) { menu.remove(); b.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', off, true); } };
    document.addEventListener('mousedown', off, true);
  });
  return b;
}
/** choosing a character also takes its name (the name stays editable in the settings) */
export function pickChar(id) {
  const c = CHARS.find((x) => x.id === id);
  const st = set();
  const patch: CharacterPatch = { aiChar: id };
  if (c) patch.aiName = c.name;
  else if (id === 'own') patch.aiName = st.aiCharName || '';
  else if (id === 'plain') patch.aiName = tr('ai.defaultName');
  C.updateSettings(patch);
  paintBrand();
}
// ---------- service config ----------
const OPENAI_URL = 'https://api.openai.com/v1';
export const GEMINI_DEFAULT = { model: 'gemini-flash-latest', fallback: 'gemini-flash-lite-latest' };
export function cfgOf(st = set()) {
  const oai = st.aiProvider === 'oai';
  if (st.aiProvider === 'anthropic') {
    return { provider: 'anthropic', baseUrl: '', model: String(st.aiClaudeModel || '').trim(), fallback: String(st.aiClaudeFallback || '').trim(), extra: [] };
  }
  // OpenAI itself: the OpenAI-compatible path with its own address, key and models
  if (st.aiProvider === 'openai') {
    return { provider: 'oai', baseUrl: OPENAI_URL, model: String(st.aiOpenaiModel || '').trim(), fallback: String(st.aiOpenaiFallback || '').trim(), extra: [] };
  }
  return {
    provider: oai ? 'oai' : 'gemini',
    baseUrl: oai ? String(st.aiBaseUrl || '').trim() : '',
    model: oai ? String(st.aiOaiModel || '').trim() : (st.aiModel || GEMINI_DEFAULT.model),
    fallback: oai ? String(st.aiOaiFallback || '').trim() : (st.aiFallback === '' ? '' : (st.aiFallback || GEMINI_DEFAULT.fallback)),
    // when both are busy, Gemini's lighter models usually still answer
    extra: oai ? [] : ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  };
}

// ---------- running a job ----------
let jobSeq = 0;
const live = new Map(); // id -> { onDelta, resolve }
let listening = false;
/** an image address in a reply that was not in what was sent becomes a plain link: the picture would be
 *  fetched from that server the moment it is shown, and the address could carry text from the document */
function safeImages(text, sent) {
  const ok = (u) => !/^(https?:)?\/\//i.test(u) || sent.includes(u);
  const imgWord = tr('editor.slash.image');
  return String(text)
    .replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?([^)]*)\)/g, (m, alt, u) => (ok(u) ? m : `[${alt || imgWord}](${u})`))
    .replace(/<img\b[^>]*\bsrc\s*=\s*["']?([^"'\s>]+)["']?[^>]*>/gi, (m, u) => (ok(u) ? m : `[${imgWord}](${u})`));
}

/**
 * Streams one reply. onDelta(text so far); onWaiting(true) when every model is busy and it waits to try again, then
 * onWaiting(false). Resolves { text, model, fallback } or rejects with { kind, ... }. Returns { promise, cancel }.
 */
export function runJob(job, onDelta?: (text: string) => void, onWaiting?: (waiting: boolean) => void): Job {
  const sent = [job.system || '', ...(job.messages || []).map((m) => m.text || '')].join('\n');
  if (onDelta) { const raw = onDelta; onDelta = (txt) => raw(safeImages(txt, sent)); }
  if (!listening) {
    listening = true;
    C.api.onAiChunk((id, msg) => {
      const j = live.get(id);
      if (!j) return;
      if (msg.again) { j.text = ''; return; }
      if (!!msg.waiting !== j.waiting) { j.waiting = !!msg.waiting; j.onWaiting?.(j.waiting); }
      if (msg.waiting) return;
      if (msg.delta) { j.text += msg.delta; j.onDelta && j.onDelta(j.text); return; }
      live.delete(id);
      if (msg.done) j.resolve({ text: safeImages(msg.text || '', j.sent), model: msg.model, fallback: msg.fallback, cut: msg.cut });
      else if (msg.cancelled) j.reject({ kind: 'cancelled' });
      else j.reject(msg.error || { kind: 'offline' });
    });
  }
  const id = newAiRunId(++jobSeq);
  let resolve; let reject;
  const promise = new Promise<JobResult>((a, b) => { resolve = a; reject = b; });
  live.set(id, { text: '', sent, waiting: false, onDelta, onWaiting, resolve, reject });
  if (!cfgOf().model) { live.delete(id); setTimeout(() => reject({ kind: 'nomodel' }), 0); return { promise, cancel: () => {} }; }
  C.api.aiRun(id, cfgOf(), job).catch((e) => { live.delete(id); reject({ kind: 'offline', message: String(e) }); });
  return { promise, cancel: () => C.api.aiCancel(id) };
}

/** how many times the rest of one answer is asked for */
const MORE_PARTS = 4;
/**
 * runJob for work on a whole document, which has no card to press «continue» in: an answer that reached the model's
 * limit is continued by itself, and a busy model is waited for longer
 */
function runWhole(piece, onDelta?: (text: string) => void, onWaiting?: (waiting: boolean) => void): Job {
  const request = { ...piece, patient: true };
  let job = runJob(request, onDelta, onWaiting);
  let stopped = false;
  const whole = async (): Promise<JobResult> => {
    let result = await job.promise;
    for (let more = 0; result.cut === 'limit' && result.text.trim() && more < MORE_PARTS && !stopped; more++) {
      const sofar = wholeWords(result.text);
      job = runJob({ ...request, messages: askForMore(request.messages, sofar) }, onDelta && ((text) => onDelta(withMore(sofar, text))), onWaiting);
      const next = await job.promise;
      result = { ...next, text: withMore(sofar, next.text) };
    }
    if (stopped) throw { kind: 'cancelled' };
    if (result.cut) throw { kind: 'cut' };
    return result;
  };
  return { promise: whole(), cancel: () => { stopped = true; return job.cancel(); } };
}

/** localized text for an error; actions: [{ label, run }] */
export function errorText(e, retry): [title: string, text: string, actions: NoticeAction[]] {
  const st = set();
  const gem = cfgOf(st).provider === 'gemini';
  const goSet = { label: tr('ai.err.openSettings'), icon: ICON.settings, run: () => C.openSettings('ai.service') };
  const retryAct = { label: tr('common.tryAgain'), icon: ICON.refresh, run: retry };
  const changeProv = { label: tr('ai.err.changeProvider'), icon: ICON.swap, run: () => C.openSettings('ai.service') };
  switch (e && e.kind) {
    case 'nokey': return [tr('ai.err.nokeyTitle'), tr('ai.err.nokeyText'), [goSet]];
    case 'badkey': return [tr('ai.err.badkeyTitle'), gem ? tr('ai.err.badkeyGemini') : tr('ai.err.badkeyOther'), [goSet]];
    case 'region': return [gem ? tr('ai.err.regionGemini') : tr('ai.err.regionOther'), tr('ai.err.regionText'), [retryAct, changeProv]];
    case 'quota': return e.day
      ? [tr('ai.err.quotaDayTitle'), tr('ai.err.quotaDayText'), [goSet]]
      : [tr('ai.err.quotaMinTitle'), tr('ai.err.quotaMinText'), [e.retry ? { ...retryAct, label: tr('ai.err.quotaMinRetry', { n: fa(e.retry) }) } : retryAct]];
    case 'notfree': return [tr('ai.err.notfreeTitle'), tr('ai.err.notfreeText'), [goSet]];
    case 'busy': return [tr('ai.err.busyTitle'), tr('ai.err.busyText'), [retryAct]];
    case 'nomodel': return [tr('ai.err.nomodelTitle'), tr('ai.err.nomodelText'), [goSet]];
    case 'model': return [tr('ai.err.modelTitle'), tr('ai.err.modelText'), [goSet]];
    case 'blocked': return e.input
      ? [gem ? tr('ai.err.blockedInGemini') : tr('ai.err.blockedInOther'), tr('ai.err.blockedInText'), [retryAct, changeProv]]
      : [tr('ai.err.blockedOutTitle'), tr('ai.err.blockedOutText'), [retryAct]];
    case 'url': return [tr('ai.err.urlTitle'), tr('ai.err.urlText'), [goSet]];
    case 'cut': return [tr('ai.err.cutTitle'), tr('ai.err.cutText'), [retryAct]];
    case 'http': return [tr('ai.err.blockedInOther'), tr('ai.err.httpText'), [retryAct, goSet]];
    case 'timeout': return [tr('ai.err.timeoutTitle'), tr('ai.err.timeoutText'), [retryAct]];
    default: return [tr('ai.err.offlineTitle'), tr('translate.connErrHint'), [retryAct]];
  }
}

// ---------- prompts ----------
const TONES = [
  ['formal', 'ai.tone.formal', 'ai.tone.formalDesc', 'formal (as in official letters and reports)'],
  ['admin', 'ai.tone.admin', 'ai.tone.adminDesc', 'administrative, as used in official organisational correspondence'],
  ['friendly', 'ai.tone.friendly', 'ai.tone.friendlyDesc', 'warm, friendly and casual'],
  ['polite', 'ai.tone.polite', 'ai.tone.politeDesc', 'polite and concise, like a short work message'],
  ['academic', 'ai.tone.academic', 'ai.tone.academicDesc', 'academic and precise'],
];
const LEVELS = [['simple', 'ai.level.simple'], ['medium', 'ai.level.medium'], ['expert', 'ai.level.expert']];
const LEVEL_EN = { simple: 'simple: everyday words, no jargon, as if to a curious teenager', medium: 'medium: clear, with the key terms briefly explained', expert: 'expert: precise terminology for a specialist reader' };

function langRule() {
  const l = set().aiLang || 'same';
  return l === 'fa' ? 'Write the answer in Persian.' : l === 'en' ? 'Write the answer in English.' : 'Write the answer in the same language as the user’s text.';
}
function editSystem() {
  return [
    `You are «${aiName()}», a writing assistant inside Fedo, a Markdown editor.`,
    'You get a piece of a Markdown document and an instruction.',
    'Reply with ONLY the new Markdown that replaces the piece: no explanation, no preface, no quotes, no code fences around it.',
    'Keep the language of the text (Persian stays Persian) unless the instruction asks for another language.',
    'Keep the Markdown formatting (bold, italic, links, lists, headings, inline code, tables) and everything the instruction does not touch.',
    'For Persian use standard orthography: half-spaces (ZWNJ) where they belong, Persian punctuation, Persian quotation marks only if the text already uses them.',
  ].join('\n');
}
function answerSystem(level, example) {
  return [
    `You are «${aiName()}», an assistant inside Fedo, a Markdown editor. The user selected part of a document.`,
    langRule(),
    'Use light Markdown: short paragraphs, bullet lists when they help, **bold** for key terms. No tables, no headings except the example heading below.',
    level ? `Explanation level: ${LEVEL_EN[level]}.` : '',
    example ? 'End with a line that is exactly "### مثال" (or "### Example" in English), followed by one short, concrete, everyday example.' : '',
    'Be concise. Do not repeat the question.',
  ].filter(Boolean).join('\n');
}
const FREE_SYSTEM_TAIL = [
  'The user gives a free instruction about the selected text.',
  'If it asks to change the text (rewrite, fix, translate, format, shorten, …) reply with a first line that is exactly [[EDIT]] and then ONLY the new Markdown.',
  'If it is a question or asks for information or an explanation, reply with a first line that is exactly [[ANSWER]] and then the answer in light Markdown.',
].join('\n');

const ACTIONS = {
  clean: { kind: 'rewrite', get label() { return tr('ai.action.clean'); }, instr: 'Fix typos, spelling, spacing, punctuation and half-spaces only. Keep every word, number and digit style exactly as written (do not turn words into digits or the other way round), and do not change the tone or meaning.' },
  shorter: { kind: 'rewrite', get label() { return tr('ai.action.shorter'); }, instr: 'Make it clearly shorter (about half) while keeping the key points and facts.' },
  longer: { kind: 'rewrite', get label() { return tr('ai.action.longer'); }, instr: 'Expand it with a little more detail and smoother flow, without inventing facts.' },
};
const toneAction = (t) => ({ kind: 'rewrite', label: tr('ai.tone.actionLabel', { tone: tr(t[1]) }), instr: `Rewrite it in a ${t[3]} tone. Keep the meaning and every fact.` });

// ---------- the document side ----------
/** the range to work on: the selection, widened to whole blocks when it crosses blocks */
function rangeOf(view) {
  const { from, to, empty } = view.state.selection;
  if (empty) return null;
  const doc = view.state.doc;
  const $a = doc.resolve(from);
  const $b = doc.resolve(to);
  if ($a.parent === $b.parent && $a.parent.isTextblock) {
    if ($a.parent.type.spec.code) return { code: true };
    return { from, to, inline: true };
  }
  const a = $a.depth >= 1 ? $a.before(1) : from;
  const b = $b.depth >= 1 ? $b.after(1) : to;
  return { from: a, to: b, inline: false };
}
const plainOfDoc = (doc) => doc.textBetween(0, doc.content.size, '\n', ' ').replace(/\n{3,}/g, '\n\n').trim();
const plainOfMd = (t, md) => { try { return plainOfDoc(parseMarkdown(t.crepe, md)); } catch { return md; } };
const cleanReply = (s, cut = false) => {
  let x = String(s || '').replace(/^\s*\[\[(EDIT|ANSWER)\]\]\s*\n?/, '');
  if (cut) x = x.replace(/^\s*```(?:markdown|md)[ \t]*\n/, ''); // its closing fence never came
  // a reply wrapped in a code fence by mistake
  const m = /^\s*```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/.exec(x);
  if (m) x = m[1];
  return x.trim();
};

/** replace the range with Markdown; returns the new { from, to } */
function replaceRange(t, r, md, tr0?) {
  const view = getView(t.crepe);
  const { state } = view;
  const doc = parseMarkdown(t.crepe, md);
  const tr = tr0 || state.tr;
  const P = state.schema.nodes.paragraph;
  const from = r.from;
  let to;
  if (r.inline && doc.childCount === 1 && doc.firstChild.type === P) {
    tr.replaceWith(r.from, r.to, doc.firstChild.content);
    to = r.from + doc.firstChild.content.size;
  } else if (r.inline) {
    // one sentence became several paragraphs: split the paragraph around it, the text before and after stays
    const n = tr.steps.length;
    tr.replace(r.from, r.to, new Slice(doc.content, 1, 1));
    to = tr.mapping.slice(n).map(r.to, 1);
  } else {
    tr.replaceWith(r.from, r.to, doc.content);
    to = r.from + doc.content.size;
  }
  return { tr, from, to };
}

// ---------- change markers ----------
const markKey = new PluginKey('nv-ai-marks');
export const marksPlugin = $prose(() => new Plugin({
  key: markKey,
  state: {
    init: () => ({ marks: [], focus: null, parked: [], sel: null }),
    apply(tr, prev) {
      const meta = tr.getMeta(markKey);
      let marks = prev.marks;
      let focus = prev.focus;
      let parked = prev.parked || [];
      let sel = prev.sel;
      if (sel && tr.docChanged) { const a = tr.mapping.map(sel.from, 1); const b = tr.mapping.map(sel.to, -1); sel = b > a ? { from: a, to: b } : null; }
      if (tr.docChanged && (marks.length || parked.length)) {
        const mapIt = (m) => ({ ...m, from: tr.mapping.map(m.from, 1), to: tr.mapping.map(m.to, -1) });
        const textAt = (m) => { try { return tr.doc.textBetween(m.from, m.to, '\n', ' ').trim(); } catch { return null; } };
        // undo puts the old text back: the marker steps aside, and comes back on redo
        const live = [];
        const park = [];
        for (const m of marks.map(mapIt)) {
          const txt = m.to > m.from ? textAt(m) : '';
          if ((txt === String(m.beforeText || '').trim() && txt !== String(m.afterText || '').trim()) || m.to <= m.from) park.push(m);
          else live.push(m);
        }
        // only an undo / redo brings a parked marker back, found again by its text
        const isHist = !!tr.getMeta('history$');
        for (const m of parked) {
          const r = isHist ? locate(tr.doc, m) : null;
          if (r) live.push({ ...m, ...r });
          else park.push(mapIt(m));
        }
        marks = live;
        parked = park.slice(-20);
      }
      if (meta) {
        if (meta.add) marks = [...marks, meta.add];
        if (meta.remove) marks = marks.filter((m) => m.id !== meta.remove);
        if (meta.set) { marks = meta.set; parked = []; }
        if ('focus' in meta) focus = meta.focus;
        if ('sel' in meta) sel = meta.sel;
      }
      if (focus && !marks.some((m) => m.id === focus)) focus = null;
      return marks === prev.marks && focus === prev.focus && parked === prev.parked && sel === prev.sel ? prev : { marks, focus, parked, sel };
    },
  },
  props: {
    decorations(state) {
      const { marks: all, focus, sel } = markKey.getState(state);
      const doc = state.doc;
      const decos = [];
      if (sel && sel.to <= doc.content.size) decos.push(Decoration.inline(sel.from, sel.to, { class: 'fd-selhl' }));
      const marks = set().aiMarks === false ? [] : all;
      if (!marks.length) return decos.length ? DecorationSet.create(doc, decos) : null;
      const byBlock = new Map();
      for (const m of marks) {
        if (m.from > doc.content.size) continue;
        const $p = doc.resolve(Math.min(m.from, doc.content.size));
        // a mark over whole blocks starts on the boundary before its first block
        let at = $p.depth >= 1 ? $p.before(1) : Math.min(m.from, doc.content.size);
        // inside the block's first line of text, so the marker lines up with the text, not the margin
        const top = doc.nodeAt(at);
        if (top && top.isTextblock) at += 1;
        else if (top) { let inner = null; top.descendants((n, pos) => { if (inner === null && n.isTextblock) inner = at + 1 + pos + 1; return inner === null; }); if (inner !== null) at = inner; }
        if (!byBlock.has(at)) byBlock.set(at, []);
        byBlock.get(at).push(m);
      }
      for (const [at, list] of byBlock) {
        const ids = list.map((m) => m.id).join(',');
        // the text block holding the marker becomes its positioning box, so the marker sits just outside the text
        const $in = doc.resolve(at);
        if ($in.parent.isTextblock && $in.depth >= 1) decos.push(Decoration.node($in.before(), $in.after(), { class: 'fd-rel' }));
        decos.push(Decoration.widget(at, () => {
          const b = el('button', { class: 'fd-mk', contenteditable: 'false', title: tr('ai.marks.countTip', { n: fa(list.length), name: aiName() }), 'aria-label': tr('ai.marks.countAria', { n: fa(list.length), name: aiName() }), 'data-ids': ids, html: aiIconHTML() });
          if (list.length > 1) b.append(el('span', { class: 'n' }, fa(list.length)));
          return el('span', { class: 'fd-gut', contenteditable: 'false' }, b);
        }, { side: -1, key: 'fd' + at + ':' + ids + ':' + set().aiIcon + charOf().id + (charOf().face || '').length + aiName(), ignoreSelection: true, stopEvent: () => true }));
      }
      const f = marks.find((m) => m.id === focus);
      if (f) decos.push(Decoration.inline(f.from, f.to, { class: 'fd-hl' }));
      return DecorationSet.create(doc, decos);
    },
  },
}));
const marksOf = (t) => (t && t.crepe ? (markKey.getState(getView(t.crepe).state) || { marks: [] }).marks : []);
const focusMark = (t, id) => { const v = getView(t.crepe); v.dispatch(v.state.tr.setMeta(markKey, { focus: id })); };
const currentText = (t, m) => { try { return getView(t.crepe).state.doc.textBetween(m.from, m.to, '\n', ' ').trim(); } catch { return ''; } };
const editedSince = (t, m) => currentText(t, m) !== String(m.afterText || '').trim();

/** what is stored for a file (positions are found again by text when it opens) */
const storable = (m) => ({ id: m.id, time: m.time, cmd: m.cmd, scope: m.scope, inline: m.inline, beforeMd: m.beforeMd, afterMd: m.afterMd, beforeText: m.beforeText, afterText: m.afterText, hist: m.hist || null });
export function persistMarks(t) {
  if (!t) return;
  C.api.aiMarksSave(docKey(t), marksOf(t).map(storable)).catch(() => {});
}
/** a version of the document as it stands, unless there is nothing in it yet */
function keepVersion(t, kind: 'auto' | 'ai', label = '') {
  const md = documentMarkdown(t.crepe);
  return t.path || md.trim() ? C.api.historyAdd(docKey(t), md, kind, label).catch(() => null) : Promise.resolve(null);
}
/** opening a document: put its markers back where their text still is; drop the ones whose text is gone */
export async function loadMarks(t) {
  if (!t || !t.crepe) return;
  const list = await C.api.aiMarksLoad(docKey(t)).catch(() => []);
  if (!list || !list.length) return;
  const view = getView(t.crepe);
  const doc = view.state.doc;
  const found = [];
  for (const m of list) {
    const r = locate(doc, m);
    if (r) found.push({ ...m, ...r });
  }
  view.dispatch(view.state.tr.setMeta(markKey, { set: found }).setMeta('addToHistory', false));
  if (found.length !== list.length) persistMarks(t);
  C.marksChanged(t);
}
function locate(doc, m) {
  const text = String(m.afterText || '').trim();
  if (!text) return null;
  if (m.inline) {
    let hit = null;
    doc.descendants((node, pos) => {
      if (hit || !node.isTextblock) return !hit;
      const s = node.textContent;
      const i = s.indexOf(text);
      if (i < 0) return false;
      // text offset → document position inside this block
      let off = 0; let a = null; let b = null;
      node.forEach((child, cpos) => {
        const len = child.isText ? child.text.length : (child.textContent || '').length;
        if (a === null && i < off + len) a = pos + 1 + cpos + (i - off);
        if (b === null && i + text.length <= off + len) b = pos + 1 + cpos + (i + text.length - off);
        off += len;
      });
      if (a !== null && b !== null) hit = { from: a, to: b };
      return false;
    });
    return hit;
  }
  const first = text.split('\n')[0].trim();
  const nBlocks = Math.max(1, String(m.afterMd || '').split(/\n\s*\n/).filter((x) => x.trim()).length);
  let start = null; let idx = -1;
  doc.forEach((node, pos, i) => { if (start === null && node.textContent.trim().startsWith(first)) { start = pos; idx = i; } });
  if (start === null) return null;
  let end = start;
  for (let i = idx; i < Math.min(doc.childCount, idx + nBlocks); i++) end += doc.child(i).nodeSize;
  return { from: start, to: end };
}

// ---------- shared card bits ----------
let openCard: Card | null = null;
export function closeFedora() { if (openCard) { const c = openCard; openCard = null; c.close(); } }
export const fedoraOpen = () => !!openCard;

function placeUnder(box, view, from, to) {
  let r;
  try {
    const a = view.coordsAtPos(from);
    const b = view.coordsAtPos(to, -1);
    r = { top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom), right: Math.max(a.right, b.right, a.left) };
  } catch { return; }
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  let top = r.bottom + 10;
  if (top + h > innerHeight - 10) top = Math.max(10, r.top - h - 58);
  const right = Math.min(Math.max(10, innerWidth - r.right - 8), innerWidth - w - 10);
  box.style.top = top + 'px';
  box.style.right = right + 'px';
}
/** a card that follows the selection and closes on outside click / Esc */
function card(cls, label, t, range, onEsc?) {
  closeFedora();
  const view = getView(t.crepe);
  if (!range.doc) { try { view.dispatch(view.state.tr.setMeta(markKey, { sel: { from: range.from, to: range.to } }).setMeta('addToHistory', false)); } catch {} }
  const box = el('div', { class: 'fd-card ' + cls, dir: langDir(), role: 'dialog', 'aria-label': label });
  document.body.append(box);
  document.body.classList.add('fd-open');
  // a card for the whole document hangs under its button; one for a selection follows the text
  const place = () => {
    if (range.pin) {
      const w = box.offsetWidth, h = box.offsetHeight;
      const left = langDir() === 'rtl' ? range.pin.right - w : range.pin.left;
      box.style.top = Math.max(10, Math.min(range.pin.top, innerHeight - h - 10)) + 'px';
      box.style.left = Math.max(10, Math.min(left, innerWidth - w - 10)) + 'px';
      box.style.right = 'auto';
      return;
    }
    if (!range.anchor) { placeUnder(box, view, range.from, range.to); return; }
    const r = range.anchor.getBoundingClientRect();
    const w = box.offsetWidth;
    box.style.top = r.bottom + 6 + 'px';
    // a button in the right half of the window: the card lines up with its right edge
    const atEnd = r.left + r.width / 2 > innerWidth / 2;
    box.style.left = Math.max(10, Math.min(atEnd ? r.right - w : r.left, innerWidth - w - 10)) + 'px';
    box.style.right = 'auto';
  };
  const onDown = (e) => {
    if (box.contains(e.target) || e.target.closest('.overlay, .toast')) return;
    if (e.target.closest('[data-toolbar-item="nv-ai"], #btn-fedora')) return;
    closeFedora();
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    if (onEsc && onEsc() === false) return;
    closeFedora(); view.focus();
  };
  document.addEventListener('mousedown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', place);
  document.addEventListener('scroll', place, true);
  const self: Card = {
    box, place, view,
    onClose: null,
    close: () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
      if (self.onClose) self.onClose();
      box.remove();
      try { if (!openCard || openCard.view !== view) view.dispatch(view.state.tr.setMeta(markKey, { sel: null }).setMeta('addToHistory', false)); } catch {}
      if (!openCard) document.body.classList.remove('fd-open');
      document.querySelectorAll('[data-toolbar-item="nv-ai"].open, #btn-fedora.open').forEach((n) => n.classList.remove('open'));
    },
  };
  openCard = self;
  return self;
}
const brandHead = (extra) => el('div', { class: 'fd-head' }, el('b', { class: 'fd-brand' }, el('span', { class: 'ic', html: aiIconHTML() }), el('span', { class: 'nm' }, aiName())), extra || null);
/** these pass by themselves or wait for the person: not faults */
const NOT_FAULTS = new Set(['quota', 'busy', 'nokey', 'nomodel', 'cut']);
const errKind = (e) => (NOT_FAULTS.has(e?.kind) ? 'warn' : 'err');
const errBox = (e, retry) => {
  const [title, text, actions] = errorText(e, retry);
  const detail = e && e.message && /model|http|blocked|notfree/.test(e.kind || '') ? String(e.message).replace(/^prompt:/, '').slice(0, 180) : '';
  return notice({ kind: errKind(e), title, text: [text, detail ? el('code', { dir: 'ltr' }, detail) : null], actions, below: true, className: 'fd-notice' });
};
/** under an answer that is not whole */
const cutNote = (more) => notice({ kind: 'warn', title: tr('ai.err.cutTitle'), text: tr('ai.err.cutText'), actions: [{ label: tr('ai.err.cutMore'), run: more, tone: 'primary' }], below: true, className: 'fd-notice' });
const kb = (...keys) => el('span', { class: 'fd-kb' }, keys.map((k) => el('kbd', {}, k)));

// ---------- the first time: what is sent, and to whom ----------
function noticeRow(icon, name, text) {
  const row = messageRow({ icon, name, sub: text });
  row.classList.add('top');
  row.querySelector('small').classList.add('wrap');
  return row;
}
async function noticeOk() {
  const st = set();
  if (st.aiNoticeOk) return true;
  const gem = cfgOf(st).provider === 'gemini';
  const ok = await modal({
    title: tr('ai.notice.title', { name: aiName() }),
    body: messageCard(
      noticeRow(ICON.file, tr('ai.notice.what'), tr('ai.notice.whatText')),
      noticeRow(SEND_ICON, tr('ai.notice.where'), gem ? tr('ai.notice.gemini') : tr('ai.notice.other'))),
    buttons: [{ label: tr('common.cancel'), value: false }, { label: tr('ai.notice.ok'), value: true, primary: true }],
  });
  if (ok) C.updateSettings({ aiNoticeOk: true });
  return !!ok;
}

// ---------- the menu (selection toolbar / Ctrl+J) ----------
export const aiOn = (st = set()) => st.aiEnabled !== false;
function scopeSeg(t, which, anchor) {
  const v = getView(t.crepe);
  const r = rangeOf(v);
  const hasSel = !!(r && !r.code);
  const words = hasSel ? v.state.doc.textBetween(r.from, r.to, ' ', ' ').split(/\s+/).filter(Boolean).length : 0;
  const btn = (k, label, extra?, dis?) => el('button', { class: (k === which ? 'on' : '') + (dis ? ' dis' : ''), role: 'radio', 'aria-checked': String(k === which), 'aria-disabled': dis ? 'true' : null,
    onclick: () => {
      if (dis || k === which) return;
      const a = anchor || topButton();
      // switching scope keeps the menu where it is (its anchor, e.g. the selection toolbar, may be gone by now)
      const r = openCard && openCard.box ? openCard.box.getBoundingClientRect() : null;
      const pin = r ? { top: r.top, left: r.left, right: r.right } : null;
      closeFedora();
      if (k === 'sel') openFedora(t, a, { atButton: true, pin }); else openDocFedora(t, a, { pin });
    } }, label, extra || null);
  return [
    el('div', { class: 'fd-scope', role: 'radiogroup', 'aria-label': tr('ai.scope.aria', { name: aiName() }) },
      btn('sel', tr('ai.scope.selection'), hasSel ? el('small', {}, tr('status.words', { n: fa(words) })) : null, !hasSel),
      btn('doc', tr('ai.scope.wholeDoc'))),
    hasSel ? null : el('div', { class: 'fd-scope-hint' }, tr('ai.scope.hint')),
  ];
}
/** the button its cards hang from; with that one hidden, the main menu beside it */
export function topButton(): HTMLElement | null {
  const own = document.getElementById('btn-fedora');
  return own?.getClientRects().length ? own : document.getElementById('btn-menu');
}
/** the button at the top of the window: the selected text when there is one, otherwise the whole document */
export function openTopFedora(t, anchor) {
  if (!t || !t.crepe || !aiOn()) return;
  if (openCard && openCard.anchor === anchor) { closeFedora(); return; }
  const r = t.mode !== 'source' ? rangeOf(getView(t.crepe)) : null;
  if (r && !r.code) openFedora(t, anchor, { atButton: true }); else openDocFedora(t, anchor);
}
export async function openFedora(t, anchor = null, opts: MenuOptions = {}) {
  if (!t || !t.crepe || !aiOn()) return;
  if (openCard && openCard.anchor && openCard.anchor === anchor && !opts.atButton) { closeFedora(); return; }
  if (t.mode === 'source') { C.toast(tr('ai.toast.noSource', { name: aiName() }), 'info'); return; }
  const view = getView(t.crepe);
  const range = rangeOf(view);
  if (!range) { C.toast(tr('toast.selectTextFirst'), 'info'); return; }
  if (range.code) { C.toast(tr('ai.toast.noCode', { name: aiName() }), 'info'); return; }
  const info = await C.api.aiKeyInfo(cfgOf()).catch(() => ({ has: false }));
  // opened from the top button, the menu sits under it; the work itself still happens at the selection
  const c = card('fd-menu', aiName(), t, opts.pin ? { ...range, pin: opts.pin } : opts.atButton && anchor ? { ...range, anchor } : range);
  c.anchor = anchor;
  if (anchor) anchor.classList.add('open');

  if (!info.has) {
    const gem = cfgOf().provider === 'gemini';
    c.box.classList.add('fd-nokey');
    c.box.append(
      el('div', { class: 'fd-nk-h' }, el('span', { class: 'ic', html: aiIconHTML() }), el('b', {}, tr('ai.nokey.title', { name: aiName() }))),
      el('p', {}, tr('ai.nokey.body')),
      el('div', { class: 'fd-foot end' },
        gem ? el('button', { class: 'fd-btn', onclick: () => C.api.openUrl('https://aistudio.google.com/apikey') }, tr('ai.getFreeKey')) : null,
        el('button', { class: 'fd-btn primary', onclick: () => { closeFedora(); C.openSettings('ai.service'); } }, tr('ai.goToSettings'))));
    c.place();
    return;
  }

  const input = el('input', { type: 'text', placeholder: tr('ai.menu.selPlaceholder'), 'aria-label': tr('ai.menu.selAria'), spellcheck: 'false' });
  const send = el('button', { class: 'fd-send', 'aria-label': tr('ai.send'), title: tr('ai.send'), html: I.send });
  const ask = el('label', { class: 'fd-ask' }, el('span', { class: 'ic', html: aiIconHTML() }), input, send);
  const go = (fn) => () => { fn(); };
  let sub = null;
  const closeSub = () => { if (sub) { sub.remove(); sub = null; } c.box.querySelectorAll('.fd-mi.on').forEach((n) => n.classList.remove('on')); };
  let hoverT = null;
  const item = (icon, label, run, hint?, hasSub?) => {
    const b = el('button', { class: 'fd-mi', role: 'menuitem', 'aria-haspopup': hasSub ? 'menu' : null }, el('span', { class: 'ic', html: icon }), el('span', { class: 't' }, label), hint ? el('small', {}, hint) : null, hasSub ? el('span', { class: 'ch', html: I.sub }) : null);
    b.addEventListener('click', () => run(b, true));
    // submenus open on hover too, after a short rest (passing over the item on the way does nothing)
    b.addEventListener('mouseenter', () => {
      clearTimeout(hoverT);
      if (!hasSub) { hoverT = setTimeout(closeSub, 120); return; }
      if (sub && sub._from === b) return;
      hoverT = setTimeout(() => { if (b.matches(':hover')) run(b, false); }, 160);
    });
    b.addEventListener('mouseleave', () => clearTimeout(hoverT));
    return b;
  };
  const openSub = (b, build, toggle) => {
    if (sub && sub._from === b) { if (toggle && sub._click) closeSub(); else if (toggle) sub._click = true; return; }
    closeSub();
    b.classList.add('on');
    sub = el('div', { class: 'fd-sub', role: 'menu' }, build());
    sub._from = b;
    sub._click = !!toggle;
    sub.addEventListener('mouseenter', () => clearTimeout(hoverT));
    c.box.append(sub);
    const br = b.getBoundingClientRect();
    const cr = c.box.getBoundingClientRect();
    sub.style.top = br.top - cr.top - 6 + 'px';
    // in RTL submenus open to the left; in LTR to the right (flip if no room)
    if (langDir() === 'ltr') {
      if (cr.right + sub.offsetWidth + 6 > innerWidth - 8) sub.style.right = 'calc(100% + 6px)';
      else sub.style.left = 'calc(100% + 6px)';
    } else if (cr.left - sub.offsetWidth - 6 < 8) sub.style.left = 'calc(100% + 6px)';
    else sub.style.right = 'calc(100% + 6px)';
  };
  const st = set();
  const doEdit = (a) => { closeFedora(); runEdit(t, range, a); };
  // translate: into Persian, or into English when the text already is Persian
  const selText = view.state.doc.textBetween(range.from, range.to, ' ', ' ');
  const toFa = !/[\u0600-\u06FF]/.test(selText);
  const trAction = { kind: 'translate', label: toFa ? tr('ai.action.translateToFa') : tr('ai.action.translateToEn'), instr: `Translate it into ${toFa ? 'Persian (natural, fluent Persian with correct half-spaces)' : 'English (natural, fluent English)'}. Keep the Markdown formatting. Reply with only the translation.` };
  const explainSub = (b, toggle) => openSub(b, () => {
      let level = st.aiLevel || 'simple';
      let example = st.aiExample !== false;
      const seg = el('div', { class: 'fd-lv', role: 'radiogroup', 'aria-label': tr('ai.explain.level') });
      const paint = () => seg.querySelectorAll('button').forEach((x) => { const on = x.dataset.v === level; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
      for (const [v, lk] of LEVELS) seg.append(el('button', { 'data-v': v, role: 'radio', onclick: () => { level = v; paint(); } }, tr(lk)));
      paint();
      const ck = el('button', { class: 'fd-ck' + (example ? ' on' : ''), role: 'checkbox', 'aria-checked': String(example) }, el('span', { class: 'bx', html: ICON.check }), tr('ai.explain.withExample'));
      ck.addEventListener('click', () => { example = !example; ck.classList.toggle('on', example); ck.setAttribute('aria-checked', String(example)); });
      const goBtn = el('button', { class: 'fd-btn primary wide' }, tr('ai.action.explain'));
      goBtn.addEventListener('click', () => {
        C.updateSettings({ aiLevel: level, aiExample: example });
        closeFedora();
        runAnswer(t, range, { kind: 'explain', level, example });
      });
      return [el('div', { class: 'fd-mh' }, tr('ai.explain.level')), seg, ck, el('div', { class: 'fd-hint' }, tr('ai.explain.rememberHint')), goBtn];
    }, toggle);
  const builtItems = [
    builtOn('translate') ? item(I.translate, trAction.label, go(() => doEdit(trAction))) : null,
    builtOn('explain') ? item(I.explain, tr('ai.action.explain'), explainSub, null, true) : null,
    builtOn('clean') ? item(I.clean, tr('ai.action.clean'), go(() => doEdit(ACTIONS.clean)), tr('ai.action.cleanHint')) : null,
    builtOn('tone') ? item(I.tone, tr('ai.action.changeTone'), (b, toggle) => openSub(b, () => TONES.map((x) => {
      const r = el('button', { class: 'fd-mi', role: 'menuitem' }, el('span', { class: 't' }, tr(x[1])), el('small', {}, tr(x[2])));
      r.addEventListener('click', () => doEdit(toneAction(x)));
      return r;
    }), toggle), null, true) : null,
    builtOn('length') ? item(I.shorter, tr('ai.action.makeShorter'), go(() => doEdit(ACTIONS.shorter))) : null,
    builtOn('length') ? item(I.longer, tr('ai.action.makeLonger'), go(() => doEdit(ACTIONS.longer))) : null,
  ].filter(Boolean);
  const mine = prompts().filter(forSel);
  c.box.append(...[
    ...scopeSeg(t, 'sel', anchor),
    ask,
    builtItems.length ? el('div', { class: 'fd-mh' }, tr('ai.quickActions')) : null,
    ...builtItems,
    mine.length && builtItems.length ? el('div', { class: 'fd-sep' }) : null,
    mine.length ? el('div', { class: 'fd-mh' }, tr('ai.myPrompts')) : null,
    ...mine.map((p) => promptItem(p, () => { closeFedora(); runPrompt(t, range, p); }, closeSub, () => clearTimeout(hoverT))),
    el('div', { class: 'fd-foot' }, el('span', { class: 'fd-k' }, kb('Ctrl', 'J'), tr('ai.onSelection')),
      el('button', { class: 'fd-link', onclick: () => { closeFedora(); C.openSettings('ai.prompts'); } }, tr('ai.managePrompts'))),
  ].filter(Boolean));
  const free = () => {
    const q = input.value.trim();
    if (!q) return;
    closeFedora();
    runFree(t, range, q);
  };
  send.addEventListener('click', (e) => { e.preventDefault(); free(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); free(); } });
  input.addEventListener('input', () => send.classList.toggle('on', !!input.value.trim()));
  c.place();
  requestAnimationFrame(() => input.focus());
}

// ---------- edits: diff preview, accept / reject / refine ----------
function selectionMd(t, range) { return markdownOf(t.crepe, range.from, range.to); }
const editJob = (beforeMd, instr) => ({ system: editSystem(), messages: [{ role: 'user', text: `Instruction: ${instr}\n\nText:\n${beforeMd}` }], temperature: 0.3 });

async function runEdit(t, range, action, preset = null) {
  if (!(await noticeOk())) return;
  const view = getView(t.crepe);
  const doc0 = view.state.doc;
  const beforeMd = selectionMd(t, range);
  const beforeText = view.state.doc.textBetween(range.from, range.to, '\n', ' ').trim();
  // the conversation: every result is a turn; follow-up instructions sit between them, like a chat
  // turn: its place in the conversation; cut: the reply so far, when the end of it is missing
  const versions = preset ? [{ ...preset, instr: null }] : []; // { cmd, md, text, instr, turn, asked, cut }
  let job = null;
  let cur = versions.length - 1;
  let mode = 'new'; // 'new' | 'diff'
  let stream = '';
  let pendingInstr = null;
  let growing = null; // the version whose missing end is on its way
  let state = preset ? 'ready' : 'loading';
  let err = null;
  let convo = null;
  let lastInstr = '';
  const diffCache = new Map();

  const c = card('fd-diff', tr('ai.diff.title'), t, range, () => { if (job && state === 'loading') { job.cancel(); return false; } return true; });
  const head = el('div', { class: 'fd-head' });
  const body = el('div', { class: 'fd-body fd-thread' });
  const foot = el('div', { class: 'fd-foot' });
  c.box.append(head, body, foot);
  const fu = el('input', { type: 'text', placeholder: tr('ai.diff.refinePlaceholder'), 'aria-label': tr('ai.diff.refineAria'), spellcheck: 'false' });
  fu.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); refine(fu.value.trim()); } });

  const stillThere = () => {
    const d = getView(t.crepe).state.doc;
    if (d === doc0) return true;
    try { return d.textBetween(range.from, range.to, '\n', ' ').trim() === beforeText; } catch { return false; }
  };
  const resultNode = (v, i) => {
    const on = i === cur;
    const box = el('div', { class: 'fd-res' + (on ? ' on' : ''), dir: dirOfText(v.text) || 'auto', title: on ? '' : tr('ai.diff.pickVersion') });
    if (on && mode === 'diff') {
      if (!diffCache.has(i)) diffCache.set(i, beforeText === v.text ? 'same' : wordDiff(beforeText, v.text));
      const parts = diffCache.get(i);
      if (parts === 'same') box.append(el('span', { class: 'fd-same' }, tr('ai.diff.noChanges')));
      else if (!parts) box.append(el('div', { class: 'fd-note' }, tr('ai.diff.mostlyChanged')), document.createTextNode(v.text));
      else for (const p of parts) box.append(p.added ? el('ins', {}, p.value) : p.removed ? el('del', {}, p.value) : document.createTextNode(p.value));
    } else box.append(v.text);
    isolatePhrases(box);
    if (!on) box.addEventListener('click', () => { cur = i; paint(); });
    return box;
  };
  const youNode = (q) => el('div', { class: 'fd-you' }, orderText(el('span', {}, q)));
  let streamNode = null;
  const paint = () => {
    const first = versions[0];
    head.replaceChildren(charHead((first && first.cmd) || action.label, paint), el('span', { class: 'sp' }));
    if (state === 'ready') {
      const seg = el('div', { class: 'fd-vw', role: 'radiogroup', 'aria-label': tr('ai.diff.viewAria') });
      for (const [k, l] of [['new', tr('ai.diff.result')], ['diff', tr('ai.diff.changes')]]) seg.append(el('button', { class: mode === k ? 'on' : '', role: 'radio', 'aria-checked': String(mode === k), onclick: () => { mode = k; paint(); } }, l));
      head.append(seg);
    }
    body.replaceChildren();
    versions.forEach((v, i) => {
      if (v.instr) body.append(youNode(v.instr));
      if (v === growing && state === 'loading') return;
      body.append(resultNode(v, i));
      if (v.cut && i === cur && state === 'ready') body.append(cutNote(() => { more(v); }));
    });
    streamNode = null;
    if (state === 'loading') {
      if (pendingInstr) body.append(youNode(pendingInstr));
      streamNode = orderText(el('div', { class: 'fd-res stream' }, el('span', { class: 'tx' }, cleanReply(stream)), el('span', { class: 'fd-cur' })));
      body.append(streamNode);
    }
    if (state === 'err') body.append(errBox(err, () => (growing ? more(growing) : pendingInstr ? refine(pendingInstr) : start())));
    foot.replaceChildren();
    if (state === 'loading') {
      foot.append(el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: () => job && job.cancel() }, el('span', { class: 'ic', html: I.stop }), tr('common.stop'), kb('Esc')));
    } else if (state === 'err' && !versions.length) {
      foot.append(el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: closeFedora }, tr('common.close')));
    } else {
      fu.value = '';
      foot.append(
        el('label', { class: 'fd-fu' }, el('span', { class: 'ic', html: aiIconHTML() }), fu),
        el('button', { class: 'fd-btn ghost', title: tr('ai.diff.rewrite'), 'aria-label': tr('ai.diff.rewrite'), onclick: () => (versions.length > 1 ? refine(lastInstr || 'Write a different version.') : start()) }, el('span', { class: 'ic', html: ICON.refresh })),
        el('button', { class: 'fd-btn', onclick: () => { closeFedora(); getView(t.crepe).focus(); } }, tr('common.reject'), kb('Esc')),
        versions[cur].cut ? el('button', { class: 'fd-btn', onclick: accept }, tr('common.accept')) : el('button', { class: 'fd-btn primary', onclick: accept }, tr('common.accept'), kb('Enter')));
    }
    c.place();
    body.scrollTop = body.scrollHeight;
  };
  // while streaming only the last bubble changes, at most once per frame
  let raf = 0;
  const paintStream = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (state !== 'loading' || !streamNode) return;
      streamNode.firstChild.textContent = cleanReply(stream);
      body.scrollTop = body.scrollHeight;
      c.place();
    });
  };
  const onEnter = (e) => {
    if (e.key !== 'Enter' || state !== 'ready' || document.activeElement === fu) return;
    if (!c.box.isConnected) { document.removeEventListener('keydown', onEnter, true); return; }
    if (e.target instanceof HTMLElement && e.target.closest('.notice-btn')) return;
    e.preventDefault(); e.stopPropagation();
    if (!versions[cur].cut) accept(); // Enter never puts half an answer into the document
  };
  document.addEventListener('keydown', onEnter, true);
  c.onClose = () => { document.removeEventListener('keydown', onEnter, true); if (job && state === 'loading') job.cancel(); focusMark(t, null); };

  const finish = (r, cmd, asked) => {
    const md = cleanReply(r.text, !!r.cut);
    if (!md) { state = 'err'; err = { kind: r.cut ? 'cut' : 'blocked' }; paint(); return; }
    const reply = { md, text: plainOfMd(t, md), cut: r.cut ? r.text : null };
    if (growing) {
      Object.assign(growing, reply);
      growing.turn.text = md;
      diffCache.clear();
      cur = versions.indexOf(growing);
      growing = null;
    } else {
      const turn = { role: 'model', text: md };
      convo.push(turn);
      versions.push({ ...reply, cmd, instr: pendingInstr, turn, asked });
      pendingInstr = null;
      cur = versions.length - 1;
    }
    state = 'ready';
    if (r.fallback) C.toast(tr('ai.toast.fallbackBusy'), 'info', { sub: tr('ai.toast.fallbackHint', { model: r.model }) });
    paint();
    if (set().aiPreview === false && !r.cut) accept();
  };
  const go = (cmd, sofar = '') => {
    const asked = growing ? growing.asked : [...convo];
    const join = (text) => (sofar ? withMore(sofar, text) : text);
    state = 'loading'; stream = sofar; err = null; paint();
    const endWork = startWork(t, action.kind || 'think', () => job && job.cancel());
    job = runJob({ system: action.system || editSystem(), messages: sofar ? askForMore(asked, sofar) : convo, temperature: 0.3 }, (x) => { stream = join(x); paintStream(); });
    job.promise.then(endWork, endWork);
    job.promise.then((r) => finish({ ...r, text: join(r.text) }, cmd, asked)).catch((e) => {
      if (e && e.kind === 'cancelled') {
        if (growing) growing = null;
        else if (pendingInstr) { convo.pop(); pendingInstr = null; }
        if (versions.length) { state = 'ready'; paint(); } else closeFedora();
        return;
      }
      state = 'err'; err = e; paint();
    });
  };
  /** the rest of an answer that was cut */
  const more = (v) => { growing = v; go(v.cmd, wholeWords(v.cut)); };
  const start = () => { growing = null; convo = action.userText ? [{ role: 'user', text: action.userText }] : editJob(beforeMd, action.instr).messages; go(action.label); };
  const refine = (instr) => {
    if (!instr) return;
    growing = null;
    if (pendingInstr) convo.pop(); // retrying a failed follow-up
    lastInstr = instr;
    pendingInstr = instr;
    // the follow-up works on the version the user is looking at
    const base = versions[cur];
    if (base && convo[convo.length - 1] && convo[convo.length - 1].text !== base.md) convo.push({ role: 'user', text: 'Use this version as the starting point.' }, { role: 'model', text: base.md });
    convo.push({ role: 'user', text: `Revise your last version: ${instr}\nReply with ONLY the new Markdown.` });
    go(versions[0] ? versions[0].cmd : action.label);
  };

  const accept = async () => {
    const v = versions[cur];
    if (!v) return;
    if (t.locked) { C.showLocked(); return; }
    if (!stillThere()) { C.toast(tr('translate.selectionChanged'), 'warn'); return; }
    closeFedora();
    const cmd = v.instr ? `${versions[0].cmd} · ${v.instr.length > 24 ? v.instr.slice(0, 24) + '…' : v.instr}` : v.cmd;
    await applyChange(t, range, { cmd, beforeMd, beforeText, afterMd: v.md });
  };

  if (preset) {
    const { messages } = editJob(beforeMd, action.instr);
    Object.assign(versions[0], { asked: messages, turn: { role: 'model', text: preset.md } });
    convo = [...messages, versions[0].turn];
    paint();
  }
  else start();
}

/** apply a change: one undo step, a history version, a marker */
async function applyChange(t, range, { cmd, beforeMd, beforeText, afterMd }) {
  const hist = (await keepVersion(t, 'auto'))?.id ?? null;
  const view = getView(t.crepe);
  // not named `tr`: that is the translate function, used just below
  const { tr: change, from, to } = replaceRange(t, range, afterMd);
  const afterText = change.doc.textBetween(from, to, '\n', ' ').trim();
  const mark = { id: newAiMarkId(), time: Date.now(), cmd, scope: tr('ai.scope.shortSel'),
    inline: !!range.inline && change.doc.resolve(from).parent.isTextblock, from, to, beforeMd, afterMd, beforeText, afterText, hist };
  closeHistory(change);
  view.dispatch(change.setMeta(markKey, { add: mark }).scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
  view.focus();
  persistMarks(t);
  C.marksChanged(t);
  void keepVersion(t, 'ai', cmd);
}

// ---------- answers ----------
function mdLite(md) {
  // a small Markdown → DOM for answers: paragraphs, lists, bold, italic, inline code, «### مثال» as a box
  const root = el('div', { class: 'fd-ans' });
  let target = root;
  const inline = (s, node) => {
    const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
    let last = 0; let m;
    while ((m = re.exec(s))) {
      if (m.index > last) node.append(document.createTextNode(s.slice(last, m.index)));
      const x = m[0];
      node.append(x.startsWith('**') ? el('b', {}, x.slice(2, -2)) : x.startsWith('`') ? el('code', { dir: 'ltr' }, x.slice(1, -1)) : el('i', {}, x.slice(1, -1)));
      last = m.index + x.length;
    }
    if (last < s.length) node.append(document.createTextNode(s.slice(last)));
    return node;
  };
  for (const block of String(md).split(/\n\s*\n/)) {
    const lines = block.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    const h = /^#{1,6}\s+(.*)$/.exec(lines[0]);
    if (h && /^(مثال|example)/i.test(h[1].trim())) {
      target = el('div', { class: 'fd-ex' }, el('b', {}, h[1].trim()));
      root.append(target);
      lines.shift();
      if (!lines.length) continue;
    } else if (h) { target.append(inline(h[1], el('p', { class: 'fd-h', dir: 'auto' }))); lines.shift(); if (!lines.length) continue; }
    if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
      const ul = el(/^\s*\d/.test(lines[0]) ? 'ol' : 'ul', { dir: 'auto' });
      for (const l of lines) ul.append(inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''), el('li')));
      target.append(ul);
    } else target.append(inline(lines.join('\n'), el('p', { dir: 'auto' })));
  }
  // the same direction rule as the document: any Persian letter → right to left
  root.querySelectorAll<HTMLElement>('p, ul, ol').forEach((n) => { n.dir = dirOfText(n.textContent) || 'auto'; });
  isolateAll(root);
  // an English item keeps the bullet side of its Persian list, and its full stop at its own end
  root.querySelectorAll<HTMLElement>(':is(ul, ol)[dir="rtl"] > li').forEach((li) => { if (dirOfText(li.textContent) === 'ltr') isolatePhrases(li, { inRtl: true }); });
  return root;
}

async function runAnswer(t, range, { kind, level, example, question, answer, cut, system, userText, name }: AnswerRequest) {
  if (!(await noticeOk())) return;
  const text = kind === 'prompt' ? '' : selectionMd(t, range);
  const levelName = tr((LEVELS.find((x) => x[0] === level) || LEVELS[0])[1]);
  const label = kind === 'prompt' ? name : kind === 'explain' ? (example ? tr('ai.explain.labelWithEx', { level: levelName }) : tr('ai.explain.label', { level: levelName })) : tr('common.quote', { text: question.length > 40 ? question.slice(0, 40) + '…' : question });
  const convo: AiMessage[] = [{ role: 'user', text: kind === 'prompt' ? userText : kind === 'explain' ? `Explain this text:\n\n${text}` : `Question about the text below: ${question}\n\nText:\n${text}` }];
  const turns = []; // { q, a, cut }; cut: the end of the last answer is missing
  let growing = null; // the answer whose end is on its way
  let state = 'loading'; let err = null; let job = null; let stream = '';
  const workKind = kind === 'explain' ? 'explain' : kind === 'prompt' ? 'prompt' : 'think';
  const firstQ = kind === 'question' || kind === 'free-answer' ? (question || label) : kind === 'explain' ? tr('ai.explain.firstQ', { level: example ? tr('ai.explain.levelWithEx', { level: levelName }) : levelName }) : label;
  const c = card('fd-answer', tr('ai.answer.title', { name: aiName() }), t, range, () => { if (job && state === 'loading') { job.cancel(); return false; } return true; });
  c.onClose = () => { if (job && state === 'loading') job.cancel(); };
  const head = el('div', { class: 'fd-head' });
  const body = el('div', { class: 'fd-body' });
  const foot = el('div', { class: 'fd-foot' });
  c.box.append(head, body, foot);
  const fu = el('input', { type: 'text', placeholder: tr('ai.answer.followPlaceholder'), 'aria-label': tr('ai.answer.followAria'), spellcheck: 'false' });
  fu.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); follow(fu.value.trim()); } });
  const lastAnswer = () => (turns.length ? turns[turns.length - 1].a : '');
  const copyBtn = () => {
    const b = el('button', { class: 'fd-btn' }, el('span', { class: 'ic', html: ICON.copy }), el('span', { class: 'l' }, tr('common.copy')));
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(lastAnswer()); } catch { C.toast(tr('translate.copyFailed'), 'err', { actions: [retryAction(() => { b.click(); })] }); return; }
      b.classList.add('ok'); b.querySelector('.ic').innerHTML = ICON.check; b.querySelector('.l').textContent = tr('common.copied');
      setTimeout(() => { if (!b.isConnected) return; b.classList.remove('ok'); b.querySelector('.ic').innerHTML = ICON.copy; b.querySelector('.l').textContent = tr('common.copy'); }, 1600);
    });
    return b;
  };
  const insertBelow = () => {
    if (t.locked) { C.showLocked(); return; }
    const v = getView(t.crepe);
    const { state: s } = v;
    const $to = s.doc.resolve(Math.min(range.to, s.doc.content.size));
    const at = $to.depth >= 1 ? $to.after(1) : s.doc.content.size;
    const d = parseMarkdown(t.crepe, lastAnswer().replace(/^#{1,6}\s+(مثال|example)\s*$/gim, '**$1**'));
    const tr = s.tr.insert(at, d.content);
    closeHistory(tr);
    v.dispatch(tr.scrollIntoView());
    v.dispatch(closeHistory(v.state.tr));
    closeFedora();
    v.focus();
  };
  const paint = () => {
    head.replaceChildren(charHead(label.replace(/^«|»$/g, ''), paint), el('span', { class: 'sp' }),
      el('button', { class: 'fd-x', 'aria-label': tr('common.close'), title: tr('common.close'), html: ICON.x, onclick: closeFedora }));
    body.replaceChildren();
    body.classList.add('fd-chat');
    // the user on the right, the character on the left with its face at the edge of the bubble
    const you = (q) => el('div', { class: 'fd-msg me' }, orderText(el('div', { class: 'bub' }, q)));
    const ai = (content, working?) => el('div', { class: 'fd-msg ai' }, el('div', { class: 'bub' }, content),
      working ? el('span', { class: 'fd-wring sm' }, el('span', { class: 'fc fd-bob', html: aiIconHTML() })) : el('span', { class: 'fc', html: aiIconHTML() }));
    body.append(you(firstQ));
    turns.forEach((x, i) => {
      if (i > 0) body.append(you(x.q));
      if (x === growing && state === 'loading') return;
      body.append(ai(mdLite(x.a)));
    });
    const last = turns[turns.length - 1];
    if (state === 'done' && last && last.cut) body.append(cutNote(() => { more(last); }));
    if (state === 'loading') {
      if (pendingQ) body.append(you(pendingQ));
      if (stream) { const live = mdLite(stream); live.append(el('span', { class: 'fd-cur' })); body.append(ai(live, true)); }
      else body.append(ai(el('span', { class: 'fd-wait' }, el('span', { class: 'fd-work-tx', 'data-kind': workKind }, workText(workKind)), dots()), true));
    }
    if (state === 'err') body.append(errBox(err, retry));
    foot.replaceChildren();
    if (state === 'loading') foot.append(el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: () => job && job.cancel() }, el('span', { class: 'ic', html: I.stop }), tr('common.stop'), kb('Esc')));
    else {
      fu.value = '';
      foot.append(el('label', { class: 'fd-fu' }, el('span', { class: 'ic', html: aiIconHTML() }), fu));
      if (turns.length) foot.append(copyBtn(), el('button', { class: 'fd-btn' + (kind === 'prompt' ? ' primary' : ''), onclick: insertBelow }, el('span', { class: 'ic', html: I.below }), range.doc ? tr('ai.answer.insertEnd') : tr('ai.answer.insertBelow')));
    }
    c.place();
    body.scrollTop = body.scrollHeight;
  };
  let pendingQ = null;
  const go = (sofar = '') => {
    const join = (text) => (sofar ? withMore(sofar, text) : text);
    state = 'loading'; stream = sofar; paint();
    let raf = 0;
    const endWork = startWork(t, workKind, () => job && job.cancel());
    job = runJob({ system: system || answerSystem(level, example), messages: sofar ? askForMore(convo.slice(0, -1), sofar) : convo, temperature: 0.5, patient: !!range.doc }, (s) => {
      stream = cleanReply(join(s));
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; if (state === 'loading') paint(); });
    }, (waiting) => { sayWaiting(t, waiting); });
    job.promise.then(endWork, endWork);
    job.promise.then((r) => {
      const a = cleanReply(join(r.text));
      if (!a && r.cut) throw { kind: 'cut' };
      if (growing) {
        convo[convo.length - 1].text = a;
        Object.assign(growing, { a, cut: !!r.cut });
        growing = null;
      } else {
        convo.push({ role: 'model', text: a });
        turns.push({ q: pendingQ || '', a, cut: !!r.cut });
      }
      pendingQ = null;
      state = 'done'; paint();
      if (r.fallback) C.toast(tr('ai.toast.fallbackBusy'), 'info', { sub: tr('ai.toast.fallbackHint', { model: r.model }) });
      requestAnimationFrame(() => fu.focus());
    }).catch((e) => {
      if (e && e.kind === 'cancelled') {
        if (growing) growing = null;
        else if (stream) { convo.push({ role: 'model', text: stream }); turns.push({ q: pendingQ || '', a: stream }); }
        else if (pendingQ) convo.pop();
        pendingQ = null;
        if (!turns.length) { closeFedora(); return; }
        state = 'done'; paint(); return;
      }
      state = 'err'; err = e; paint();
    });
  };
  /** the rest of the last answer, which was cut */
  const more = (turn) => { growing = turn; go(wholeWords(turn.a)); };
  const retry = () => { if (growing) more(growing); else go(); };
  const follow = (q) => { if (!q) return; growing = null; pendingQ = q; convo.push({ role: 'user', text: q }); go(); };
  if (kind === 'free-answer') {
    // the free instruction already produced an answer
    turns.push({ q: '', a: answer, cut });
    convo.push({ role: 'model', text: answer });
    state = 'done'; paint();
    return;
  }
  go();
}

// ---------- a free instruction: an edit or an answer, decided by the reply ----------
async function runFree(t, range, q) {
  if (!(await noticeOk())) return;
  const beforeMd = selectionMd(t, range);
  const sys = editSystem() + '\n\n' + FREE_SYSTEM_TAIL + '\n' + langRule().replace('the answer', 'any answer');
  const c = card('fd-diff', aiName(), t, range);
  let job = null;
  c.onClose = () => job && job.cancel();
  const short = q.length > 30 ? q.slice(0, 30) + '…' : q;
  const paintWait = (s) => {
    c.box.replaceChildren(brandHead(el('span', { class: 'fd-q' }, `«${short}»`)),
      el('div', { class: 'fd-body' }, orderText(el('div', { class: 'fd-txt stream' }, cleanReply(s || ''), el('span', { class: 'fd-cur' })))),
      el('div', { class: 'fd-foot' }, el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: () => job && job.cancel() }, el('span', { class: 'ic', html: I.stop }), tr('common.stop'), kb('Esc'))));
    c.place();
  };
  paintWait('');
  const go = () => {
    paintWait('');
    let raf = 0; let last = '';
    job = runJob({ system: sys, messages: [{ role: 'user', text: `Instruction: ${q}\n\nText:\n${beforeMd}` }], temperature: 0.4 }, (s) => {
      last = s;
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; if (openCard === c) paintWait(last); });
    });
    const endWork = startWork(t, 'think', () => job && job.cancel());
    job.promise.then(endWork, endWork);
    job.promise.then((r) => {
      const raw = String(r.text || '');
      const isAnswer = /^\s*\[\[ANSWER\]\]/.test(raw);
      const out = cleanReply(raw, !!r.cut);
      if (!out && r.cut) throw { kind: 'cut' };
      c.onClose = null;
      if (isAnswer) { runAnswer(t, range, { kind: 'free-answer', question: q, answer: out, cut: !!r.cut }); return; }
      runEdit(t, range, { label: `«${short}»`, instr: q }, { cmd: `«${short}»`, md: out, text: plainOfMd(t, out), cut: r.cut ? out : null });
    }).catch((e) => {
      if (e && e.kind === 'cancelled') { closeFedora(); return; }
      c.box.replaceChildren(brandHead(el('span', { class: 'fd-q' }, `«${short}»`)), el('div', { class: 'fd-body' }, errBox(e, go)),
        el('div', { class: 'fd-foot' }, el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: closeFedora }, tr('common.close'))));
      c.place();
    });
  };
  go();
}

// ---------- markers: popover, list, detail ----------
let popEl: PopElement | null = null;
function closePop() { if (popEl) { const p = popEl; popEl = null; p._cleanup(); } }
function pop(cls, label, anchorRect, build, side = 'left') {
  closePop();
  const box: PopElement = el('div', { class: 'fd-pop ' + cls, dir: langDir(), role: 'dialog', 'aria-label': label });
  document.body.append(box);
  const paint = () => { box.replaceChildren(...build(paint)); position(); };
  const position = () => {
    const w = box.offsetWidth; const h = box.offsetHeight;
    if (side === 'up') {
      box.style.left = Math.max(10, Math.min(anchorRect.left, innerWidth - w - 10)) + 'px';
      box.style.top = Math.max(10, anchorRect.top - h - 8) + 'px';
    } else {
      let left = anchorRect.left - w - 8;
      if (left < 10) left = Math.min(anchorRect.right + 8, innerWidth - w - 10);
      box.style.left = left + 'px';
      box.style.top = Math.max(10, Math.min(anchorRect.top - 6, innerHeight - h - 10)) + 'px';
    }
  };
  const onDown = (e) => { if (!box.contains(e.target) && !e.target.closest('.fd-mk, .overlay')) closePop(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); } };
  document.addEventListener('mousedown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  box._cleanup = () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true); box.remove(); if (box._onClose) box._onClose(); };
  popEl = box;
  paint();
  return box;
}

function markRow(t, m, { onDetail, full }: { onDetail?: (mark) => void; full?: boolean }) {
  const edited = editedSince(t, m);
  const ex = m.beforeText && m.beforeText.length > 60 ? m.beforeText.slice(0, 60) + '…' : (m.beforeText || '');
  return el('div', { class: 'fd-it', onmouseenter: () => focusMark(t, m.id) },
    el('div', { class: 'ir' }, el('b', {}, m.cmd), el('span', { class: 'sc' }, m.scope || tr('ai.scope.shortSel')), el('span', { class: 'tm' }, relTime(m.time))),
    orderText(el('div', { class: 'ex' }, ex)),
    el('div', { class: 'acts' },
      full ? el('button', { class: 'fd-btn ghost sm', onclick: () => showInText(t, m) }, el('span', { class: 'ic', html: ICON.search }), tr('ai.marks.showInText')) : null,
      el('button', { class: 'fd-btn ghost sm', onclick: () => onDetail(m) }, tr('ai.marks.beforeAfter')),
      edited ? null : el('button', { class: 'fd-btn sm', onclick: () => revert(t, m) }, el('span', { class: 'ic', html: I.undo }), tr('common.restore'))));
}
function showInText(t, m) {
  const v = getView(t.crepe);
  try {
    const dom = v.domAtPos(m.from);
    const n = dom.node.nodeType === 1 ? dom.node : dom.node.parentElement;
    n.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch {}
  focusMark(t, m.id);
}
function detail(t, m, back, inPanel = false) {
  const edited = editedSince(t, m);
  const dd = el('div', { class: 'fd-txt diff sm', dir: dirOfText(m.afterText || '') || 'auto' });
  const parts = wordDiff(m.beforeText || '', m.afterText || '') || [{ value: m.beforeText || '', removed: true }, { value: '\n' }, { value: m.afterText || '', added: true }];
  for (const p of parts) dd.append(p.added ? el('ins', {}, p.value) : p.removed ? el('del', {}, p.value) : document.createTextNode(p.value));
  isolatePhrases(dd);
  return [
    el('div', { class: 'fd-ph' }, back ? el('button', { class: 'fd-x', 'aria-label': tr('common.back'), html: S('M8.5 5l7 7l-7 7'), onclick: back }) : null,
      el('b', {}, m.cmd), el('small', {}, relTime(m.time)), el('span', { class: 'sp' }), inPanel ? null : el('button', { class: 'fd-x', 'aria-label': tr('common.close'), html: ICON.x, onclick: closePop })),
    el('div', { class: 'fd-it' }, dd,
      edited ? el('div', { class: 'fd-warn' }, el('span', { class: 'ic', html: ICON.warn }), el('span', {}, tr('ai.marks.editedWarn'))) : null,
      el('div', { class: 'acts' },
        el('button', { class: 'fd-btn sm', disabled: edited, 'aria-disabled': String(edited), onclick: () => revert(t, m) }, el('span', { class: 'ic', html: I.undo }), tr('ai.marks.revertThis')),
        m.hist ? el('button', { class: 'fd-btn sm', onclick: () => { closePop(); C.openHistoryAt(t, m.hist); } }, el('span', { class: 'ic', html: ICON.history }), tr('ai.marks.versionBefore')) : null)),
  ];
}
function revert(t, m) {
  if (t.locked) { C.showLocked(); return; }
  if (editedSince(t, m)) { C.toast(tr('ai.marks.editedToast'), 'warn', { sub: tr('ai.marks.editedToastHint') }); return; }
  const view = getView(t.crepe);
  const { tr: tx } = replaceRange(t, { from: m.from, to: m.to, inline: m.inline }, m.beforeMd || m.beforeText);
  closeHistory(tx);
  view.dispatch(tx.setMeta(markKey, { remove: m.id }).scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
  closePop();
  persistMarks(t);
  C.marksChanged(t);
  C.toast(tr('ai.marks.revertedToast'), 'ok');
}
function openBlockPop(t, btn) {
  const ids = (btn.dataset.ids || '').split(',');
  const list = () => marksOf(t).filter((m) => ids.includes(m.id)).sort((a, b) => b.time - a.time);
  if (!list().length) return;
  let showing = null;
  btn.classList.add('on');
  const box = pop('fd-blockpop', tr('ai.marks.blockPopAria', { name: aiName() }), btn.getBoundingClientRect(), (repaint) => {
    if (showing) return detail(t, showing, () => { showing = null; repaint(); });
    const l = list();
    return [el('div', { class: 'fd-ph' }, el('b', {}, tr('ai.marks.blockCount', { n: fa(l.length) })), el('span', { class: 'sp' }), el('button', { class: 'fd-x', 'aria-label': tr('common.close'), html: ICON.x, onclick: closePop })),
      ...l.map((m) => markRow(t, m, { onDetail: (x) => { showing = x; repaint(); } }))];
  });
  focusMark(t, ids[0]);
  box._onClose = () => { btn.classList.remove('on'); if (t.crepe) focusMark(t, null); };
}
/** the assistant's changes in this file, inside the version history panel */
let panelShowing = null;
export function marksPanel(t, repaint) {
  if (!t || !t.crepe) return [el('div', { class: 'h-empty' }, tr('ai.marks.noDoc'))];
  const l = [...marksOf(t)].sort((a, b) => b.time - a.time);
  if (panelShowing && !l.some((m) => m.id === panelShowing)) panelShowing = null;
  if (panelShowing) return [el('div', { class: 'fd-pop fd-inpanel' }, detail(t, l.find((m) => m.id === panelShowing), () => { panelShowing = null; repaint(); }, true))];
  if (!l.length) {
    return [el('div', { class: 'h-empty' }, tr('ai.marks.empty', { name: aiName() }))];
  }
  return [
    el('div', { class: 'h-aihead' }, el('span', {}, tr('ai.marks.persistSaved', { n: fa(l.length) })),
      el('button', { class: 'hb', onclick: () => clearMarks(t) }, tr('ai.marks.clear'))),
    el('div', { class: 'fd-pop fd-inpanel h-ailist' }, l.map((m) => markRow(t, m, { full: true, onDetail: (x) => { panelShowing = x.id; repaint(); } }))),
  ];
}
function clearMarks(t) {
  const v = getView(t.crepe);
  v.dispatch(v.state.tr.setMeta(markKey, { set: [] }).setMeta('addToHistory', false));
  closePop();
  persistMarks(t);
  C.marksChanged(t);
}
export const markCount = (t) => marksOf(t).length;
/** a mark whose text was deleted disappears; keep the stored list and the status chip in step */
export function noteDocChange(t) {
  if (!t || !t.crepe) return;
  const n = marksOf(t).length;
  if (n !== t._fdCount) { t._fdCount = n; persistMarks(t); C.marksChanged(t); }
}

// ---------- tab name suggestions: only when asked, from the rename field ----------
export const RENAME_AI_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 20.5h4l9-9-4-4-9 9z"/><path d="M11 9l4 4"/><path d="M18.5 2.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/></svg>';
export const aiRenameOn = () => aiOn() && set().aiTabNames !== false;
export function noteChangeForName() { /* suggestions are made on request now */ }
// A Persian document gets six ideas: three English names (handy for file names) and three Persian ones.
const isPersianDoc = (md) => {
  const fa = (md.match(/[\u0600-\u06FF]/g) || []).length;
  const en = (md.match(/[A-Za-z]/g) || []).length;
  return fa > 0 && fa >= en;
};
const cleanNames = (text) => String(text || '').split('\n').map((x) => x.replace(/^[\s\-*•\d.)«"]+|[»".]+$/g, '').trim()).filter((x) => x && x.length <= 60);
async function suggestNames(t) {
  const md = t.crepe ? t.crepe.getMarkdown() : String(t.md || '');
  if (md.split(/\s+/).filter(Boolean).length < 3) throw { kind: 'short' };
  const fa = isPersianDoc(md);
  const r = await runJob({
    system: fa
      ? 'You name documents. The document is in Persian. Reply with exactly six short file names (2 to 5 words each), one per line: first three names in English, then three names in Persian. No headings, no numbering, no quotes, no file extension, no punctuation at the end.'
      : 'You name documents. Reply with exactly three short file names (2 to 5 words each) for the document, one per line, in the language of the document. No numbering, no quotes, no file extension, no punctuation at the end.',
    messages: [{ role: 'user', text: md.slice(0, 4000) }], temperature: 0.6,
  }).promise;
  const all = cleanNames(r.text);
  if (!fa) return { names: all.slice(0, 3), split: 0 };
  // sort by script, whatever order the model used: English first, then Persian
  const pe = (x) => /[\u0600-\u06FF]/.test(x);
  const en = all.filter((x) => !pe(x)).slice(0, 3);
  const pr = all.filter(pe).slice(0, 3);
  return { names: [...en, ...pr], split: en.length && pr.length ? en.length : 0 };
}
/** under the rename field: a button that asks for name ideas; returns a cleanup */
export function nameChips(t, input, pick) {
  if (!aiRenameOn()) return () => {};
  let alive = true;
  const btn = el('button', { class: 'fd-namebtn' }, el('span', { class: 'ic', html: aiIconHTML() }), tr('ai.rename.suggestWith', { name: aiName() }));
  const cs = el('div', { class: 'cs' });
  const box = el('div', { class: 'fd-names', dir: langDir() }, btn, cs);
  const place = () => {
    const r = input.getBoundingClientRect();
    const w = box.offsetWidth;
    box.style.top = r.bottom + 8 + 'px';
    box.style.left = Math.max(10, Math.min(langDir() === 'rtl' ? r.right - w : r.left, innerWidth - w - 10)) + 'px';
  };
  // ideas as a quiet list, one per row; English and Persian ideas split by a thin line.
  // ↑ / ↓ move through them from the name field and Enter takes the highlighted one
  let rows = []; let hi = -1;
  const setHi = (i) => { hi = i; rows.forEach((r, k) => r.classList.toggle('hi', k === hi)); };
  const show = (names, split = 0) => {
    rows = names.map((n, i) => {
      const b = orderText(el('button', { class: 'fd-nrow', role: 'option', title: n }, n));
      b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); pick(n); });
      b.addEventListener('mousemove', () => { if (hi !== i) setHi(i); });
      return b;
    });
    const kids = [...rows];
    if (split) kids.splice(split, 0, el('div', { class: 'fd-nsep', role: 'separator' }));
    cs.setAttribute('role', 'listbox');
    cs.replaceChildren(...kids);
    hi = -1;
    place();
  };
  const onKey = (e) => {
    if (!rows.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopImmediatePropagation();
      setHi(hi < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : (hi + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
    } else if (e.key === 'Enter' && hi >= 0) {
      e.preventDefault(); e.stopImmediatePropagation();
      pick(rows[hi].textContent);
    }
  };
  input.addEventListener('keydown', onKey, true);
  btn.addEventListener('mousedown', async (e) => {
    // keep the field focused (leaving it would end the rename)
    e.preventDefault(); e.stopPropagation();
    if (btn.disabled) return;
    const info = await C.api.aiKeyInfo(cfgOf()).catch(() => ({ has: false }));
    if (!info.has) { cs.replaceChildren(el('span', { class: 'fd-nmsg' }, tr('ai.rename.needKey'))); place(); return; }
    if (!(await noticeOk())) { input.focus(); return; }
    input.focus();
    btn.disabled = true;
    btn.replaceChildren(el('span', { class: 'fd-spin' }), tr('ai.rename.suggesting'));
    try {
      const { names, split } = await suggestNames(t);
      if (!alive) return;
      btn.remove();
      show(names, split);
      if (!names.length) cs.replaceChildren(el('span', { class: 'fd-nmsg' }, tr('ai.rename.none')));
    } catch (err) {
      if (!alive) return;
      btn.disabled = false;
      btn.replaceChildren(el('span', { class: 'ic', html: aiIconHTML() }), tr('common.tryAgain'));
      cs.replaceChildren(el('span', { class: 'fd-nmsg' }, err && err.kind === 'short' ? tr('ai.rename.emptyDoc') : errorText(err, () => {})[0]));
      place();
    }
  });
  for (const ev of ['pointerdown', 'click', 'dblclick']) box.addEventListener(ev, (e) => e.stopPropagation());
  document.body.append(box);
  place();
  return () => { alive = false; input.removeEventListener('keydown', onKey, true); box.remove(); };
}

// =====================================================================
// Phase 2: the whole document (button in the top bar, Ctrl+Shift+J)
// =====================================================================
const SUM_LEN = [['short', 'ai.sum.len.short'], ['medium', 'ai.sum.len.medium'], ['long', 'ai.sum.len.long']];
const SUM_FMT = [['para', 'ai.sum.fmt.para'], ['bullets', 'ai.sum.fmt.bullets']];
const SKIP_BLOCK = new Set(['code_block', 'math_block', 'math_display', 'html', 'hr', 'horizontal_rule', 'image-block', 'image_block', 'table']);
const docTitle = (t) => (C.tabTitle ? C.tabTitle(t) : tr('ai.doc.defaultTitle')).replace(/\.(md|markdown|txt)$/i, '');
const segRow = (opts, get, setv, label) => {
  const box = el('div', { class: 'fd-lv', role: 'radiogroup', 'aria-label': label });
  const paint = () => box.querySelectorAll('button').forEach((x) => { const on = x.dataset.v === get(); x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
  for (const [v, l] of opts) box.append(el('button', { 'data-v': v, role: 'radio', onclick: () => { setv(v); paint(); } }, l));
  paint();
  return box;
};

export async function openDocFedora(t, anchor, opts: MenuOptions = {}) {
  if (!t || !t.crepe || !aiOn()) return;
  if (openCard && openCard.anchor === anchor) { closeFedora(); return; }
  if (t.mode === 'source') { C.toast(tr('ai.toast.noSource', { name: aiName() }), 'info'); return; }
  const view = getView(t.crepe);
  const range = { from: 0, to: view.state.doc.content.size, doc: true, anchor, pin: opts.pin || null };
  const info = await C.api.aiKeyInfo(cfgOf()).catch(() => ({ has: false }));
  const c = card('fd-menu fd-docmenu', tr('ai.doc.menuLabel', { name: aiName() }), t, range);
  c.anchor = anchor;
  anchor.classList.add('open');
  if (!info.has) {
    const gem = cfgOf().provider === 'gemini';
    c.box.classList.add('fd-nokey');
    c.box.append(
      el('div', { class: 'fd-nk-h' }, el('span', { class: 'ic', html: aiIconHTML() }), el('b', {}, tr('ai.noKey.title', { name: aiName() }))),
      el('p', {}, tr('ai.noKey.body')),
      el('div', { class: 'fd-foot end' },
        gem ? el('button', { class: 'fd-btn', onclick: () => C.api.openUrl('https://aistudio.google.com/apikey') }, tr('ai.noKey.getFree')) : null,
        el('button', { class: 'fd-btn primary', onclick: () => { closeFedora(); C.openSettings('ai.service'); } }, tr('ai.noKey.openSettings'))));
    c.place();
    return;
  }
  const st = set();
  const input = el('input', { type: 'text', placeholder: tr('ai.doc.askPh'), 'aria-label': tr('ai.doc.askLabel'), spellcheck: 'false' });
  const send = el('button', { class: 'fd-send', 'aria-label': tr('ai.send'), title: tr('ai.send'), html: I.send });
  let sub = null; let hoverT = null;
  const closeSub = () => { if (sub) { sub.remove(); sub = null; } c.box.querySelectorAll('.fd-mi.on').forEach((n) => n.classList.remove('on')); };
  const openSub = (b, build, toggle) => {
    if (sub && sub._from === b) { if (toggle && sub._click) closeSub(); else if (toggle) sub._click = true; return; }
    closeSub();
    b.classList.add('on');
    sub = el('div', { class: 'fd-sub', role: 'menu' }, build());
    sub._from = b;
    sub._click = !!toggle;
    sub.addEventListener('mouseenter', () => clearTimeout(hoverT));
    c.box.append(sub);
    const br = b.getBoundingClientRect(); const cr = c.box.getBoundingClientRect();
    sub.style.top = Math.max(0, Math.min(br.top - cr.top - 6, innerHeight - cr.top - sub.offsetHeight - 10)) + 'px';
    if (langDir() === 'ltr') {
      if (cr.right + sub.offsetWidth + 6 > innerWidth - 8) sub.style.right = 'calc(100% + 6px)';
      else sub.style.left = 'calc(100% + 6px)';
    } else if (cr.left - sub.offsetWidth - 6 < 8) sub.style.left = 'calc(100% + 6px)';
    else sub.style.right = 'calc(100% + 6px)';
    const f = sub.querySelector('input'); if (f) f.focus();
  };
  const item = (icon, label, run, hasSub?) => {
    const b = el('button', { class: 'fd-mi', role: 'menuitem', 'aria-haspopup': hasSub ? 'menu' : null }, el('span', { class: 'ic', html: icon }), el('span', { class: 't' }, label), hasSub ? el('span', { class: 'ch', html: I.sub }) : null);
    b.addEventListener('click', () => run(b, true));
    b.addEventListener('mouseenter', () => {
      clearTimeout(hoverT);
      if (!hasSub) { hoverT = setTimeout(closeSub, 120); return; }
      if (sub && sub._from === b) return;
      hoverT = setTimeout(() => { if (b.matches(':hover')) run(b, false); }, 160);
    });
    b.addEventListener('mouseleave', () => clearTimeout(hoverT));
    return b;
  };
  const go = (fn) => () => { closeFedora(); fn(); };
  const toneSub = (b, tg) => openSub(b, () => [...TONES.map((x) => {
    const r = el('button', { class: 'fd-mi', role: 'menuitem' }, el('span', { class: 't' }, tr(x[1])), el('small', {}, tr(x[2])));
    r.addEventListener('click', go(() => runReview(t, toneAction(x))));
    return r;
  }), el('div', { class: 'fd-hint' }, tr('ai.doc.toneHint'))], tg);
  const sumSub = (b, tg) => openSub(b, () => {
    let len = st.aiSumLen || 'medium'; let fmt = st.aiSumFmt || 'bullets';
    const goBtn = el('button', { class: 'fd-btn primary wide' }, tr('ai.sum.run'));
    goBtn.addEventListener('click', go(() => { C.updateSettings({ aiSumLen: len, aiSumFmt: fmt }); runOutput(t, 'summary', { len, fmt }); }));
    return [el('div', { class: 'fd-mh' }, tr('ai.sum.length')), segRow(SUM_LEN.map(([v, lk]) => [v, tr(lk)]), () => len, (v) => { len = v; }, tr('ai.sum.lengthLabel')),
      el('div', { class: 'fd-mh' }, tr('ai.sum.format')), segRow(SUM_FMT.map(([v, lk]) => [v, tr(lk)]), () => fmt, (v) => { fmt = v; }, tr('ai.sum.formatLabel')),
      el('div', { class: 'fd-hint' }, tr('ai.sum.hint')), goBtn];
  }, tg);
  const explSub = (b, tg) => openSub(b, () => {
    let level = st.aiLevel || 'simple'; let example = st.aiExample !== false;
    const ck = el('button', { class: 'fd-ck' + (example ? ' on' : ''), role: 'checkbox', 'aria-checked': String(example) }, el('span', { class: 'bx', html: ICON.check }), tr('ai.explain.withExample'));
    ck.addEventListener('click', () => { example = !example; ck.classList.toggle('on', example); ck.setAttribute('aria-checked', String(example)); });
    const goBtn = el('button', { class: 'fd-btn primary wide' }, tr('ai.doc.explainRun'));
    goBtn.addEventListener('click', go(() => { C.updateSettings({ aiLevel: level, aiExample: example }); runOutput(t, 'explain', { level, example }); }));
    return [el('div', { class: 'fd-mh' }, tr('ai.explain.level')), segRow(LEVELS.map(([v, lk]) => [v, tr(lk)]), () => level, (v) => { level = v; }, tr('ai.explain.level')), ck, goBtn];
  }, tg);
  const trSub = (b, tg) => openSub(b, () => {
    const q = el('input', { type: 'text', placeholder: tr('translate.searchPh'), 'aria-label': tr('translate.searchLabel'), spellcheck: 'false' });
    const list = el('div', { class: 'fd-langs', role: 'listbox' });
    let rows = []; let focus = -1;
    const pick = (code) => { C.updateSettings({ aiTrRecent: [code, ...(set().aiTrRecent || []).filter((x) => x !== code)].slice(0, 3) }); closeFedora(); runOutput(t, 'translate', { lang: code }); };
    const isEn = getLang() === 'en';
    const row = (l) => { const r = el('button', { class: 'fd-lr', role: 'option' }, el('span', { class: 'n' }, isEn ? l[2] : l[1]), el('span', { class: 'en', dir: isEn ? 'rtl' : 'ltr' }, isEn ? l[1] : l[2])); r.addEventListener('click', () => pick(l[0])); r.addEventListener('mousemove', () => setF(rows.indexOf(r))); rows.push(r); return r; };
    const setF = (i) => { if (!rows.length) return; focus = (i + rows.length) % rows.length; rows.forEach((x, k) => x.classList.toggle('focus', k === focus)); rows[focus].scrollIntoView({ block: 'nearest' }); };
    const paint = () => {
      const f = q.value.trim(); const fl = f.toLowerCase();
      rows = []; list.replaceChildren(); focus = -1;
      if (!f) {
        const rec = [...new Set([...(set().aiTrRecent || []), 'en', 'fa', 'ar'])].map((cd) => LANGS.find((l) => l[0] === cd)).filter(Boolean).slice(0, 3);
        list.append(el('div', { class: 'fd-mh' }, tr('ai.tr.recent')), ...rec.map(row), el('div', { class: 'fd-mh' }, tr('ai.tr.allLangs')), ...LANGS.filter((l) => !rec.includes(l)).map(row));
      } else {
        const hit = LANGS.filter((l) => l[1].includes(f) || l[2].toLowerCase().includes(fl));
        list.append(...hit.map(row));
        if (!hit.length) list.append(el('div', { class: 'fd-mempty' }, tr('ai.tr.notFound', { query: f })));
        if (hit.length) setF(0);
      }
    };
    q.addEventListener('input', paint);
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setF(focus + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); setF(focus - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (focus >= 0) rows[focus].click(); }
    });
    paint();
    return [el('label', { class: 'fd-ms' }, el('span', { class: 'ic', html: ICON.search }), q), list,
      el('div', { class: 'fd-hint ok' }, tr('ai.tr.hint'))];
  }, tg);
  const change = [
    builtOn('clean') ? item(I.clean, tr('ai.doc.clean'), go(() => runReview(t, ACTIONS.clean))) : null,
    builtOn('tone') ? item(I.tone, tr('ai.doc.tone'), toneSub, true) : null,
  ].filter(Boolean);
  const outs = [
    builtOn('summary') ? item(S('M4 6h16M4 10h10M4 14h16M4 18h7'), tr('ai.doc.summary'), sumSub, true) : null,
    builtOn('explain') ? item(I.explain, tr('ai.doc.explain'), explSub, true) : null,
    builtOn('dev') ? item(S('M8 7.5L3.5 12L8 16.5M16 7.5L20.5 12L16 16.5M13.5 5l-3 14'), tr('ai.doc.dev'), go(() => runOutput(t, 'dev', {}))) : null,
    builtOn('translate') ? item(I.translate, tr('ai.doc.translate'), trSub, true) : null,
  ].filter(Boolean);
  const mine = prompts().filter(forDoc);
  const blocks = [];
  if (change.length) blocks.push([el('div', { class: 'fd-mh' }, tr('ai.doc.secEdit'), el('em', {}, tr('ai.doc.secEditSub'))), ...change]);
  if (outs.length) blocks.push([el('div', { class: 'fd-mh' }, tr('ai.doc.secNewTab'), el('em', {}, tr('ai.doc.secNewTabSub'))), ...outs]);
  if (mine.length) blocks.push([el('div', { class: 'fd-mh' }, tr('ai.myPrompts')), ...mine.map((p) => promptItem(p, go(() => runPrompt(t, range, p)), closeSub, () => clearTimeout(hoverT)))]);
  c.box.append(
    ...scopeSeg(t, 'doc', anchor).filter(Boolean),
    el('label', { class: 'fd-ask' }, el('span', { class: 'ic', html: aiIconHTML() }), input, send),
    ...blocks.flatMap((b, i) => (i ? [el('div', { class: 'fd-sep' }), ...b] : b)),
    el('div', { class: 'fd-foot' }, el('span', { class: 'fd-k' }, kb('Ctrl', 'Shift', 'J'), tr('ai.doc.shortcut')),
      el('button', { class: 'fd-link', onclick: () => { closeFedora(); C.openSettings('ai.prompts'); } }, tr('ai.managePrompts'))));
  const free = () => { const q = input.value.trim(); if (!q) return; closeFedora(); runDocFree(t, anchor, q); };
  send.addEventListener('click', (e) => { e.preventDefault(); free(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); free(); } });
  input.addEventListener('input', () => send.classList.toggle('on', !!input.value.trim()));
  c.place();
  requestAnimationFrame(() => input.focus());
}

// ---------- reviewing suggestions for the whole document, block by block ----------
const reviewKey = new PluginKey('nv-ai-review');
export const reviewPlugin = $prose(() => new Plugin({
  key: reviewKey,
  state: {
    init: () => ({ items: [], cur: null, groups: [] }),
    apply(tr, prev) {
      const meta = tr.getMeta(reviewKey);
      let { items, cur, groups } = prev;
      if (tr.docChanged) {
        const mp = (x) => ({ ...x, from: tr.mapping.map(x.from, 1), to: tr.mapping.map(x.to, -1) });
        items = items.map(mp).filter((x) => x.to > x.from);
        groups = groups.map(mp);
      }
      if (meta) {
        if (meta.items) items = meta.items;
        if (meta.add) items = [...items, ...meta.add];
        if (meta.remove) items = items.filter((x) => !meta.remove.includes(x.id));
        if (meta.groups) groups = meta.groups;
        if ('cur' in meta) cur = meta.cur;
      }
      if (cur && !items.some((x) => x.id === cur)) cur = null;
      return items === prev.items && cur === prev.cur && groups === prev.groups ? prev : { items, cur, groups };
    },
  },
  props: {
    decorations(state) {
      const { items, cur } = reviewKey.getState(state);
      if (!items.length) return null;
      const doc = state.doc;
      const decos = [];
      for (const it of items) {
        if (it.to > doc.content.size) continue;
        doc.nodesBetween(it.from, it.to, (node, pos) => {
          if (pos >= it.from && pos + node.nodeSize <= it.to && node.isBlock) { decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'fd-sug-old' + (it.id === cur ? ' cur' : '') })); return false; }
          return true;
        });
        decos.push(Decoration.widget(it.to, () => sugWidget(it), { side: 1, key: 'sug' + it.id + (it.id === cur ? 'c' : ''), ignoreSelection: true, stopEvent: () => true }));
      }
      return DecorationSet.create(doc, decos);
    },
  },
}));
const reviewOf = (t) => (t && t.crepe ? reviewKey.getState(getView(t.crepe).state) : { items: [], cur: null, groups: [] });
const sugView = new Map(); // suggestion id -> 'final' | 'diff' (the final text first)
function sugWidget(it) {
  const box = el('div', { class: 'fd-sug' + (it.cur ? ' cur' : ''), contenteditable: 'false', 'data-sug': it.id });
  const view = sugView.get(it.id) || 'final';
  // the final text, as it will read
  const fin = el('div', { class: 'fd-sug-fin', dir: dirOfText(it.newText) || 'auto' }, mdLite(it.newMd || it.newText));
  // the changes, line by line, each with the same direction rule as the document (any Persian letter → right to left)
  const diff = el('div', { class: 'fd-sug-txt', dir: dirOfText(it.newText) || 'auto' });
  const parts = wordDiff(it.oldText, it.newText) || [{ value: it.newText }];
  const lines = [[]];
  for (const p of parts) String(p.value).split('\n').forEach((seg, i) => { if (i) lines.push([]); if (seg) lines[lines.length - 1].push({ ...p, value: seg }); });
  for (const ln of lines) {
    const own = ln.filter((p) => !p.removed).map((p) => p.value).join('') || ln.map((p) => p.value).join('');
    const row = el('div', { class: 'ln', dir: dirOfText(own) || 'auto' });
    if (!ln.length) row.append(el('br'));
    for (const p of ln) row.append(p.added ? el('ins', {}, p.value) : p.removed ? el('del', {}, p.value) : document.createTextNode(p.value));
    isolatePhrases(row);
    diff.append(row);
  }
  fin.hidden = view !== 'final'; diff.hidden = view !== 'diff';
  const tab = (k, l) => el('button', { class: 'fd-sug-v' + (view === k ? ' on' : ''), role: 'tab', 'aria-selected': String(view === k), 'data-view': k, 'data-id': it.id }, l);
  box.append(
    el('div', { class: 'fd-sug-h' }, el('span', { class: 'ic', html: aiIconHTML() }), el('span', {}, tr('ai.review.suggestion')),
      el('span', { class: 'fd-sug-tabs', role: 'tablist' }, tab('final', tr('ai.review.tabResult')), tab('diff', tr('ai.review.tabChanges'))),
      el('span', { class: 'sp' }),
      el('button', { class: 'fd-sug-b no', 'data-act': 'no', 'data-id': it.id, title: tr('ai.review.rejectTitle'), 'aria-label': tr('common.reject') }, el('span', { class: 'ic', html: ICON.x }), tr('common.reject')),
      el('button', { class: 'fd-sug-b', 'data-act': 'tab', 'data-id': it.id, title: tr('ai.review.untouched') }, el('span', { class: 'ic', html: ICON.file || ICON.plus }), tr('ai.review.inNewDoc')),
      el('button', { class: 'fd-sug-b ok', 'data-act': 'ok', 'data-id': it.id }, el('span', { class: 'ic', html: ICON.check }), tr('ai.review.applyHere'))),
    fin, diff);
  return box;
}
/** the document as it would be with these suggestions applied (the document itself is not touched) */
function docWith(t, ids) {
  const view = getView(t.crepe);
  let tr = view.state.tr;
  const list = reviewOf(t).items.filter((x) => ids.includes(x.id)).sort((a, b) => b.from - a.from);
  for (const it of list) tr = replaceRange(t, { from: it.from, to: it.to, inline: false }, it.newMd, tr).tr;
  return markdownOfDoc(t.crepe, tr.doc);
}
async function toNewDoc(t, ids, rv) {
  const md = docWith(t, ids);
  rejectItems(t, ids);
  const n = await C.newTabBeside(t, { content: md, title: `${rv.cmd}: ${docTitle(t)}` });
  if (n) C.toast(tr('ai.review.openedNewDoc'), 'ok', { sub: tr('ai.review.openedNewDocHint') });
  return n;
}

/** one transaction: the given suggestions applied from the end backwards (earlier positions stay valid) */
function acceptItems(t, ids, rv) {
  const view = getView(t.crepe);
  const { items } = reviewOf(t);
  const list = items.filter((x) => ids.includes(x.id)).sort((a, b) => b.from - a.from);
  if (!list.length) return 0;
  if (t.locked) { C.showLocked(); return 0; }
  let tx = view.state.tr;
  const marks = [];
  const done = [];
  for (const it of list) {
    let cur;
    try { cur = tx.doc.textBetween(it.from, it.to, '\n', ' ').trim(); } catch { continue; }
    // the user changed this part meanwhile: the suggestion no longer fits
    if (cur !== it.oldText) { done.push(it.id); continue; }
    const r = replaceRange(t, { from: it.from, to: it.to, inline: false }, it.newMd, tx);
    tx = r.tr;
    marks.push({ id: newAiMarkId(), time: Date.now(), cmd: rv.cmd, scope: tr('ai.scope.doc'), inline: false,
      from: r.from, to: r.to, beforeMd: it.oldMd, afterMd: it.newMd, beforeText: it.oldText, afterText: r.tr.doc.textBetween(r.from, r.to, '\n', ' ').trim(), hist: rv.hist });
    done.push(it.id);
  }
  const mapped = marks;
  closeHistory(tx);
  tx.setMeta(reviewKey, { remove: done });
  view.dispatch(tx.scrollIntoView());
  view.dispatch(closeHistory(view.state.tr));
  // positions: each replacement happened at a lower position than the ones before it, so the earlier
  // markers moved by the later edits; find them again by their text
  const doc = getView(t.crepe).state.doc;
  const placed = mapped.map((m) => ({ ...m, ...(locate(doc, m) || { from: m.from, to: m.to }) })).filter((m) => m.to <= doc.content.size);
  if (placed.length) view.dispatch(view.state.tr.setMeta(markKey, { set: [...marksOf(t), ...placed] }).setMeta('addToHistory', false));
  rv.accepted += placed.length;
  persistMarks(t);
  C.marksChanged(t);
  return placed.length;
}
function rejectItems(t, ids) {
  const view = getView(t.crepe);
  view.dispatch(view.state.tr.setMeta(reviewKey, { remove: ids }).setMeta('addToHistory', false));
}

/** the floating stack at the bottom centre of a tab (review bar, output bar, their errors) */
function floatBox(t) {
  let f = t.pane.querySelector(':scope > .fd-float');
  if (!f) { f = el('div', { class: 'fd-float' }, el('div', { class: 'fd-float-in' })); }
  t.pane.append(f); // always the last child, so it sticks to the bottom of the view
  return f.firstChild;
}
const reviewRun = new WeakMap(); // tab -> { bar, cmd, hist, accepted, total, busy, cancel, paint }
function reviewBar(t, rv) {
  const bar = el('div', { class: 'fd-review', dir: langDir(), role: 'toolbar', 'aria-label': tr('ai.review.barLabel', { name: aiName() }) });
  floatBox(t).append(bar);
  const focusItem = (dir) => {
    const { items, cur } = reviewOf(t);
    if (!items.length) return;
    const sorted = [...items].sort((a, b) => a.from - b.from);
    let i = sorted.findIndex((x) => x.id === cur);
    i = i < 0 ? 0 : (i + dir + sorted.length) % sorted.length;
    const it = sorted[i];
    const v = getView(t.crepe);
    v.dispatch(v.state.tr.setMeta(reviewKey, { cur: it.id }).setMeta('addToHistory', false));
    const node = t.pane.querySelector(`[data-sug="${it.id}"]`);
    if (node) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    rv.paint();
  };
  rv.paint = () => {
    const { items, cur } = reviewOf(t);
    const sorted = [...items].sort((a, b) => a.from - b.from);
    const idx = sorted.findIndex((x) => x.id === cur);
    const failed = rv.failedAt !== null;
    const finished = !rv.busy && !failed && !items.length;
    bar.replaceChildren(...[
      rv.busy ? workFig(36) : el('b', { class: 'fd-brand' }, el('span', { class: 'ic', html: aiIconHTML() }), el('span', { class: 'nm' }, rv.cmd)),
      rv.busy ? el('span', { class: 'fd-wk' }, ...workLine(rv.waiting ? 'waiting' : rv.kind || 'rewrite'), rv.total > 1 ? el('small', {}, tr('ai.partOf', { done: fa(rv.done + 1), total: fa(rv.total) })) : null) : null,
      (rv.busy || failed) && !items.length ? null : el('span', { class: 'cnt' }, finished ? (rv.accepted ? tr('ai.review.doneApplied', { count: fa(rv.accepted) }) : (rv.found ? tr('ai.review.done') : tr('ai.review.noSuggestions'))) : rv.accepted ? tr('ai.review.countAccepted', { count: fa(items.length), accepted: fa(rv.accepted) }) : tr('ai.review.count', { count: fa(items.length) })),
      items.length ? el('div', { class: 'fd-nav' },
        el('button', { 'aria-label': tr('ai.review.prev'), title: tr('ai.review.prev'), html: ICON.chevUp, onclick: () => focusItem(-1) }),
        el('span', {}, idx >= 0 ? tr('ai.indexOf', { current: fa(idx + 1), total: fa(items.length) }) : fa(items.length)),
        el('button', { 'aria-label': tr('ai.review.next'), title: tr('ai.review.next'), html: ICON.chevDown, onclick: () => focusItem(1) })) : null,
      el('span', { class: 'sp' }),
      items.length ? el('button', { class: 'fd-btn ghost sm', onclick: () => { rejectItems(t, items.map((x) => x.id)); rv.paint(); maybeEnd(); } }, tr('ai.review.rejectAll')) : null,
      items.length && !rv.busy ? el('button', { class: 'fd-btn sm', title: tr('ai.review.untouched'), onclick: () => { toNewDoc(t, items.map((x) => x.id), rv).then(() => { rv.paint(); maybeEnd(); }); } }, rv.accepted ? tr('ai.review.restNewDoc') : tr('ai.review.allNewDoc')) : null,
      items.length ? el('button', { class: 'fd-btn primary sm', onclick: () => { acceptItems(t, items.map((x) => x.id), rv); rv.paint(); maybeEnd(); } }, rv.accepted ? tr('ai.review.applyRest') : tr('ai.review.applyAll')) : null,
      rv.busy ? el('button', { class: 'fd-btn sm', onclick: () => rv.cancel && rv.cancel() }, el('span', { class: 'ic', html: I.stop }), tr('common.stop')) : null,
      el('button', { class: 'fd-x', 'aria-label': tr('ai.review.close'), title: tr('ai.review.close'), html: ICON.x, onclick: () => endReview(t) })].filter(Boolean));
  };
  const maybeEnd = () => {
    const { items } = reviewOf(t);
    if (!rv.busy && rv.failedAt === null && !items.length) { finishHistory(t, rv); setTimeout(() => { if (reviewRun.get(t) === rv && !reviewOf(t).items.length) endReview(t); }, 2500); }
  };
  rv.maybeEnd = maybeEnd;
  rv.bar = bar;
  rv.paint();
}
function finishHistory(t, rv) {
  if (rv.histDone || !rv.accepted) return;
  rv.histDone = true;
  void keepVersion(t, 'ai', rv.cmd);
}
function endReview(t) {
  const rv = reviewRun.get(t);
  if (!rv) return;
  if (rv.busy && rv.cancel) rv.cancel();
  rv.busy = false;
  finishHistory(t, rv);
  if (t.crepe) { const v = getView(t.crepe); v.dispatch(v.state.tr.setMeta(reviewKey, { items: [], groups: [], cur: null }).setMeta('addToHistory', false)); }
  rv.notice?.remove();
  rv.bar.remove();
  reviewRun.delete(t);
}

/** the document's text blocks, in groups small enough for one request each */
function blockGroups(doc, max = 2600) {
  const groups = [];
  let g = null;
  doc.forEach((node, pos) => {
    const skip = SKIP_BLOCK.has(node.type.name) || !node.textContent.trim();
    if (skip) { g = null; return; }
    const len = node.textContent.length;
    if (!g || g.len + len > max) { g = { from: pos, to: pos + node.nodeSize, len: 0 }; groups.push(g); }
    g.to = pos + node.nodeSize; g.len += len;
  });
  return groups;
}
const blocksIn = (doc, from, to) => { const out = []; doc.forEach((node, pos) => { if (pos >= from && pos + node.nodeSize <= to) out.push({ node, pos }); }); return out; };

async function runReview(t, action, presetMd = null) {
  if (!(await noticeOk())) return;
  if (reviewRun.get(t)) endReview(t);
  const view = getView(t.crepe);
  const doc = view.state.doc;
  const groups = presetMd != null ? [{ from: 0, to: doc.content.size }] : blockGroups(doc);
  if (!groups.length) { C.toast(tr('ai.review.noText'), 'info'); return; }
  const hist = (await keepVersion(t, 'auto'))?.id ?? null;
  const ids = groups.map((_g, i) => 'g' + i);
  view.dispatch(view.state.tr.setMeta(reviewKey, { items: [], groups: groups.map((g, i) => ({ id: ids[i], from: g.from, to: g.to })), cur: null }).setMeta('addToHistory', false));
  const rv: Review = { cmd: action.label, kind: action.kind || 'rewrite', hist, accepted: 0, total: groups.length, done: 0, busy: true, waiting: false, failedAt: null, found: 0, cancel: null };
  reviewRun.set(t, rv);
  reviewBar(t, rv);
  let stopped = false;
  rv.cancel = () => { stopped = true; if (rv.job) rv.job.cancel(); };
  let closed = false; // the tab and its editor are gone
  const sys = editSystem() + '\nThe text is several blocks (paragraphs, headings, list items) separated by blank lines. Keep exactly the same blocks in the same order, one for one, separated by blank lines.';
  const onWaiting = (waiting: boolean) => { rv.waiting = waiting; rv.paint(); };
  const work = async (from: number) => {
    const over = addWork(t, () => { closed = true; rv.cancel(); });
    for (let i = from; i < groups.length && !stopped; i++) {
      const g = reviewOf(t).groups.find((x) => x.id === ids[i]);
      if (!g || g.to <= g.from) { rv.done++; continue; }
      const md = markdownOf(t.crepe, g.from, g.to);
      let out;
      if (presetMd != null) out = presetMd;
      else {
        rv.job = runWhole({ system: sys, messages: [{ role: 'user', text: `Instruction: ${action.instr}\n\nText:\n${md}` }], temperature: 0.3 }, undefined, onWaiting);
        try { out = cleanReply((await rv.job.promise).text); } catch (e) {
          if (e && e.kind === 'cancelled') break;
          rv.failedAt = i; // what the parts before gave stays, and the work can go on from here
          sayFailed(e);
          break;
        }
      }
      // pair the old blocks with the new ones; a different count becomes one suggestion for the whole part
      const cur = reviewOf(t).groups.find((x) => x.id === ids[i]);
      const d = getView(t.crepe).state.doc;
      const olds = blocksIn(d, cur.from, cur.to);
      let parsed;
      try { parsed = parseMarkdown(t.crepe, out); } catch { parsed = null; }
      const add = [];
      const mk = (from, to, newMd, oldMd) => {
        const oldText = d.textBetween(from, to, '\n', ' ').trim();
        const newText = plainOfMd(t, newMd);
        if (oldText.replace(/\s+/g, ' ') === newText.replace(/\s+/g, ' ')) return;
        add.push({ id: 's' + Math.random().toString(36).slice(2, 9), from, to, newMd, oldMd, oldText, newText });
      };
      if (parsed && parsed.childCount === olds.length) {
        olds.forEach((o, k) => {
          const newNode = parsed.child(k);
          let one; try { one = markdownOfNode(t.crepe, newNode); } catch { one = newNode.textContent; }
          mk(o.pos, o.pos + o.node.nodeSize, one, markdownOf(t.crepe, o.pos, o.pos + o.node.nodeSize));
        });
      } else if (out.trim()) mk(cur.from, cur.to, out, md);
      rv.found += add.length;
      if (add.length) {
        const v = getView(t.crepe);
        const first = !reviewOf(t).items.length;
        v.dispatch(v.state.tr.setMeta(reviewKey, first ? { add, cur: add[0].id } : { add }).setMeta('addToHistory', false));
        if (first) requestAnimationFrame(() => { const n = t.pane.querySelector(`[data-sug="${add[0].id}"]`); if (n) n.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      }
      rv.done++;
      rv.paint();
    }
    over();
    if (closed) { reviewRun.delete(t); return; }
    rv.busy = false;
    rv.waiting = false;
    if (reviewRun.get(t) === rv) { rv.paint(); rv.maybeEnd(); }
  };
  /** above the bar, which stays free: what the parts before gave is accepted there */
  function sayFailed(e) {
    const [title, text] = errorText(e, () => {});
    const from = rv.failedAt;
    rv.notice = notice({
      kind: errKind(e), title, text: from ? tr('ai.out.partialDone', { done: fa(from), total: fa(rv.total) }) : text, className: 'fd-srcerr',
      actions: [{ label: from ? tr('ai.out.resumeFrom', { part: fa(from + 1) }) : tr('common.tryAgain'), run: () => { rv.notice.remove(); rv.failedAt = null; rv.busy = true; rv.paint(); void work(from); }, tone: 'primary' }],
    });
    rv.bar.before(rv.notice);
  }
  await work(0);
}
// a click on a suggestion's buttons inside the document
function onSugClick(e) {
  const v = e.target.closest && e.target.closest('.fd-sug-v');
  if (v) {
    e.preventDefault(); e.stopPropagation();
    const box = v.closest('.fd-sug');
    sugView.set(v.dataset.id, v.dataset.view);
    box.querySelectorAll('.fd-sug-v').forEach((x) => { const on = x === v; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
    box.querySelector('.fd-sug-fin').hidden = v.dataset.view !== 'final';
    box.querySelector('.fd-sug-txt').hidden = v.dataset.view !== 'diff';
    return;
  }
  const b = e.target.closest && e.target.closest('.fd-sug-b');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const t = C.tabOf(b);
  const rv = t && reviewRun.get(t);
  if (!rv) return;
  if (b.dataset.act === 'ok') acceptItems(t, [b.dataset.id], rv);
  else if (b.dataset.act === 'tab') { toNewDoc(t, [b.dataset.id], rv).then(() => { rv.paint(); rv.maybeEnd(); }); }
  else rejectItems(t, [b.dataset.id]);
  // the next suggestion becomes the current one
  const { items } = reviewOf(t);
  if (items.length) { const v = getView(t.crepe); v.dispatch(v.state.tr.setMeta(reviewKey, { cur: [...items].sort((x, y) => x.from - y.from)[0].id }).setMeta('addToHistory', false)); }
  rv.paint(); rv.maybeEnd();
}

// ---------- a free instruction for the whole document ----------
async function runDocFree(t, anchor, q) {
  if (!(await noticeOk())) return;
  const view = getView(t.crepe);
  const md = t.crepe.getMarkdown();
  if (md.length > 60000) { C.toast(tr('ai.doc.tooLongFree'), 'warn', { sub: tr('ai.doc.tooLongFreeHint') }); return; }
  const range = { from: 0, to: view.state.doc.content.size, doc: true, anchor };
  const c = card('fd-diff', aiName(), t, range);
  const short = q.length > 30 ? q.slice(0, 30) + '…' : q;
  let job = null;
  c.onClose = () => job && job.cancel();
  const paintWait = () => {
    c.box.replaceChildren(brandHead(el('span', { class: 'fd-q' }, `«${short}»`)),
      el('div', { class: 'fd-body' }, el('div', { class: 'fd-txt' }, el('span', { class: 'fd-busy' }, el('span', { class: 'fd-spin' }), tr('ai.doc.thinking')))),
      el('div', { class: 'fd-foot' }, el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: () => job && job.cancel() }, el('span', { class: 'ic', html: I.stop }), tr('common.stop'), kb('Esc'))));
    c.place();
  };
  paintWait();
  const sys = editSystem() + '\n\n' + FREE_SYSTEM_TAIL + '\n' + langRule().replace('the answer', 'any answer') + '\nFor [[EDIT]] return the whole document.';
  job = runWhole({ system: sys, messages: [{ role: 'user', text: `Instruction: ${q}\n\nText:\n${md}` }], temperature: 0.4 }, undefined, (waiting) => { sayWaiting(t, waiting); });
  const endWork = startWork(t, 'think', () => job && job.cancel());
  job.promise.then(endWork, endWork);
  job.promise.then((r) => {
    const raw = String(r.text || '');
    const out = cleanReply(raw);
    c.onClose = null;
    if (/^\s*\[\[ANSWER\]\]/.test(raw)) { runAnswer(t, range, { kind: 'free-answer', question: q, answer: out }); return; }
    closeFedora();
    runReview(t, { label: `«${short}»`, instr: q }, out);
  }).catch((e) => {
    if (e && e.kind === 'cancelled') { closeFedora(); return; }
    c.box.replaceChildren(brandHead(el('span', { class: 'fd-q' }, `«${short}»`)), el('div', { class: 'fd-body' }, errBox(e, () => { closeFedora(); runDocFree(t, anchor, q); })),
      el('div', { class: 'fd-foot' }, el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: closeFedora }, tr('common.close'))));
    c.place();
  });
}

// ---------- outputs in a new tab: summary, explanation, developer document, translation ----------
const OUT_ICON = {
  summary: 'M4 6h16M4 10h10M4 14h16M4 18h7',
  explain: 'M12 17v.01M12 13.5c0-2 2.5-2 2.5-4a2.5 2.5 0 0 0-5 0M21.25 12a9.25 9.25 0 1 1-18.5 0a9.25 9.25 0 0 1 18.5 0z',
  dev: 'M8 7.5L3.5 12L8 16.5M16 7.5L20.5 12L16 16.5M13.5 5l-3 14',
  translate: 'M3 5.5h9M7.5 3.5v2M5 5.5c.9 3.2 3.2 5.8 6.5 7.3M10 5.5c-.9 3.2-3.2 5.8-6.5 7.3M12.5 20.5l4-9l4 9M13.8 17.5h5.4',
};
export const outIcon = (kind, icon) => S(kind === 'prompt' ? promptIcon(icon) : OUT_ICON[kind] || OUT_ICON.summary);
const langName = (code) => { const l = LANGS.find((x) => x[0] === code); return l ? (getLang() === 'en' ? l[2] : l[1]) : code; };
const langEn = (code) => { const l = LANGS.find((x) => x[0] === code); return l ? l[2] : code; };
const MAX_DOC = 120000;

function outPrompt(kind, o, title) {
  const lang = langRule().replace('the answer', 'it');
  if (kind === 'summary') {
    const len = { short: 'short: 3 to 5 sentences in total', medium: 'medium: about one fifth of the document', long: 'detailed: follow the document’s own headings, with a short summary under each' }[o.len || 'medium'];
    const fmt = o.fmt === 'para' ? 'Write it as paragraphs.' : 'Write it as bullet points (one idea per bullet).';
    return { system: `You summarize documents. Write the summary as Markdown in the document’s language. Start with a level-1 heading «خلاصه: ${title}» (in English documents: "Summary: ${title}"). Length: ${len}. ${fmt} Keep facts, numbers and names exactly; add nothing that is not in the document. Reply with only the summary.`, label: tr('ai.out.summaryOf', { len: tr((SUM_LEN.find((x) => x[0] === (o.len || 'medium')) || SUM_LEN[1])[1]) }) };
  }
  if (kind === 'explain') {
    return { system: `You explain documents to a reader. ${lang} Explanation level: ${LEVEL_EN[o.level || 'simple']}. Write Markdown with short sections. Start with a level-1 heading «توضیح: ${title}» (in English: "Explanation: ${title}"). Go through the main ideas in the document’s order, in plain words.${o.example ? ' After each main idea add a short concrete example under a "### مثال" heading ("### Example" in English).' : ''} Do not invent facts. Reply with only the explanation.`, label: tr('ai.out.explainOf', { level: tr((LEVELS.find((x) => x[0] === (o.level || 'simple')) || LEVELS[0])[1]) }) };
  }
  if (kind === 'dev') {
    return { system: `You turn documents into developer-ready specifications. Write Markdown in the document’s language with these sections (translate the headings into the document’s language): # ${title}: سند فنی; ## هدف; ## کاربران و سناریوها; ## User Stories (“به‌عنوان … می‌خواهم … تا …”); ## معیارهای پذیرش (a checklist, “- [ ] …”); ## حالت‌های مرزی و خطاها; ## داده‌ها و رابط‌ها (only if they can be inferred); ## پرسش‌های باز. Use only what the document says; mark every assumption with “(فرض)”. Reply with only the document.`, label: tr('ai.doc.dev') };
  }
  return { system: `You translate Markdown documents into ${langEn(o.lang)}. Keep the Markdown exactly: headings, lists, tables, links, images and inline code stay in place; code blocks stay unchanged. Translate naturally and fluently${o.lang === 'fa' ? ', with correct Persian half-spaces' : ''}. Reply with only the translation.`, label: tr('ai.out.translateTo', { lang: langName(o.lang) }) };
}

async function runOutput(src, kind, o) {
  if (!(await noticeOk())) return;
  const title = docTitle(src);
  let md = kind === 'prompt' ? o.input : src.crepe.getMarkdown();
  if (!md.trim()) { C.toast(tr('ai.out.emptyDoc'), 'info'); return; }
  const cut = md.length > MAX_DOC;
  if (cut && kind !== 'translate' && kind !== 'prompt') md = md.slice(0, MAX_DOC);
  const { system, label } = kind === 'prompt' ? o : outPrompt(kind, o, title);
  const tabName = (kind === 'prompt' ? o.label : { summary: tr('ai.out.tab.summary'), explain: tr('ai.out.tab.explain'), dev: tr('ai.out.tab.dev'), translate: tr('ai.out.tab.translate') }[kind]) + ': ' + title;
  const t = await C.newTabBeside(src, { title: tabName });
  if (!t) return;
  t.aiOut = { kind, icon: o.icon, working: true };
  C.renderTabs();
  // the line above the document: where it came from, progress, stop / make again. Not part of the text.
  const bar = el('div', { class: 'fd-srcbar', dir: langDir() });
  floatBox(t).append(bar);
  const srcLink = el('button', { class: 'fd-link', onclick: () => C.activate(src) }, docTitle(src));
  let job = null; let stopped = false; let closed = false;
  addWork(t, () => { closed = true; stopped = true; if (job) job.cancel(); });
  const paintBar = (s: OutputProgress) => {
    const wk = { summary: 'summary', explain: 'explain', translate: 'translate', prompt: 'prompt' }[kind] || 'rewrite';
    bar.replaceChildren(...[s.working ? workFig(36) : el('span', { class: 'ic', html: aiIconHTML() }),
      s.working ? el('span', { class: 'fd-wk' }, ...workLine(s.waiting ? 'waiting' : wk)) : el('span', { class: 'tx' }, label, tr('ai.out.from'), srcLink, cut && kind !== 'translate' && kind !== 'prompt' ? tr('ai.out.firstPartOnly') : ''),
      s.total > 1 ? el('span', { class: 'fd-prog' }, el('span', { class: 'pg', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(s.total), 'aria-valuenow': String(s.done) }, el('i', { style: `width:${Math.round((s.done / s.total) * 100)}%` })), tr('ai.partOf', { done: fa(Math.min(s.done + 1, s.total)), total: fa(s.total) })) : null,
      el('span', { class: 'sp' }),
      s.working ? el('button', { class: 'fd-btn sm', onclick: () => { stopped = true; if (job) job.cancel(); } }, el('span', { class: 'ic', html: I.stop }), tr('common.stop')) : s.err ? null : el('button', { class: 'fd-btn sm', onclick: () => { runOutputInto(); } }, el('span', { class: 'ic', html: ICON.refresh }), tr('ai.out.regenerate')),
      el('button', { class: 'fd-x', 'aria-label': tr('ai.out.closeBar'), title: s.working ? tr('ai.out.stopAndClose') : tr('common.close'), html: ICON.x, onclick: () => {
        if (s.working) { stopped = true; if (job) job.cancel(); }
        bar.remove(); t.pane.querySelectorAll('.fd-srcerr').forEach((n) => n.remove());
      } })].filter(Boolean));
    if (s.err) {
      const [et, ex] = errorText(s.err, () => {});
      const note: HTMLElement = notice({ kind: errKind(s.err), title: et, text: s.partial ? tr('ai.out.partialDone', { done: fa(s.done), total: fa(s.total) }) : ex, className: 'fd-srcerr', actions: [
        ...(s.partial ? [{ label: tr('ai.out.keepPartial'), run: () => { note.remove(); } }] : []),
        { label: s.partial ? tr('ai.out.resumeFrom', { part: fa(s.done + 1) }) : tr('common.tryAgain'), run: () => { note.remove(); s.resume(); }, tone: 'primary' },
      ] });
      bar.before(note);
    }
  };
  let shown = ''; let timer = 0;
  const show = (text, now?) => {
    if (closed) return;
    shown = text;
    if (now) { clearTimeout(timer); timer = 0; setMarkdown(t.crepe, text); return; }
    if (timer) return;
    timer = setTimeout(() => { timer = 0; if (!closed) setMarkdown(t.crepe, shown); }, 280);
  };
  const end = () => { t.aiOut = { kind, icon: o.icon, working: false }; C.renderTabs(); };
  const runOutputInto = async () => {
    stopped = false;
    t.pane.querySelectorAll('.fd-srcerr').forEach((n) => n.remove());
    if (kind !== 'translate') {
      const s: OutputProgress = { working: true, total: 1, done: 0 };
      t.aiOut.working = true; C.renderTabs();
      paintBar(s); floatBox(t).append(bar);
      job = runWhole({ system, messages: [{ role: 'user', text: md }], temperature: 0.4 }, (x) => show(cleanReply(x)), (waiting) => { s.waiting = waiting; paintBar(s); });
      try {
        const r = await job.promise;
        show(cleanReply(r.text), true);
        s.working = false; paintBar(s); end();
        if (r.fallback) C.toast(tr('ai.toast.fallbackUsed'), 'info', { sub: tr('ai.toast.fallbackHint', { model: r.model }) });
      } catch (e) {
        s.working = false;
        if (!(e && e.kind === 'cancelled')) { s.err = e; s.resume = runOutputInto; }
        paintBar(s); end();
      }
      return;
    }
    // translation: part by part, so a long document never hits the reply limit and a cut keeps what is done
    const parts = chunksOf(src, md);
    const outParts = [];
    const s: OutputProgress = { working: true, total: parts.length, done: 0 };
    const step = async (from) => {
      s.working = true; s.err = null; t.aiOut.working = true; C.renderTabs();
      t.pane.querySelectorAll('.fd-srcerr').forEach((n) => n.remove());
      for (let i = from; i < parts.length && !stopped; i++) {
        s.done = i; paintBar(s);
        job = runWhole({ system, messages: [{ role: 'user', text: parts[i] }], temperature: 0.3 }, (x) => show([...outParts.slice(0, i), cleanReply(x)].join('\n\n')), (waiting) => { s.waiting = waiting; paintBar(s); });
        try {
          const r = await job.promise;
          outParts[i] = cleanReply(r.text);
          show(outParts.slice(0, i + 1).join('\n\n'), true);
        } catch (e) {
          show(outParts.slice(0, i).join('\n\n'), true);
          s.working = false;
          if (!(e && e.kind === 'cancelled')) { s.err = e; s.partial = i > 0; s.done = i; s.resume = () => step(i); }
          paintBar(s); end();
          return;
        }
      }
      s.done = parts.length; s.working = false; paintBar(s); end();
    };
    await step(0);
  };
  await runOutputInto();
}
/** a document cut at block boundaries into parts of up to ~3500 characters */
function chunksOf(t, md) {
  const doc = getView(t.crepe).state.doc;
  const parts = [];
  let cur = null;
  doc.forEach((node, pos) => {
    const len = node.textContent.length + 20;
    if (!cur || cur.len + len > 3500) { cur = { from: pos, to: pos + node.nodeSize, len: 0 }; parts.push(cur); }
    cur.to = pos + node.nodeSize; cur.len += len;
  });
  const out = parts.map((p) => markdownOf(t.crepe, p.from, p.to)).filter((x) => x.trim());
  return out.length ? out : [md];
}

// =====================================================================
// Phase 3: my prompts and skills
// A prompt is a saved instruction; with examples or reference files it becomes a skill.
// =====================================================================
export const BUILT = [['translate', 'ai.built.translate'], ['explain', 'ai.built.explain'], ['clean', 'ai.built.clean'], ['tone', 'ai.built.tone'], ['length', 'ai.built.length'], ['summary', 'ai.built.summary'], ['dev', 'ai.built.dev']];
export const builtOn = (k) => !(set().aiBuiltOff || {})[k];
export const prompts = () => (Array.isArray(set().aiPrompts) ? set().aiPrompts : []);
const usesSel = (p) => /\{\{selection\}\}/.test(p.text || '');
const usesDoc = (p) => /\{\{document\}\}/.test(p.text || '');
/** on selected text: prompts that use the selection, or name neither the selection nor the document */
const forSel = (p) => p.on !== false && (usesSel(p) || !usesDoc(p));
/** on the whole document: prompts that do not need a selection */
const forDoc = (p) => p.on !== false && !usesSel(p);
export const savePrompts = (list) => { C.updateSettings({ aiPrompts: list }); paintSlots(); };

function promptItem(p, run, closeSub, keep) {
  const b = el('button', { class: 'fd-mi', role: 'menuitem', title: descOf(p) }, el('span', { class: 'ic', html: S(promptIcon(p.icon)) }), el('span', { class: 't' }, p.name), isSkill(p) ? el('span', { class: 'fd-tag sk' }, tr('ai.skill')) : null);
  b.addEventListener('click', run);
  b.addEventListener('mouseenter', () => { keep(); setTimeout(closeSub, 120); });
  return b;
}

// ---------- running a prompt ----------
function skillContext(p) {
  const out = [];
  if (p.files && p.files.length) {
    out.push('Reference files from the user. Follow their structure, headings and conventions:');
    for (const f of p.files) out.push(`<file name="${f.name}">\n${f.text}\n</file>`);
  }
  if (p.examples && p.examples.length) {
    out.push('Examples of an input and the output the user expects. Match their structure, length and tone; never copy their facts:');
    p.examples.forEach((x, i) => out.push(`<example n="${i + 1}">\n<input>\n${x.input}\n</input>\n<output>\n${x.output}\n</output>\n</example>`));
  }
  return out.length ? '\n\n' + out.join('\n') : '';
}
function promptUser(p, t, selMd) {
  const docMd = usesDoc(p) || selMd == null ? t.crepe.getMarkdown().slice(0, MAX_DOC) : null;
  const text = String(p.text || '')
    .replace(/\{\{selection\}\}/g, selMd != null ? '[SELECTION]' : '[DOCUMENT]')
    .replace(/\{\{document\}\}/g, '[DOCUMENT]')
    .replace(/\{\{filename\}\}/g, `«${docTitle(t)}»`);
  const parts = [`Instruction: ${text}`];
  if (selMd != null) parts.push(`[SELECTION]:\n${selMd}`);
  if (docMd != null) parts.push(`[DOCUMENT]:\n${docMd}`);
  return parts.join('\n\n');
}
async function runPrompt(t, range, p) {
  const docMode = !range || range.doc;
  const selMd = docMode ? null : selectionMd(t, range);
  const user = promptUser(p, t, selMd);
  const ctx = skillContext(p);
  const plainSys = [`You are «${aiName()}», an assistant inside Fedo, a Markdown editor. Follow the user’s saved instruction.`,
    langRule().replace('the answer', 'the result').replace('the user’s text', 'the text it works on'),
    'Reply with ONLY the result as Markdown: no preface, no explanation, no code fences around it.'].join('\n') + ctx;
  if (p.output === 'tab') { runOutput(t, 'prompt', { system: plainSys, label: p.name, input: user, icon: p.icon }); return; }
  const r = docMode ? { from: 0, to: getView(t.crepe).state.doc.content.size, doc: true, anchor: range && range.anchor } : range;
  if (p.output === 'below') { runAnswer(t, r, { kind: 'prompt', name: p.name, system: plainSys, userText: user }); return; }
  const editSys = editSystem() + `\nThe instruction talks about ${docMode ? '[DOCUMENT]' : '[SELECTION]'}: reply with only the new Markdown that replaces it.` + ctx;
  if (!docMode) { runEdit(t, range, { label: p.name, instr: p.name, system: editSys, userText: user, kind: 'prompt' }); return; }
  runDocPrompt(t, r, p, editSys, user);
}
async function runDocPrompt(t, range, p, system, user) {
  if (!(await noticeOk())) return;
  const c = card('fd-diff', aiName(), t, range);
  let job = null;
  c.onClose = () => job && job.cancel();
  c.box.replaceChildren(brandHead(el('span', { class: 'fd-q' }, p.name)),
    el('div', { class: 'fd-body' }, el('div', { class: 'fd-txt' }, el('span', { class: 'fd-busy' }, el('span', { class: 'fd-spin' }), tr('ai.doc.writing')))),
    el('div', { class: 'fd-foot' }, el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: () => job && job.cancel() }, el('span', { class: 'ic', html: I.stop }), tr('common.stop'), kb('Esc'))));
  c.place();
  job = runWhole({ system, messages: [{ role: 'user', text: user }], temperature: 0.4 }, undefined, (waiting) => { sayWaiting(t, waiting); });
  const endWork = startWork(t, 'prompt', () => job && job.cancel());
  job.promise.then(endWork, endWork);
  job.promise.then((r) => {
    c.onClose = null;
    closeFedora();
    runReview(t, { label: p.name, instr: p.name }, cleanReply(r.text));
  }).catch((e) => {
    if (e && e.kind === 'cancelled') { closeFedora(); return; }
    c.box.replaceChildren(brandHead(el('span', { class: 'fd-q' }, p.name)), el('div', { class: 'fd-body' }, errBox(e, () => { closeFedora(); runDocPrompt(t, range, p, system, user); })),
      el('div', { class: 'fd-foot' }, el('span', { class: 'sp' }), el('button', { class: 'fd-btn', onclick: closeFedora }, tr('common.close'))));
    c.place();
  });
}

// ---------- prompts in the selection toolbar (up to three slots, filled from the settings) ----------
const slotItems = []; // [index] -> [toolbar item data of every editor]
export const barPrompts = () => prompts().filter((p) => p.inBar && forSel(p)).slice(0, MAX_BAR);
export function registerSlot(i, data) { (slotItems[i] = slotItems[i] || []).push(data); paintSlots(); }
export function paintSlots() {
  const list = barPrompts();
  slotItems.forEach((arr, i) => {
    const p = list[i];
    for (const d of arr || []) { d.icon = `<span class="fd-tbi pr">${S(promptIcon(p ? p.icon : 'spark'))}</span>`; d.label = p ? p.name : ''; }
  });
  let st = document.getElementById('fd-slots');
  if (!st) { st = document.createElement('style'); st.id = 'fd-slots'; document.head.append(st); }
  const hide = [];
  for (let i = list.length; i < MAX_BAR; i++) hide.push(`.milkdown-toolbar [data-toolbar-item="nv-p${i}"]`);
  st.textContent = hide.length ? hide.join(',') + '{display:none!important}' : '';
}
export async function runSlot(t, i) {
  if (!aiOn()) return;
  const p = barPrompts()[i];
  if (!p || !t || !t.crepe) return;
  const range = rangeOf(getView(t.crepe));
  if (!range) return;
  if (range.code) { C.toast(tr('ai.toast.noCode', { name: aiName() }), 'info'); return; }
  const info = await C.api.aiKeyInfo(cfgOf()).catch(() => ({ has: false }));
  if (!info.has) { openFedora(t); return; }
  runPrompt(t, range, p);
}

// ---------- setup ----------
/**
 * ctx: { api, settings(), updateSettings(patch), toast(msg, kind), openSettings(id), showLocked(),
 *        openHistoryAt(t, id), renderTabs(), marksChanged(t), refreshViews() }
 */
export function initFedora(ctx) {
  C = ctx;
  document.addEventListener('mousedown', onSugClick, true);
  setTimeout(paintBrand, 0); // the top button was drawn before the settings were known
  // test hook (only in the browser test harness)
  if (window.__nv) window.__fd = { marks: (n) => marksOf(ctx.tabOf(n)).map((m) => ({ from: m.from, to: m.to, cmd: m.cmd, a: (m.afterText || '').slice(0, 30) })) };
  // a click on a marker beside the text
  document.addEventListener('mousedown', (e) => {
    const b = closestFrom(e.target, '.fd-mk');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const t = ctx.tabOf(b);
    if (t) openBlockPop(t, b);
  }, true);
}
