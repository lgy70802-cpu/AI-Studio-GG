import { createServer, request } from 'node:http';
import { isIP } from 'node:net';

const upstreamPort = Number(process.env.PIXBUDDY_STAGING_BACKEND_PORT || 3201);
const ingressPort = Number(process.env.PIXBUDDY_STAGING_INGRESS_PORT || 3202);
if (![upstreamPort, ingressPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535) ||
    upstreamPort === ingressPort) throw new Error('Invalid PixBuddy staging ports.');

const upstream = new URL('http://127.0.0.1:' + upstreamPort);
const forwardHeaders = ['authorization', 'content-type', 'content-length', 'range', 'if-range',
  'if-modified-since', 'if-none-match', 'accept', 'accept-encoding'];

createServer((incoming, outgoing) => {
  let url;
  try { url = new URL(incoming.url ?? '/', upstream); }
  catch { outgoing.writeHead(400).end(); return; }
  const path = url.pathname;
  const desktopApi = path === '/api/health' || path.startsWith('/api/client/v1/');
  const media = path.startsWith('/api/storage/') && ['GET', 'HEAD'].includes(incoming.method);
  if (url.origin !== upstream.origin || path.includes('\\') || /%2f|%5c/i.test(path) || !(desktopApi || media)) {
    outgoing.writeHead(404).end();
    return;
  }
  const headers = Object.fromEntries(forwardHeaders.flatMap(name => incoming.headers[name] === undefined
    ? [] : [[name, incoming.headers[name]]]));
  const clientIp = incoming.headers['cf-connecting-ip'];
  headers['x-forwarded-for'] = typeof clientIp === 'string' && isIP(clientIp)
    ? clientIp : incoming.socket.remoteAddress;
  const originRequest = request(new URL(path + url.search, upstream), { method: incoming.method, headers }, response => {
    const { connection, 'keep-alive': keepAlive, 'transfer-encoding': transferEncoding, ...responseHeaders } = response.headers;
    outgoing.writeHead(response.statusCode ?? 502, responseHeaders);
    response.pipe(outgoing);
  });
  originRequest.on('error', () => {
    if (outgoing.headersSent) outgoing.destroy();
    else outgoing.writeHead(502, { 'Content-Type': 'application/json' }).end('{"error":"Staging service unavailable."}');
  });
  outgoing.on('close', () => originRequest.destroy());
  incoming.pipe(originRequest);
}).listen(ingressPort, '127.0.0.1', () => console.log('PixBuddy desktop ingress ready on ' + ingressPort));
