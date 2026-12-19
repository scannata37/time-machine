#!/usr/bin/env node
// Paper Time Machine print bridge.
// Runs on the computer that is connected to the Rongta printer. It serves the app on your home
// network, fetches archive results from the Library of Congress, and sends print jobs to the printer.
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
function printSystem(text) {
  return new Promise((ok, no) => {
    const file = path.join(os.tmpdir(), 'ptm-' + Date.now() + '.txt');
    fs.writeFileSync(file, text);
    const done = (err) => { setTimeout(() => fs.unlink(file, () => {}), 60000); err ? no(err) : ok(); };
    if (process.platform === 'win32') {
      const ps = '$t = Get-Content -Raw -LiteralPath $env:PTM_FILE; ' + (cfg.printer ? '$t | Out-Printer -Name $env:PTM_PRINTER' : '$t | Out-Printer');
      execFile('powershell.exe', ['-NoProfile', '-Command', ps], { env: { ...process.env, PTM_FILE: file, PTM_PRINTER: cfg.printer }, timeout: 20000 }, done);
    } else {
      const args = cfg.printer ? ['-d', cfg.printer, file] : [file];
      execFile('lp', args, { timeout: 20000 }, done);
    }
  });
}
function printEscposTcp(text) {
  return new Promise((ok, no) => {
    if (!cfg.host) return no(new Error('PRINTER_HOST is not set'));
    const ESC = '\x1b', GS = '\x1d';
    let data = ESC + '@' + text.replace(/\n/g, '\n') + '\n\n\n\n';
    if (cfg.cut) data += GS + 'V' + '\x42' + '\x00'; // partial cut with feed, only when CUT=1
    const sock = net.connect({ host: cfg.host, port: cfg.tcpPort });
    sock.setTimeout(6000);
    sock.on('connect', () => sock.end(Buffer.from(data, 'latin1')));
    sock.on('close', hadErr => { if (!hadErr) ok(); });
    sock.on('timeout', () => { sock.destroy(); no(new Error('printer did not answer (offline?)')); });
    sock.on('error', e => no(new Error('printer offline or unreachable: ' + e.code)));
  });
}

// ---- server ----
http.createServer(async (req, res) => {
  if (!isLocal(req.socket.remoteAddress)) return send(res, 403, { error: 'local network only' });
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html'))
      return send(res, 200, fs.readFileSync(PAGE), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/health')
      return send(res, 200, { app: 'paper-time-machine', printMode: cfg.mode, cut: cfg.cut });
    if (req.method === 'GET' && url.pathname === '/api/search') {
      const u = url.searchParams.get('u') || '';
      if (!u.startsWith('https://www.loc.gov/collections/chronicling-america/?')) return send(res, 400, { error: 'only Chronicling America searches' });
      const r = await fetch(u, { headers: { 'User-Agent': 'PaperTimeMachine/1.0 (personal keepsake app)' } });
      if (!r.ok) return send(res, 502, { error: 'archive answered ' + r.status });
      const j = await r.json();
      return send(res, 200, { pagination: j.pagination, results: j.results || [] });
    }
    if (req.method === 'POST' && url.pathname === '/api/print') {
      if (req.headers['x-pair-token'] !== cfg.token) return send(res, 401, { error: 'wrong pairing code' });
      if (cfg.mode === 'off') return send(res, 503, { error: 'direct printing is turned off in .env' });
      const body = JSON.parse(await readBody(req, 65536));
      if (!body.job || !Array.isArray(body.lines) || body.lines.length > 400) return send(res, 400, { error: 'bad print job' });
      const now = Date.now();
      for (const [k, t] of recent) if (now - t > 120000) recent.delete(k);
      if (recent.has(body.job)) return send(res, 200, { status: 'queued', duplicate: true });
      recent.set(body.job, now);
      const text = body.lines.map(toAscii).join('\n') + '\n';
      try {
        await (cfg.mode === 'escpos-tcp' ? printEscposTcp(text) : printSystem(text));
      } catch (e) { recent.delete(body.job); return send(res, 502, { error: e.message }); }
      // Neither path can confirm the paper came out, so we only say it was queued.
      return send(res, 200, { status: 'queued' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 500, { error: e.message }); }
}).listen(cfg.port, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\nPaper Time Machine bridge is running.');
  console.log('Open on your phone (same Wi-Fi):');
  for (const ip of ips) console.log('   http://' + ip + ':' + cfg.port);
  console.log('Pairing code: ' + cfg.token + (env.PAIR_TOKEN ? '' : '   (set PAIR_TOKEN in .env to keep it the same)'));
  console.log('Print mode: ' + cfg.mode + (cfg.printer ? ' -> ' + cfg.printer : '') + (cfg.host ? ' -> ' + cfg.host + ':' + cfg.tcpPort : '') + (cfg.cut ? ', auto-cut on' : ''));
  console.log('Leave this window open while printing. Press Ctrl+C to stop.\n');
});
