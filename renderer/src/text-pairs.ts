// Quotes and brackets of one line, each with its partner. Pure text in, positions out.

const CLOSER_OF: Readonly<Record<string, string | undefined>> = { '(': ')', '[': ']', '{': '}', '«': '»', '“': '”', '‘': '’' };
const CLOSERS = new Set(Object.values(CLOSER_OF));
const WORD_CHAR = /[\p{L}\p{N}]/u;

const isWord = (char: string | undefined): boolean => char !== undefined && WORD_CHAR.test(char);

export interface TextPairs {
  /** the partner of a quote or bracket, both ways */
  partner: ReadonlyMap<number, number>;
  /** quotes and brackets that have none */
  alone: ReadonlySet<number>;
}

export function pairsOf(line: string): TextPairs {
  const partner = new Map<number, number>();
  const alone = new Set<number>();
  const open: { at: number; closer: string }[] = [];

  const close = (at: number, char: string): boolean => {
    const depth = open.findLastIndex((o) => o.closer === char);
    const opener = open[depth];
    if (!opener) return false;
    // whatever was opened after it never closed
    for (const lost of open.splice(depth).slice(1)) alone.add(lost.at);
    partner.set(opener.at, at).set(at, opener.at);
    return true;
  };

  for (let at = 0; at < line.length; at++) {
    const char = line.charAt(at);
    const before = isWord(line[at - 1]), after = isWord(line[at + 1]);
    // between two letters it is an apostrophe (don't)
    if ((char === "'" || char === '’') && before && after) continue;
    const closer = CLOSER_OF[char];
    if (closer) open.push({ at, closer });
    else if (char === '"') { if (!close(at, char)) open.push({ at, closer: char }); }
    else if (char === "'") { if (!close(at, char) && !before) open.push({ at, closer: char }); }
    else if (CLOSERS.has(char) && !close(at, char)) alone.add(at);
  }
  for (const { at } of open) alone.add(at);
  return { partner, alone };
}
