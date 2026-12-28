// The pictures of the two page widths: one small document with text, a table and a picture. The tinted column is as wide as the text.
const WIDTH = 300, HEIGHT = 262;
const TABLE = { columns: [40, 38, 42, 38, 44, 66], rows: 4, row: 15, top: 80 };
const PICTURE = { top: 180, ratio: 0.33 };
const SMART = { text: 136, table: 268, picture: 204 };
const CLASSIC = { text: 172, table: 172, picture: 172 };

const box = (x: number, y: number, width: number, height: number, look: string): string => `<rect x="${x}" y="${y}" width="${width}" height="${height}" ${look}/>`;
const bar = (x: number, y: number, width: number, height: number, opacity: number): string => box(x, y, width, height, `rx="${height / 2}" fill="currentColor" opacity="${opacity}"`);
const middle = (width: number): number => (WIDTH - width) / 2;

/** `id` tells the two pictures of a window apart */
export function widthSketch(smart: boolean, rtl: boolean, id: string): string {
  const { text, table, picture } = smart ? SMART : CLASSIC;
  /** from the side a line starts at */
  const from = (x: number, width: number): number => (rtl ? WIDTH - x - width : x);
  const line = (y: number, share: number): string => bar(from(middle(text), text * share), y, text * share, 4.5, 0.42);
  const { columns, rows, row, top } = TABLE;
  const left = middle(table), high = rows * row;

  let x = left;
  const cells = columns.map((column) => {
    const words = Array.from({ length: rows }, (_, i) => {
      const width = column - (i % 2 ? 20 : 14);
      return bar(from(x + 7, width), top + i * row + 5.5, width, 4, i ? 0.36 : 0.62);
    });
    x += column;
    return words.join('') + (x < left + table ? box(from(x, 0.8), top, 0.8, high, 'fill="currentColor" opacity="0.16"') : '');
  });
  const rules = Array.from({ length: rows - 1 }, (_, i) => box(left, top + (i + 1) * row, table, 0.8, 'fill="currentColor" opacity="0.12"'));

  const pictureHeight = Math.round(picture * PICTURE.ratio), pictureLeft = middle(picture);
  const at = (across: number, down: number): string => `${(pictureLeft + picture * across).toFixed(1)} ${(PICTURE.top + pictureHeight * down).toFixed(1)}`;
  const hills = (points: [number, number][], color: string): string => `<path d="M${points.map(([across, down]) => at(across, down)).join('L')}Z" fill="${color}"/>`;

  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">
<clipPath id="${id}-table">${box(left, top, table, high, 'rx="6"')}</clipPath><clipPath id="${id}-picture">${box(pictureLeft, PICTURE.top, picture, pictureHeight, 'rx="6"')}</clipPath>
${box(middle(text) - 8, 0, text + 16, HEIGHT, 'fill="var(--accent)" opacity="0.13"')}
${bar(from(middle(text), 74), 18, 74, 9, 0.85)}${line(39, 1)}${line(50, 0.95)}${line(61, 0.58)}
<g clip-path="url(#${id}-table)">${box(left, top, table, high, 'fill="var(--card)"')}${box(left, top, table, row, 'fill="currentColor" opacity="0.13"')}${cells.join('')}${rules.join('')}</g>
${box(left, top, table, high, 'rx="6" fill="none" stroke="currentColor" stroke-opacity="0.28"')}
${line(152, 1)}${line(163, 0.7)}
<g clip-path="url(#${id}-picture)">${box(pictureLeft, PICTURE.top, picture, pictureHeight, 'fill="#cfe0ea"')}<circle cx="${pictureLeft + picture * 0.76}" cy="${PICTURE.top + pictureHeight * 0.28}" r="${pictureHeight * 0.13}" fill="#f6d58a"/>${hills([[0, 1], [0.28, 0.3], [0.5, 0.72], [0.7, 0.42], [1, 1]], '#6b8da0')}${hills([[0, 1], [0, 0.8], [0.35, 0.66], [0.72, 0.86], [1, 0.7], [1, 1]], '#456879')}</g>
</svg>`;
}
