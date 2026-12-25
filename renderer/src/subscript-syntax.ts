// Reads `H~2~O`. Markdown itself has only struck text for `~`, and pairs it across words: in «~5 g of H~2~O» it would
// strike «5 g of H» out. A subscript is one word, so it is looked for first, as Pandoc does it.
import { canOpen, isPlainLetter } from './tildes.js';
import type { Extension as FromMarkdown } from 'mdast-util-from-markdown';
import type { Code, Construct, Extension, State, Tokenizer } from 'micromark-util-types';

declare module 'micromark-util-types' {
  interface TokenTypeMap { subscript: 'subscript'; subscriptTilde: 'subscriptTilde'; subscriptText: 'subscriptText' }
}

const TILDE = 126;
const characterOf = (code: Code): string => (code === null || code < 0 ? '' : String.fromCharCode(code));

const tokenize: Tokenizer = function (effects, ok, nok) {
  const before = characterOf(this.previous);
  let last = '';
  const tilde = (code: Code): void => {
    effects.enter('subscriptTilde');
    effects.consume(code);
    effects.exit('subscriptTilde');
  };
  const start: State = (code) => {
    if (this.previous === TILDE && this.events.at(-1)?.[1].type !== 'characterEscape') return nok(code);
    effects.enter('subscript');
    tilde(code);
    return first;
  };
  const first: State = (code) => {
    const character = characterOf(code);
    if (!isPlainLetter(character) || !canOpen(before, character)) return nok(code);
    effects.enter('subscriptText');
    return inside(code);
  };
  const inside: State = (code) => {
    if (code === TILDE) {
      effects.exit('subscriptText');
      tilde(code);
      return after;
    }
    const character = characterOf(code);
    if (!isPlainLetter(character)) return nok(code);
    last = character;
    effects.consume(code);
    return inside;
  };
  const after: State = (code) => {
    if (code === TILDE || !canOpen(characterOf(code), last)) return nok(code);
    effects.exit('subscript');
    return ok(code);
  };
  return start;
};

const construct: Construct = { name: 'subscript', tokenize };
/** for micromark, which finds the marks in the text */
export const subscriptSyntax: Extension = { text: { [TILDE]: construct } };

/** for mdast-util-from-markdown, which makes the tree */
export const subscriptFromMarkdown: FromMarkdown = {
  enter: {
    subscript(token) { this.enter({ type: 'subscript', children: [] }, token); },
    subscriptText(token) { this.enter({ type: 'text', value: this.sliceSerialize(token) }, token); },
  },
  exit: {
    subscript(token) { this.exit(token); },
    subscriptText(token) { this.exit(token); },
  },
};
