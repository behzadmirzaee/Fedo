// Links to a heading: `[go](#some-title)`. The name of a heading is made as GitHub makes it.

/** «What’s new?» → `whats-new`. The half-space is left out of the comparison: some programs keep it and some do not. */
const nameOf = (text: string): string => text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
const plain = (text: string): string => text.trim().toLowerCase().replace(/\u200C/g, '').replace(/\s+/g, '-');

/** which of the headings the part after `#` means; -1 when none */
export function headingFor(headings: readonly string[], anchor: string): number {
  const wanted = plain(anchor);
  if (!wanted) return -1;
  const taken = new Map<string, number>();
  const names = headings.map((text) => {
    const name = nameOf(text);
    let unique = name;
    // the second «Same» is `same-1`
    while (taken.has(unique)) {
      const n = (taken.get(name) ?? 0) + 1;
      taken.set(name, n);
      unique = `${name}-${String(n)}`;
    }
    taken.set(unique, 0);
    return unique;
  });
  const exact = names.indexOf(wanted);
  // links written for Fedo itself keep the signs of the heading
  return exact >= 0 ? exact : headings.findIndex((text) => plain(text) === wanted);
}
