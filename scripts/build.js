// node scripts/build.js         -> joins the Google Sheet code into one file to paste: apps-script/AtoZ.gs
// node scripts/build.js demo x  -> also writes the demo as one HTML file to x
const fs = require('fs'), path = require('path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const script = () => '// Made by "npm run build" from Code.gs, Sheet.gs and public/core.js. Change those files, not this one.\n' + ['apps-script/Code.gs', 'apps-script/Sheet.gs', 'public/core.js'].map(R).join('\n');
module.exports = { script };
if (require.main === module) fs.writeFileSync(path.join(__dirname, '..', 'apps-script/AtoZ.gs'), script());
if (require.main === module && process.argv[2] === 'demo') {
  let h = R('public/index.html');
  h = h.replace(/<link rel="(manifest|icon)"[^>]*>\n/g, '').replace(/<meta name="robots"[^>]*>\n/, '').replace('<title>AtoZ expense entry</title>', '<title>AtoZ expense tool demo</title>\n<meta name="claude:search" content="Working demo of a phone-first expense entry tool for a transport company. An operator picks an LR number, the type of cost, the amount and the reason, and gets a slip to send. An approver checks it, decides if the customer pays, approves it and marks it paid. Yellow, black and white, with invented sample data.">');
  h = h.replace('<link rel="stylesheet" href="/app.css">', () => '<style>\n' + R('public/app.css') + '</style>');
  h = h.replace('<script src="/core.js"></script>', () => '<script>window.ATOZ_DEMO = true;</script>\n<script>\n' + R('public/core.js') + '</script>');
  for (const f of ['demo', 'app']) h = h.replace(`<script src="/${f}.js"></script>`, () => '<script>\n' + R(`public/${f}.js`) + '</script>');
  if (/(src|href)="\//.test(h.replace(/<script>[\s\S]*?<\/script>/g, ''))) throw new Error('Something in the demo still points outside the file');
  fs.writeFileSync(process.argv[3], h);
}
