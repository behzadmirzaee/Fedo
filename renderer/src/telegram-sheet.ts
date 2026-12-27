// The settings of «Save to Telegram»: three steps to connect a bot, then what is sent and how to disconnect.
import { t as tr } from './i18n.js';
import { modal } from './dialog.js';
import { messageCard, messageRow, noteRow } from './file-row.js';
import { notice } from './notice.js';
import { ICON, el, fa } from './ui.js';
import { qrSvg } from './qr-code.js';
import { ALERT_ICON, SEND_ICON, setTelegramScope, telegramState, whileShown } from './telegram.js';
import { keptFiles } from './telegram-state.js';

const api = window.api;
const EXTERNAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4.5h5.5V10M19.5 4.5L11 13M17.5 13.5V17a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V9A2.5 2.5 0 0 1 7 6.5h3.5"/></svg>';
/** BotFather's token anywhere in a pasted text; electron/telegram has the last word on it */
const TOKEN = /\d{6,}:[\w-]{30,}/;
const COPIED_MS = 1600;

type TokenCheck = 'empty' | 'busy' | 'wrong' | 'unreachable';
type Step = 'token' | 'pair' | 'files' | 'connected';
type TestState = 'idle' | 'busy' | 'sent' | 'failed';

const icon = (html: string): HTMLElement => el('span', { class: 'ic', html });
const handle = (name: string): HTMLElement => el('bdi', { dir: 'ltr' }, `@${name}`);
const note = (tone: '' | 'err' | 'wait', html: string, text: string): HTMLElement => el('p', { class: `telegram-note ${tone}` }, icon(html), el('span', {}, text));
const maskToken = (token: string): string => `${token.slice(0, 4)}••••••:${token.split(':')[1]?.slice(0, 3) ?? ''}••••••••••••${token.slice(-3)}`;

/** what the person sends to BotFather, drawn as their own chat bubble */
function bubble(text: string, dir: 'ltr' | 'auto'): HTMLElement {
  return el('span', { class: 'telegram-bubble', dir }, text);
}
function copyBubble(text: string): HTMLElement {
  const mark = icon(ICON.copy);
  const button = el('button', { class: 'telegram-bubble', dir: 'ltr', title: tr('common.copy'), 'aria-label': `${tr('common.copy')}: ${text}` }, text, mark);
  button.addEventListener('click', () => {
    void navigator.clipboard.writeText(text).then(() => {
      mark.innerHTML = ICON.check;
      setTimeout(() => { mark.innerHTML = ICON.copy; }, COPIED_MS);
    });
  });
  return button;
}

