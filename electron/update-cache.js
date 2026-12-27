// electron-updater downloads only what changed: it compares the new installer with the one in its cache, by the block map
// lying next to it. Every installer that runs replaces the cached one, but only an update from inside Fedo replaces the map.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { name } = require('../package.json');

const cacheFolder = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), `${name}-updater`);

/** Without the map in the cache, the one of the running version is fetched, and that is the cached installer's. */
async function forgetBlockMap() {
  await fs.promises.rm(path.join(cacheFolder(), 'current.blockmap'), { force: true }).catch(() => {});
}

module.exports = { forgetBlockMap };
