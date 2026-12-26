// Runs the whole tool on this computer: real screens, real /api/rpc, real Apps Script code on a pretend sheet.
const http = require('http'), fs = require('fs'), path = require('path');
const { world, demoSeed } = require('./gas-mock');
const PUB = path.join(__dirname, '..', 'public'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
module.exports = function start(port = 0) {
  const w = world({ seed: demoSeed });
  let down = false, slow = 0;
  const body = (req) => new Promise((ok) => { const b = []; req.on('data', (c) => b.push(c)); req.on('end', () => ok(Buffer.concat(b).toString())); });
  const gas = http.createServer(async (req, res) => { const t = await body(req); setTimeout(() => { if (down) { res.statusCode = 500; return res.end('<html>error</html>'); } res.end(w.ctx.doPost({ postData: { contents: t } })); }, slow); });
  const web = http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/api/rpc') { req.body = await body(req); return require('../api/rpc.js')(req, res); }
    const f = path.join(PUB, p === '/' ? 'index.html' : p);
    if (!f.startsWith(PUB) || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f));
  });
  return new Promise((ok) => gas.listen(0, '127.0.0.1', () => {
    Object.assign(process.env, { SHEET_API_URL: `http://127.0.0.1:${gas.address().port}/`, SHEET_API_KEY: w.key(), SESSION_SECRET: 'x'.repeat(40) });
    web.listen(port, '127.0.0.1', () => ok({ url: `http://localhost:${web.address().port}`, w, setDown: (v) => { down = v; }, setSlow: (v) => { slow = v; }, close: () => { web.close(); gas.close(); web.closeAllConnections(); gas.closeAllConnections(); } }));
  }));
};
if (require.main === module) module.exports(Number(process.env.PORT) || 3000).then((s) => console.log('Open ' + s.url + '   (Ramesh / 1111, Owner / 9999)'));
