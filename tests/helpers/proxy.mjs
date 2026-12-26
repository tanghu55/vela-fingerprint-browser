import http from 'node:http';
import net from 'node:net';

export async function startLocalProxy(options = {}) {
  const username = options.username === undefined ? 'vela' : options.username;
  const password = options.password === undefined ? 'proxy-pass' : options.password;
  const expected = 'Basic ' + Buffer.from(username + ':' + password).toString('base64');
  const stats = { connects: 0, rejected: 0 };
  const server = http.createServer((req, res) => {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    res.end('CONNECT only');
  });
  server.on('connect', (req, clientSocket, head) => {
    const auth = req.headers['proxy-authorization'];
    if (username && auth !== expected) {
      stats.rejected++;
      clientSocket.write('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="Vela QA"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      clientSocket.end();
      return;
    }
    stats.connects++;
    const target = String(req.url || '');
    const split = target.lastIndexOf(':');
    const host = target.slice(0, split).replace(/^\[|\]$/g, '');
    const port = Number(target.slice(split + 1)) || 443;
    const upstream = net.connect(port, host, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length) upstream.write(head);
      upstream.pipe(clientSocket);
      clientSocket.pipe(upstream);
    });
    upstream.on('error', () => { try { clientSocket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch { /* ignore */ } });
    clientSocket.on('error', () => upstream.destroy());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    host: '127.0.0.1', port: address.port, username, password, stats,
    async close() { await new Promise((resolve) => server.close(resolve)); }
  };
}
