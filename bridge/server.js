#!/usr/bin/env node
// Paper Time Machine print bridge.
// Runs on the computer that is connected to the Rongta printer. It serves the app on your home
// network and sends print jobs to the printer.
// No dependencies: needs Node 18 or newer.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), net = require('net'),
  os = require('os'), crypto = require('crypto'), { execFile } = require('child_process');

// ---- settings from .env (see .env.example) ----
const envFile = path.join(__dirname, '.env');
const env = {};
if (fs.existsSync(envFile)) for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const cfg = {
  port: +(env.PORT || 8787),
  token: env.PAIR_TOKEN || crypto.randomBytes(3).toString('hex').toUpperCase(),
  mode: (env.PRINT_MODE || 'system').toLowerCase(),   // system | escpos-tcp | off
  printer: env.PRINTER_NAME || '',                      // name of the installed print queue
  host: env.PRINTER_HOST || '', tcpPort: +(env.PRINTER_PORT || 9100),
  cut: env.CUT === '1',                                 // only if your model has an auto-cutter
};
const PAGE = path.join(__dirname, '..', 'index.html');

// ---- only accept requests from this computer or the home network ----
function isLocal(addr) {
  addr = String(addr || '').replace(/^::ffff:/, '');
  return addr === '::1' || /^127\./.test(addr) || /^10\./.test(addr) || /^192\.168\./.test(addr) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(addr) || /^fe80:/i.test(addr) || /^f[cd][0-9a-f]{2}:/i.test(addr);
}
const send = (res, code, obj, type) => {
  res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store' });
  res.end(type ? obj : JSON.stringify(obj));
};
function readBody(req, limit) {
  return new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > limit) { no(new Error('too big')); req.destroy(); } }); req.on('end', () => ok(b)); req.on('error', no); });
}

