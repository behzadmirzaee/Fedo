// Which version of Fedo is the newer one: 3.8.0-beta.1 < 3.8.0-beta.2 < 3.8.0.

/** @typedef {{ tag_name?: string, draft?: boolean, html_url?: string, assets?: { name: string }[] }} Release */

/** @param {string} version */
const parts = (version) => {
  const [numbers = '', ...rest] = version.replace(/^v/, '').split('-');
  const beta = rest.join('-');
  return [...numbers.split('.'), beta ? beta.replace(/^\D+/, '') : Infinity].map((part) => (part === Infinity ? Infinity : Number.parseInt(String(part), 10) || 0));
};

/** @param {string} version */
const isBeta = (version) => version.includes('-');

/** @param {string} a @param {string} b whether `a` is newer than `b` */
function isNewer(a, b) {
  const mine = parts(a);
  const other = parts(b);
  const at = mine.findIndex((part, i) => part !== other[i]);
  return at >= 0 && (mine[at] ?? 0) > (other[at] ?? 0);
}

/** @param {Release[]} releases @returns {Release | null} */
const newestRelease = (releases) => releases
  .filter((release) => !release.draft && release.tag_name)
  .reduce((/** @type {Release | null} */ best, release) => (!best || isNewer(release.tag_name ?? '', best.tag_name ?? '') ? release : best), null);

module.exports = { isBeta, isNewer, newestRelease };
