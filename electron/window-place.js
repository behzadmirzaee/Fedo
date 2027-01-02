// Where a window goes when it comes back.

/** @typedef {{ bounds?: Electron.Rectangle }} Placed */

/**
 * a saved place on screen, if it is still on a connected monitor; else the size alone
 * @param {Placed} entry
 * @returns {Partial<Electron.Rectangle>}
 */
function placeFor({ bounds: b }) {
  if (!b || !(b.width > 0)) return {};
  const { screen } = require('electron');
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
    return w >= 120 && h >= 60;
  });
  if (visible) return { x: b.x, y: b.y, width: b.width, height: b.height };
  const a = screen.getPrimaryDisplay().workArea;
  return { width: Math.min(b.width, a.width), height: Math.min(b.height, a.height) };
}

module.exports = { placeFor };
