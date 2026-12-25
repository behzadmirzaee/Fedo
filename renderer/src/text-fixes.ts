// The patterns of the ready-made fixes in the find bar.
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * A whole or decimal number, or a time. A version (3.5.0), a date with dots, an address on the network and a part of a
 * name are something else and stay as they are.
 */
export const LATIN_NUMBER = /(?<![A-Za-z0-9_./:#@-]|[0-9],)(?:[0-9]+(?::[0-9]+)+|[0-9]+(?:,[0-9]+)*(?:\.[0-9]+)?)(?![A-Za-z0-9_/@-]|[.,:][0-9])/g;
export const persianNumber = (number: string): string => number.replace(/[0-9]/g, (digit) => FA_DIGITS.charAt(Number(digit))).replace('.', '٫');

/** stands for whatever a fix does not read: code, a link, a picture */
export const HIDDEN_PART = '\uFFFC';

/**
 * Spaces before punctuation. The dot of «.env», the colons of «:smile:», a smiley such as «:)» and signs that belong to
 * code (!important, ?id=, !=, :=) begin a word of their own.
 */
export const SPACE_BEFORE_SIGN = / +(?=[،؛؟,]|[!?](?![!?]*[A-Za-z=[])|;(?=\s|$)|\.+(?:[\s"'’”»)\]*_،؛:!؟?]|$)|:(?!=|[A-Za-z0-9_+-]+:|[-'^]?[()[\]DPpOo3|/\\*](?![A-Za-z0-9])))/g;

/** any right-to-left letter */
export const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/;
/** a row of dots after a comma or inside an English sentence («a, b, ...») and the colon of a ratio (4 : 3) keep their space */
export function isStraySpace(block: string, start: number, end: number): boolean {
  const before = block.charAt(start - 1), after = block.slice(end, end + 3);
  if (after.startsWith('..')) return !/[,;:،؛]/.test(before) && RTL.test(block);
  return !(/[0-9]/.test(before) && /^: ?[0-9]/.test(after));
}

/** no word is longer: a long paragraph is not read whole for each of its signs */
const WORD_MAX = 200;
const textBefore = (block: string, at: number): string => block.slice(Math.max(0, at - WORD_MAX), at);
/** the run of letters and signs around a place, up to the spaces on both sides */
const wordAt = (block: string, at: number): string => (/\S*$/.exec(textBefore(block, at))?.[0] ?? '') + (/^\S*/.exec(block.slice(at, at + WORD_MAX))?.[0] ?? '');
/** links, paths, e-mails, file names, code and the scope of a commit (win,src:) are not prose */
const NOT_PROSE = /[/\\@=_<>{}[\]#&|`]|\.[A-Za-z0-9]{1,5}$|:$/;

export const SIGN = /[,;!?،؛؟]/g;
/** a sign glued to the next word: «page,the». Numbers (1,000), pairs of single letters (x,y) and capitals (TL;DR) stay */
export function missesSpace(block: string, at: number): boolean {
  const before = textBefore(block, at), after = block.slice(at + 1, at + 5);
  if (!/^\p{L}/u.test(after) || !/[\p{L}\p{N}\p{M}"'”’»)]$/u.test(before)) return false;
  const isPair = /(?<!\p{L})\p{L}$/u.test(before) && /^\p{L}(?!\p{L})/u.test(after);
  const isShort = /\p{Lu}$/u.test(before) && /^\p{Lu}{2}/u.test(after);
  return !isPair && !isShort && !NOT_PROSE.test(wordAt(block, at));
}

export const THREE_DOTS = /(?<!\.)\.{3}(?!\.)/g;
/** «wait...», but not a longer row of dots, a range (1...10), a path or code (...args) */
export function isEllipsis(block: string, at: number): boolean {
  const before = block.charAt(at - 1), after = block.charAt(at + 3);
  const isSpread = /[\p{L}\uFFFC]/u.test(after) && !/\p{L}/u.test(before);
  return before !== '.' && after !== '.' && !isSpread && !(/[0-9]/.test(before) && /[0-9]/.test(after)) && !/[/\\]/.test(wordAt(block, at));
}

/**
 * Marks nobody sees that come with pasted text. The Persian half-space, the joiner of emoji and direction marks are not
 * among them, nor is a row of hard spaces: that was typed to push text aside.
 */
export const UNSEEN_MARK = /[\u00AD\u200B\u2060\uFEFF]|(?<![\u00A0\u202F])[\u00A0\u202F](?![\u00A0\u202F])/g;
/** a hard space becomes a real one, except at the start of a line; the other marks go */
export function withoutUnseen(mark: string, at: number): string | null {
  if (!/[\u00A0\u202F]/.test(mark)) return '';
  return at > 0 ? ' ' : null;
}
/** a line that holds nothing else was left empty on purpose */
export const hasMoreThanUnseen = (text: string): boolean => text.replace(/[\u00AD\u200B\u2060\uFEFF]/g, '').trim() !== '';

/** doubled little words that are never meant (the the); «very very», «had had» and «that that» can be */
export const REPEATED_WORD = /(?<![\p{L}\p{N}'’-])([Tt]he|a|[Aa]n|[Aa]nd|[Oo]r|[Oo]f|[Tt]o|[Ff]or|[Ww]ith|[Ff]rom|[Bb]y|[Aa]s|[Bb]ut|[Ii]f|[Ww]e)((?:\s+(?:the|a|an|and|or|of|to|for|with|from|by|as|but|if|we))+)(?![\p{L}\p{N}'’-])/gu;
/** the word once, or null when the words are not the same one */
export function onlyOnce(first: string, others: string): string | null {
  return others.trim().split(/\s+/).every((other) => other === first.toLowerCase()) ? first : null;
}

export const STRAIGHT_QUOTE = /["']/g;
export const CURLY_QUOTE = /[“”„‟‘’‚‛]/g;
export const straightQuote = (quote: string): string => (/[“”„‟]/.test(quote) ? '"' : "'");

const OPENS_AFTER = /^$|[\s([{“‘«]/;
/** a dash or a slash stands before a quote that opens as well as one that closes */
const JOINS = /[\u2013\u2014/-]/;
/** 5'10" */
const AFTER_FEET = /\d'\d+$/;
/** words that begin with an apostrophe: 'tis, '90s */
const SHORTENED = /^'(?:\d0s|(?:tis|twas|em|til|cause)(?![A-Za-z]))/i;
/** a paragraph with its straight quotes turned toward the words; feet and inches (5'10") stay */
function turnQuotes(text: string): string {
  let isQuoting = false;
  const out: string[] = []; // not a string: reading the end of one that grows is slow in a long paragraph
  const double = (before: string, after: string): string => {
    if ((OPENS_AFTER.test(before) || (JOINS.test(before) && !isQuoting)) && /\S/.test(after)) { isQuoting = true; return '“'; }
    if (AFTER_FEET.test(out.slice(-8).join('')) || (!isQuoting && /\d/.test(before))) return '"';
    isQuoting = false;
    return '”';
  };
  const single = (before: string, after: string, rest: string): string => {
    if (/\d/.test(before) && !/[A-Za-z]/.test(after)) return "'";
    if (!OPENS_AFTER.test(before) && !JOINS.test(before)) return '’';
    if (!/\S/.test(after)) return "'";
    return SHORTENED.test(rest) ? '’' : '‘';
  };
  for (let i = 0; i < text.length; i++) {
    const sign = text.charAt(i), before = out.at(-1) ?? '', after = text.charAt(i + 1);
    if (sign === '“' || sign === '”') isQuoting = sign === '“';
    out.push(sign === '"' ? double(before, after) : sign === "'" ? single(before, after, text.slice(i, i + 8)) : sign);
  }
  return out.join('');
}

let lastTurned = { text: '', turned: '' };
/** asked again for each quote of the same paragraph */
export function curlyQuotes(text: string): string {
  if (lastTurned.text !== text) lastTurned = { text, turned: turnQuotes(text) };
  return lastTurned.turned;
}

export interface TextChange {
  from: string;
  to: string;
}
const NEAR = 14;
/** what changes, together with the words it touches: `است .` becomes `است.` */
export function changeInWords(text: string, start: number, end: number, now: string): TextChange {
  const before = /\S*$/.exec(text.slice(Math.max(0, start - NEAR), start))?.[0] ?? '';
  const after = /^\S*/.exec(text.slice(end, end + NEAR))?.[0] ?? '';
  return { from: before + text.slice(start, end) + after, to: before + now + after };
}
