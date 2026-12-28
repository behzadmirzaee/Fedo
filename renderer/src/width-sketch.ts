// The pictures of the two page widths: the same small document twice. Dashed lines mark the text's width, so only the table and the picture differ.
const WIDTH = 300, HEIGHT = 240;
const TEXT = 148;
const TABLE = { columns: [58, 56, 60, 44, 46], rows: 3, row: 21, top: 70 };
const PICTURE = { top: 172, height: 54 };
const SMART = { table: 264, picture: 216 };
const CLASSIC = { table: TEXT, picture: TEXT };

const box = (x: number, y: number, width: number, height: number, look: string): string => `<rect x="${x}" y="${y}" width="${width}" height="${height}" ${look}/>`;
const bar = (x: number, y: number, width: number, height: number, opacity: number): string => box(x, y, width, height, `rx="${height / 2}" fill="currentColor" opacity="${opacity}"`);
const middle = (width: number): number => (WIDTH - width) / 2;

/** `id` tells the two pictures of a window apart */
export function widthSketch(smart: boolean, rtl: boolean, id: string): string {
  const { table, picture } = smart ? SMART : CLASSIC;
  /** from the side a line starts at */
  const from = (x: number, width: number): number => (rtl ? WIDTH - x - width : x);
  const line = (y: number, share: number): string => bar(from(middle(TEXT), TEXT * share), y, TEXT * share, 5, 0.3);
  const { columns, rows, row, top } = TABLE;
  const left = middle(table), high = rows * row;

  let x = left;
  const cells = columns.map((column) => {
    const words = Array.from({ length: rows }, (_, i) => bar(from(x + 10, column - 22), top + i * row + 8, column - 22, 5, i ? 0.4 : 0.8));
    x += column;
    return words.join('') + (x < left + table ? box(from(x, 1), top, 1, high, 'fill="currentColor" opacity="0.16"') : '');
  });
  const rules = Array.from({ length: rows - 1 }, (_, i) => box(left, top + (i + 1) * row, table, 1, 'fill="currentColor" opacity="0.16"'));
  const scrollBar = smart ? '' : bar(middle(TEXT), top + high + 5, TEXT, 4, 0.14) + bar(from(middle(TEXT), TEXT * 0.55), top + high + 5, TEXT * 0.55, 4, 0.6);
  const edge = (at: number): string => `<path d="M${at} 10V${HEIGHT - 6}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="4 4"/>`;

  const pictureLeft = middle(picture);
  const at = (across: number, down: number): string => `${(pictureLeft + picture * across).toFixed(1)} ${(PICTURE.top + PICTURE.height * down).toFixed(1)}`;
  const hills = (points: [number, number][], color: string): string => `<path d="M${points.map(([across, down]) => at(across, down)).join('L')}Z" fill="${color}"/>`;

  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">
<clipPath id="${id}-table">${box(left, top, table, high, 'rx="6"')}</clipPath><clipPath id="${id}-picture">${box(pictureLeft, PICTURE.top, picture, PICTURE.height, 'rx="6"')}</clipPath>
${bar(from(middle(TEXT), 78), 18, 78, 9, 0.85)}${line(39, 1)}${line(51, 0.7)}
<g clip-path="url(#${id}-table)">${box(left, top, table, high, 'fill="var(--card)"')}${box(left, top, table, row, 'fill="var(--accent)" opacity="0.22"')}${cells.join('')}${rules.join('')}</g>
${box(left, top, table, high, 'rx="6" fill="none" stroke="currentColor" stroke-opacity="0.45"')}${scrollBar}
${line(152, 0.85)}
<g clip-path="url(#${id}-picture)">${box(pictureLeft, PICTURE.top, picture, PICTURE.height, 'fill="#cfe0ea"')}<circle cx="${pictureLeft + picture * 0.76}" cy="${PICTURE.top + 15}" r="7" fill="#f6d58a"/>${hills([[0, 1], [0.28, 0.3], [0.5, 0.72], [0.7, 0.42], [1, 1]], '#6b8da0')}${hills([[0, 1], [0, 0.8], [0.35, 0.66], [0.72, 0.86], [1, 0.7], [1, 1]], '#456879')}</g>
${edge(middle(TEXT) - 7)}${edge(middle(TEXT) + TEXT + 7)}
</svg>`;
}