// ---- printing ----
const recent = new Map(); // job id -> time, stops a double tap printing twice
function toAscii(s) { return String(s).replace(/·/g, '-').replace(/…/g, '.').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E]/g, ''); }
// ESC/POS: the command language receipt printers like the Rongta speak. Sending it raw skips
// the computer's page layout, which otherwise treats the roll like a sheet of office paper.
const ESC = '\x1b', GS = '\x1d';
function escpos(lines) {
  let d = ESC + '@' + ESC + 't\x00';                                  // reset, standard character set
  for (const raw of lines) {
    const l = toAscii(raw), t = l.trim();
    if (t === '* BREAKING NEWS *') d += ESC + 'a\x01' + GS + '!\x11' + ESC + 'E\x01' + 'BREAKING NEWS\n' + GS + '!\x00' + ESC + 'E\x00' + ESC + 'a\x00';
    else if (t === 'THE PAPER TIME MACHINE') d += ESC + 'E\x01' + l + '\n' + ESC + 'E\x00';
    else d += l + '\n';
  }
  d += '\n\n\n\n';
  if (cfg.cut) d += GS + 'V\x42\x00';                                // feed and cut, only when CUT=1
  return Buffer.from(d, 'latin1');
}
// Find the Rongta among the Mac's printers when PRINTER_NAME is not set.
function findReceiptPrinter() {
  return new Promise(ok => {
    if (cfg.printer || process.platform === 'win32') return ok(cfg.printer);
    execFile('lpstat', ['-e'], { timeout: 8000 }, (err, out) => {
      const names = String(out || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      ok(names.find(n => /rongta/i.test(n)) || names.find(n => /\brp[-_ ]?\d{3}|receipt|thermal|\bpos[-_ ]?\d*|80\s?mm|58\s?mm/i.test(n)) || '');
    });
  });
}
function printSystem(lines) {
  return new Promise((ok, no) => {
    const file = path.join(os.tmpdir(), 'ptm-' + Date.now() + (process.platform === 'win32' ? '.txt' : '.bin'));
    const done = (err) => { setTimeout(() => fs.unlink(file, () => {}), 60000); err ? no(err) : ok(); };
    if (process.platform === 'win32') {
      fs.writeFileSync(file, lines.map(toAscii).join('\n') + '\n');
      const ps = '$t = Get-Content -Raw -LiteralPath $env:PTM_FILE; ' + (cfg.printer ? '$t | Out-Printer -Name $env:PTM_PRINTER' : '$t | Out-Printer');
      execFile('powershell.exe', ['-NoProfile', '-Command', ps], { env: { ...process.env, PTM_FILE: file, PTM_PRINTER: cfg.printer }, timeout: 20000 }, done);
    } else {
      if (!cfg.printer) return no(new Error('no receipt printer found. Plug in the Rongta, add it in System Settings > Printers & Scanners, then restart the bridge (or set PRINTER_NAME in bridge/.env)'));
      // First choice: receipt-printer commands sent raw. Some Mac printer setups refuse raw jobs;
      // then the same text goes through the Mac's printer driver as plain text instead.
      fs.writeFileSync(file, escpos(lines));
      execFile('lp', ['-d', cfg.printer, '-o', 'raw', file], { timeout: 20000 }, (err, out, errOut) => {
        if (!err) return done();
        console.log('  Raw print refused (' + String(errOut || err.message).trim() + '), trying plain text through the driver.');
        const txt = file.replace(/\.bin$/, '.txt');
        fs.writeFileSync(txt, lines.map(toAscii).join('\n') + '\n\n\n\n');
        execFile('lp', ['-d', cfg.printer, '-o', 'cpi=17', '-o', 'lpi=7', '-o', 'page-left=0', '-o', 'page-right=0', '-o', 'page-top=0', '-o', 'page-bottom=0', txt], { timeout: 20000 }, (err2, o2, e2) => {
          setTimeout(() => fs.unlink(txt, () => {}), 60000);
          done(err2 && new Error(String(e2 || err2.message).trim()));
        });
      });
    }
  });
}
function printEscposTcp(lines) {
  return new Promise((ok, no) => {
    if (!cfg.host) return no(new Error('PRINTER_HOST is not set'));
    const sock = net.connect({ host: cfg.host, port: cfg.tcpPort });
    sock.setTimeout(6000);
    sock.on('connect', () => sock.end(escpos(lines)));
    sock.on('close', hadErr => { if (!hadErr) ok(); });
    sock.on('timeout', () => { sock.destroy(); no(new Error('printer did not answer (offline?)')); });
    sock.on('error', e => no(new Error('printer offline or unreachable: ' + e.code)));
  });
}
const isSameComputer = addr => { addr = String(addr || '').replace(/^::ffff:/, ''); return addr === '::1' || /^127\./.test(addr); };

// ---- server ----
http.createServer(async (req, res) => {
  if (!isLocal(req.socket.remoteAddress)) return send(res, 403, { error: 'local network only' });
  const url = new URL(req.url, 'http://x');
  // Let the page print even when it was opened as a file (its origin is then "null").
  if (req.headers.origin === 'null') {
    res.setHeader('Access-Control-Allow-Origin', 'null');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Pair-Token');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html'))
      return send(res, 200, fs.readFileSync(PAGE), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/health')
      return send(res, 200, { app: 'paper-time-machine', printMode: cfg.mode, cut: cfg.cut, printer: cfg.mode === 'escpos-tcp' ? (cfg.host || null) : (cfg.printer || null), sameComputer: isSameComputer(req.socket.remoteAddress) });
    if (req.method === 'POST' && url.pathname === '/api/print') {
      // This computer can print without the pairing code; phones on the Wi-Fi need it.
      if (!isSameComputer(req.socket.remoteAddress) && req.headers['x-pair-token'] !== cfg.token) { console.log('  Print refused: wrong pairing code from ' + req.socket.remoteAddress); return send(res, 401, { error: 'wrong pairing code' }); }
      if (cfg.mode === 'off') return send(res, 503, { error: 'direct printing is turned off in .env' });
      const body = JSON.parse(await readBody(req, 400000));
      if (!body.job || !Array.isArray(body.lines) || body.lines.length > 3000) return send(res, 400, { error: 'bad print job' });
      const now = Date.now();
      for (const [k, t] of recent) if (now - t > 120000) recent.delete(k);
      if (recent.has(body.job)) return send(res, 200, { status: 'queued', duplicate: true });
      recent.set(body.job, now);
      try {
        await (cfg.mode === 'escpos-tcp' ? printEscposTcp(body.lines) : printSystem(body.lines));
      } catch (e) { recent.delete(body.job); console.log(new Date().toLocaleTimeString() + '  Print FAILED: ' + e.message); return send(res, 502, { error: e.message }); }
      console.log(new Date().toLocaleTimeString() + '  Sent ' + body.lines.length + ' lines to ' + (cfg.mode === 'escpos-tcp' ? cfg.host : cfg.printer));
      // Neither path can confirm the paper came out, so we only say it was queued.
      return send(res, 200, { status: 'queued' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 500, { error: e.message }); }
}).listen(cfg.port, '0.0.0.0', async () => {
  if (cfg.mode === 'system') cfg.printer = await findReceiptPrinter();
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\nPaper Time Machine bridge is running.');
  console.log('Open on your phone (same Wi-Fi):');
  for (const ip of ips) console.log('   http://' + ip + ':' + cfg.port);
  console.log('Pairing code: ' + cfg.token + (env.PAIR_TOKEN ? '' : '   (set PAIR_TOKEN in .env to keep it the same)'));
  if (cfg.mode === 'system') console.log(cfg.printer ? 'Receipt printer: ' + cfg.printer + (cfg.cut ? ' (auto-cut on)' : '') : 'No receipt printer found yet. Plug in the Rongta, add it in System Settings > Printers & Scanners, then restart this.');
  else console.log('Print mode: ' + cfg.mode + (cfg.host ? ' -> ' + cfg.host + ':' + cfg.tcpPort : '') + (cfg.cut ? ', auto-cut on' : ''));
  console.log('On this computer, open http://localhost:' + cfg.port);
  console.log('Leave this window open while printing. Press Ctrl+C to stop.\n');
});
