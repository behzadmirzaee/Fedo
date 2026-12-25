// A stand-in for an OpenAI-compatible service, on this computer.
import { createServer } from 'node:http';

export const SSE = { 'content-type': 'text/event-stream' };
/** the events of one reply; `reason` is null when the service ends without giving one */
export const events = (text, reason = 'stop') => [{ choices: [{ delta: { content: text } }] }, ...(reason ? [{ choices: [{ delta: {}, finish_reason: reason }] }, '[DONE]'] : [])];
export function send(response, list) {
  response.writeHead(200, SSE);
  for (const event of list) response.write(`data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`);
  response.end();
}
export function refuse(response, message, status = 400) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: { message } }));
}

/** `reply(question, response, number)` answers each question; `asked` keeps what came in */
export async function startService(reply) {
  const service = { asked: [], reply };
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (part) => { body += part; });
    request.on('end', () => {
      const question = body ? JSON.parse(body) : null;
      service.asked.push(question);
      service.reply(question, response, service.asked.length);
    });
  }).listen(0);
  await new Promise((done) => { server.once('listening', done); });
  service.base = `http://127.0.0.1:${server.address().port}/v1`;
  service.stop = () => { server.closeAllConnections(); server.close(); };
  return service;
}
