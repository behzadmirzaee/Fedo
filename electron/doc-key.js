// The name of the folder that keeps a document's versions, and of the file with Fedora's changes.

const crypto = require('crypto');
const path = require('path');

/** a document without a file goes by its own id: renderer/src/drafts.ts, docKey */
const OWN_NAME = /^(draft|telegram):([\w-]+)$/;

/** @param {string} name the document's file, or its own id */
function keyFor(name) {
  const own = OWN_NAME.exec(name);
  return own ? `${own[1]}-${own[2]}` : crypto.createHash('sha1').update(path.resolve(name).toLowerCase()).digest('hex').slice(0, 16);
}
/** @param {string} name */
const hasOwnName = (name) => OWN_NAME.test(name);

module.exports = { keyFor, hasOwnName };
