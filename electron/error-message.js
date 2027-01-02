/** what went wrong, for showing or passing on @param {unknown} error */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

module.exports = { messageOf };
