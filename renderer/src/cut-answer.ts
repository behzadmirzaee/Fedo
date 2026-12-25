// An answer the AI service stopped in the middle: asking for the rest and putting the pieces together.
import type { AiMessage } from './fedora-types.js';

const MORE = 'Your last reply was cut off by a length limit. Continue it exactly from where it stopped, starting with the very next word. Do not repeat anything and do not add a comment.';
/** a repeated ending shorter than this may be a coincidence */
const REPEATED_AT_LEAST = 12;
const REPEATED_AT_MOST = 600;

/** the answer without its last word, which may be half a word; the space before that word stays */
export function wholeWords(text: string): string {
  const end = /\S+\s*$/.exec(text)?.index ?? 0;
  return end > 0 ? text.slice(0, end) : text;
}

/** the conversation that brings the rest of an answer; `sofar` comes from `wholeWords` */
export const askForMore = (asked: readonly AiMessage[], sofar: string): AiMessage[] =>
  [...asked, { role: 'model', text: sofar.trimEnd() }, { role: 'user', text: MORE }];

/** the answer with its next piece; what the model says a second time at the seam is dropped */
export function withMore(sofar: string, more: string): string {
  const next = more.trimStart();
  const before = sofar.trimEnd();
  for (let length = Math.min(next.length, before.length, REPEATED_AT_MOST); length >= REPEATED_AT_LEAST; length--) {
    if (before.endsWith(next.slice(0, length))) return before + next.slice(length);
  }
  return sofar + next;
}
