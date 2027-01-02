// A small proxy in front of a booted game server, for phones and other computers. It adds pages and scripts of a test without touching dist/.
// Used by measure-phone.ts and first-trials.ts.
import http from 'node:http';
import net from 'node:net';

type Answer = (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void;
/** Listens on `host` only. `extra` answers paths of the test itself; `script` is the path of one that runs in the game page before its own. */
export async function frontDoor({ target, host, port = 0, extra = {}, script }: { target: number; host: string; port?: number; extra?: Record<string, Answer>; script?: string }) {
  let open = 0, quietSince = Date.now();
  const server = http.createServer((req, res) => {
    const own = extra['/' + (req.url ?? '/').split(/[/?]/)[1]];
    if (own) {
      let body = ''; req.setEncoding('utf8').on('data', d => { body += d; }).on('end', () => own(req, res, body));
      return;
    }
    open++; res.on('close', () => { open--; quietSince = Date.now(); });
    const page = script && req.url?.split('?')[0] === '/', headers = { ...req.headers, ...(page ? { 'accept-encoding': 'identity' } : {}) };
    const up = http.request({ port: target, method: req.method, path: req.url, headers }, (from) => {
      if (!page) { res.writeHead(from.statusCode!, from.headers); from.pipe(res); return; }
      let html = ''; from.setEncoding('utf8').on('data', d => { html += d; }).on('end', () => {
        const { 'content-length': _, ...rest } = from.headers;
        res.writeHead(from.statusCode!, rest).end(html.replace('<head>', `<head><script src="${script}"></script>`)); // its own file: the policy of the page refuses inline ones
      });
    });
    up.on('error', () => res.destroy()); req.pipe(up);
  });
  server.on('upgrade', (req, socket, head) => {
    const up = net.connect(target, '127.0.0.1', () => {
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${req.rawHeaders.map((v, i) => i % 2 ? v + '\r\n' : v + ': ').join('')}\r\n`);
      up.write(head); up.pipe(socket).pipe(up);
    });
    up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy());
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(port, host, resolve); });
  return {
    url: `http://${host}:${(server.address() as net.AddressInfo).port}/`,
    /** Nothing of the game is on its way, and has not been for a while. */
    quiet: () => !open && Date.now() - quietSince > 1500,
    close: () => { server.closeAllConnections(); server.close(); },
  };
}
