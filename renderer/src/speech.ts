export type SpeechState = 'idle' | 'wait' | 'play' | 'na';

/** Gets spoken audio (MP3 bytes) for a short piece of text, or null when the service can't give it. */
export type SpeechFetcher = (text: string, lang: string) => Promise<Uint8Array | null>;

/** A running playback; stop() ends it at once. */
export interface Speech { stop: () => void }

const CHUNK = 180;
const MAX_TEXT = 1500;
const BREAKS = ['. ', '? ', '! ', '؟ ', '، ', ', ', '; ', '؛ '];

function lastBreak(head: string): number {
  return Math.max(...BREAKS.map((b) => head.lastIndexOf(b)));
}

/** Splits text at sentence ends (or else spaces) into pieces short enough for Google's speech service. */
export function speechChunks(text: string, max: number = CHUNK): string[] {
  const out: string[] = [];
  let rest = text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  while (rest.length > max) {
    const head = rest.slice(0, max);
    let cut = lastBreak(head);
    if (cut < max / 3) cut = head.lastIndexOf(' ');
    if (cut <= 0) cut = max - 1;
    out.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function systemVoice(lang: string): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  const want = lang.toLowerCase();
  return speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().split('-')[0] === want) ?? null;
}

function playBytes(bytes: Uint8Array, isStopped: () => boolean, keep: (a: HTMLAudioElement) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' }));
    const audio = new Audio(url);
    keep(audio);
    const end = (ok: boolean): void => { URL.revokeObjectURL(url); resolve(ok); };
    audio.addEventListener('ended', () => { end(true); });
    audio.addEventListener('error', () => { end(false); });
    if (isStopped()) { end(false); return; }
    audio.play().catch(() => { end(false); });
  });
}

/**
 * Reads `text` aloud in `lang`: Google's voice first, the system's own voice (speechSynthesis) when
 * Google can't be reached. `onState` hears wait → play → idle, or na when no voice exists for the language.
 */
export function speak(text: string, lang: string, fetchAudio: SpeechFetcher, onState: (s: SpeechState) => void): Speech {
  let stopped = false;
  let audio: HTMLAudioElement | null = null;
  let usingSystem = false;
  const isStopped = (): boolean => stopped;
  const finish = (s: SpeechState): void => {
    if (stopped) return;
    stopped = true;
    onState(s);
  };
  const stop = (): void => {
    if (audio) audio.pause();
    if (usingSystem) speechSynthesis.cancel();
    finish('idle');
  };

  const viaSystem = (): void => {
    const voice = systemVoice(lang);
    if (!voice) { finish('na'); return; }
    usingSystem = true;
    const u = new SpeechSynthesisUtterance(text.slice(0, MAX_TEXT));
    u.voice = voice;
    u.lang = voice.lang;
    u.onstart = () => { if (!stopped) onState('play'); };
    u.onend = () => { finish('idle'); };
    u.onerror = () => { finish('idle'); };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };

  const run = async (): Promise<void> => {
    onState('wait');
    const parts = speechChunks(text);
    const clips = await Promise.all(parts.map((p) => fetchAudio(p, lang).catch(() => null)));
    if (stopped) return;
    if (!clips.length || clips.some((c) => !c)) { viaSystem(); return; }
    onState('play');
    for (const clip of clips) {
      if (!clip || isStopped()) return;
      const ok = await playBytes(clip, isStopped, (a) => { audio = a; });
      if (!ok) break;
    }
    finish('idle');
  };
  void run();
  return { stop };
}