export function telegramSheet(): HTMLElement[] {
  const root = el('div', { class: 'telegram-sheet' });
  let check: TokenCheck = 'empty';
  let masked = '';
  let test: TestState = 'idle';
  // the last step stays open until the person closes it; someone already connected never sees the steps
  let finished = telegramState().owner !== null;
  let painted = '';

  const stepNow = (): Step => {
    const { bot, owner } = telegramState();
    if (!bot) return 'token';
    if (!owner) return 'pair';
    return finished ? 'connected' : 'files';
  };

  // ---------- step 1: the bot and its token ----------
  async function submitToken(send: () => Promise<{ ok: boolean; error?: string }>): Promise<void> {
    check = 'busy';
    paint();
    const result = await send().catch(() => ({ ok: false, error: 'offline' }));
    check = result.ok ? 'empty' : result.error === 'token' ? 'wrong' : 'unreachable';
    paint();
  }
  function tokenField(): HTMLElement {
    if (check === 'busy') {
      return el('div', { class: 'telegram-field' }, el('span', { class: 'v' }, masked), el('span', { class: 'telegram-spin' }));
    }
    const input = el('input', { type: 'text', placeholder: tr('telegram.token.placeholder'), 'aria-label': tr('telegram.token.placeholder'), spellcheck: 'false', autocomplete: 'off' });
    input.addEventListener('input', () => {
      const token = TOKEN.exec(input.value)?.[0];
      if (!token) return;
      masked = maskToken(token);
      void submitToken(() => api.tgToken(token));
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value.trim()) { check = 'wrong'; paint(); } });
    const paste = el('button', { class: 'btn', onclick: () => { masked = ''; void submitToken(() => api.tgTokenPaste()); } }, tr('common.paste'));
    return el('div', { class: `telegram-field${check === 'wrong' ? ' bad' : ''}` }, input, paste);
  }
  function tokenNote(): HTMLElement {
    switch (check) {
      case 'busy': return el('p', { class: 'telegram-note' }, tr('telegram.token.checking'));
      case 'wrong': return note('err', ALERT_ICON, tr('telegram.token.wrong'));
      case 'unreachable': return note('wait', ICON.clock, tr('telegram.token.unreachable'));
      case 'empty': return note('', ICON.lock, tr('telegram.token.safe'));
    }
  }
  const tokenBlock = (label: string): HTMLElement => el('div', { class: 'telegram-token' }, el('span', { class: 'telegram-label' }, label), tokenField(), tokenNote());
  const makeBot = (): HTMLElement[] => [
    el('button', { class: 'btn', onclick: () => void api.tgOpenBotFather() }, tr('telegram.step1.open'), icon(EXTERNAL_ICON)),
    el('div', { class: 'telegram-do' }, el('span', {}, tr('telegram.step1.send')), copyBubble('/newbot')),
    el('div', { class: 'telegram-do' }, el('span', {}, tr('telegram.step1.name')), bubble(tr('telegram.step1.nameSample'), 'auto')),
    el('div', { class: 'telegram-do' }, el('span', {}, tr('telegram.step1.username')), bubble('my_fedo_bot', 'ltr')),
    tokenBlock(tr('telegram.token.label')),
  ];

  // ---------- step 2: the person's own chat ----------
  const startPairing = (): void => { void api.tgPair(tr('telegram.greeting')); };
  function pairChat(): HTMLElement[] {
    const { pairing } = telegramState();
    if (!pairing) return [el('div', { class: 'telegram-wait' }, el('span', { class: 'telegram-spin' }))];
    if (pairing.status === 'conflict') return [note('err', ALERT_ICON, tr('telegram.step2.conflict'))];
    const expired = pairing.status === 'expired';
    const code = el('div', { class: 'telegram-qr' + (expired ? ' old' : ''), html: qrSvg(pairing.link, tr('telegram.step2.qr')) });
    if (expired) {
      code.append(el('button', { class: 'btn primary', onclick: startPairing }, icon(ICON.refresh), tr('telegram.step2.newCode')));
      return [el('div', { class: 'telegram-pair' }, code, el('div', { class: 'side' }, el('b', {}, tr('telegram.step2.expired')), el('span', { class: 'row-mut wrap' }, tr('telegram.step2.expiredHint'))))];
    }
    const left = el('span', { class: 'left', 'data-until': pairing.expiresAt });
    return [
      el('div', { class: 'telegram-pair' }, code, el('div', { class: 'side' }, el('span', {}, tr('telegram.step2.how')),
        el('button', { class: 'btn', onclick: () => void api.tgOpenBot() }, tr('telegram.step2.open'), icon(EXTERNAL_ICON)))),
      pairing.status === 'offline'
        ? note('wait', ICON.clock, tr('telegram.step2.offline'))
        : el('div', { class: 'telegram-wait' }, el('span', { class: 'telegram-spin' }), el('span', {}, tr('telegram.step2.waiting')), left),
    ];
  }
  function paintTimeLeft(): void {
    const left = root.querySelector<HTMLElement>('.left');
    if (!left) return;
    const seconds = Math.max(0, Math.round((Number(left.dataset.until) - Date.now()) / 1000));
    const pad = seconds % 60 < 10 ? fa(0) : '';
    left.textContent = tr('telegram.step2.left', { time: `${fa(Math.floor(seconds / 60))}:${pad}${fa(seconds % 60)}` });
  }

  // ---------- step 3, and the page after it ----------
  function testRow(): HTMLElement {
    const run = async (): Promise<void> => {
      test = 'busy';
      paint();
      const result = await api.tgTest(tr('telegram.test.text')).catch(() => ({ ok: false }));
      test = result.ok ? 'sent' : 'failed';
      paint();
    };
    const send = el('button', { class: 'btn', onclick: () => void run() }, tr('telegram.test.send'));
    const end = {
      idle: () => send,
      busy: () => el('span', { class: 'telegram-spin' }),
      sent: () => el('span', { class: 'telegram-ok' }, icon(ICON.check), tr('telegram.test.arrived')),
      failed: () => el('span', { class: 'row-end' }, el('span', { class: 'telegram-bad' }, tr('telegram.test.failed')), send),
    }[test]();
    return el('div', { class: 'row' }, el('span', {}, tr('telegram.test.title')), end);
  }
  function scopeChoice(): HTMLElement {
    const { scope } = telegramState();
    const option = (value: 'mine' | 'all', title: string, hint: string): HTMLElement => el('button', {
      class: 'row tw' + (scope === value ? ' on' : ''), role: 'radio', 'aria-checked': String(scope === value), onclick: () => void setTelegramScope(value),
    }, el('span', {}, title, el('small', {}, hint)), el('i', { class: 'telegram-radio' }));
    return el('div', { class: 'grp telegram-scope', role: 'radiogroup', 'aria-label': tr('telegram.scope.title') },
      option('mine', tr('telegram.scope.mine'), tr('telegram.scope.mineHint')), option('all', tr('telegram.scope.all'), tr('telegram.scope.allHint')));
  }
  const privacyNote = (): HTMLElement => note('', ALERT_ICON, tr('telegram.privacy'));

  async function disconnect(): Promise<void> {
    const { bot, owner } = telegramState();
    const kept = keptFiles(telegramState()).length;
    const sure = await modal({
      title: tr('telegram.disconnect.title'), text: tr('telegram.disconnect.text'),
      body: messageCard(messageRow({ icon: SEND_ICON, name: handle(bot ?? ''), sub: owner ? tr('telegram.connectedTo', { name: owner }) : null }),
        kept ? noteRow(ICON.file, tr('telegram.disconnect.kept', { n: fa(kept), menu: tr('telegram.open.menu') })) : null),
      buttons: [{ label: tr('common.cancel'), value: false }, { label: tr('telegram.disconnect.do'), value: true, danger: true }],
    });
    if (!sure) return;
    finished = false;
    check = 'empty';
    test = 'idle';
    await api.tgDisconnect();
  }
  function connected(): HTMLElement[] {
    const { bot, owner, halted, waiting } = telegramState();
    const who = el('div', { class: 'row tw' }, el('span', {}, el('b', {}, handle(bot ?? '')), el('small', {}, halted ? tr('telegram.paused') : tr('telegram.connectedTo', { name: owner ?? '' }))),
      el('button', { class: 'btn', onclick: () => void disconnect() }, tr('telegram.disconnect.do')));
    const banner = (title: string, text: string): HTMLElement => notice({ kind: 'err', title, text, className: 'telegram-banner' });
    if (halted === 'token') {
      const queued = waiting > 0 ? ' ' + tr('telegram.bad.tokenQueued', { n: fa(waiting) }) : '';
      return [banner(tr('telegram.bad.tokenTitle'), tr('telegram.bad.tokenText') + queued), tokenBlock(tr('telegram.token.newLabel')), el('div', { class: 'grp' }, who)];
    }
    return [
      ...(halted === 'blocked' ? [banner(tr('telegram.bad.blockedTitle'), tr('telegram.bad.blockedText'))] : []),
      el('div', { class: 'grp' }, who, testRow()),
      el('div', { class: 'lbl' }, tr('telegram.scope.title')), scopeChoice(), privacyNote(), note('', ICON.lock, tr('telegram.revokeHint')),
    ];
  }

  // ---------- the three steps in one column ----------
  function stepRow(number: number, title: string, place: 'done' | 'now' | 'next', body: HTMLElement[], end: HTMLElement | null = null): HTMLElement {
    return el('div', { class: `telegram-step ${place}` },
      el('span', { class: 'no', html: place === 'done' ? ICON.check : null }, place === 'done' ? null : fa(number)),
      el('div', { class: 'bd' }, el('div', { class: 'hd' }, el('span', {}, title), end), place === 'now' ? body : []));
  }
  function steps(step: Step): HTMLElement[] {
    const order: Step[] = ['token', 'pair', 'files'];
    const at = order.indexOf(step);
    const place = (i: number): 'done' | 'now' | 'next' => (i < at ? 'done' : i === at ? 'now' : 'next');
    const otherBot = el('button', { class: 'sv-link', onclick: () => void api.tgDisconnect() }, tr('telegram.step1.change'));
    const botName = at > 0 ? el('small', {}, handle(telegramState().bot ?? ''), step === 'pair' ? otherBot : null) : null;
    const done = el('button', { class: 'btn primary', onclick: () => { finished = true; test = 'idle'; paint(); } }, tr('telegram.step3.done'));
    return [
      el('p', { class: 'telegram-intro' }, tr('telegram.intro')),
      el('div', { class: 'telegram-steps' },
        stepRow(1, tr('telegram.step1.title'), place(0), step === 'token' ? makeBot() : [], botName),
        stepRow(2, tr('telegram.step2.title'), place(1), step === 'pair' ? pairChat() : [], at > 1 ? el('small', {}, tr('telegram.step2.done')) : null),
        stepRow(3, tr('telegram.step3.title'), place(2), step === 'files' ? [el('div', { class: 'grp' }, testRow()), scopeChoice(), privacyNote(), done] : [])),
    ];
  }

  /** repaints only when something on this page changed, so typing in the token field is never interrupted */
  function paint(): void {
    const { bot, owner, pairing, halted, scope, waiting } = telegramState();
    const step = stepNow();
    const look = JSON.stringify([step, check, masked, test, bot, owner, pairing, halted, scope, halted ? waiting : 0]);
    if (look === painted) return;
    painted = look;
    if (step === 'pair' && !pairing) startPairing();
    root.replaceChildren(...(step === 'connected' ? connected() : steps(step)));
    paintTimeLeft();
  }

  paint();
  whileShown(root, paint);
  const clock = setInterval(() => { if (root.isConnected) paintTimeLeft(); else clearInterval(clock); }, 1000);
  return [root];
}

/** how the extension's card introduces itself: not connected yet, or the connected bot */
export function telegramCardFoot(): { text: string; action: string } | null {
  const { enabled, bot, owner } = telegramState();
  if (!enabled) return null;
  return bot && owner ? { text: `\u2066@${bot}\u2069`, action: tr('settings.title') } : { text: tr('telegram.notConnected'), action: tr('telegram.connect') };
}
