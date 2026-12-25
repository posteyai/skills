const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'skills', 'postey', 'scripts', 'postey.js');
const { isPrivateAddress } = require(CLI);

function run(args, env = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'postey-net-'));
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: home,
      env: { PATH: '', HOME: home, POSTEY_API_KEY: 'mk_dummy', ...env },
    });
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.on('close', (code) => resolve({ code, body: JSON.parse(stdout) }));
  });
}

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, '127.0.0.1', () =>
      resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });

test('private addresses are recognised in every IPv4 and IPv6 form', () => {
  for (const ip of [
    '127.0.0.1', '10.1.2.3', '100.64.0.1', '169.254.169.254', '172.31.0.1', '192.168.1.1', '0.0.0.0',
    '::', '::1', 'fe80::1', 'fe80::1%en0', 'fd00::1', '::ffff:7f00:1', '::ffff:169.254.169.254',
    '::127.0.0.1', '64:ff9b::7f00:1', '64:ff9b:1::7f00:1', '::ffff:0:7f00:1', 'fec0::1', '2002:7f00:1::',
  ]) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111', '::ffff:8.8.8.8', '64:ff9b::808:808']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('video transcribe refuses private URLs before looking for its tools', async () => {
  for (const url of ['http://[::ffff:169.254.169.254]/x', 'http://localhost./x', 'http://[::]/x', 'http://0x7f.1/x']) {
    const { code, body } = await run(['video', 'transcribe', '--input', url]);
    assert.equal(code, 1, url);
    assert.match(body.error, /private, loopback or link-local/, url);
  }
  const ok = await run(['video', 'transcribe', '--input', 'https://8.8.8.8/v.mp4']);
  assert.match(ok.body.error, /Missing required tools/);
});

test('media:upload never sends the API key to another origin', async () => {
  const other = [];
  const b = await listen((req, res) => {
    other.push(req.headers);
    res.end('{}');
  });
  const a = await listen((req, res) => {
    req.resume();
    res.writeHead(307, { location: `${b.origin}/steal` });
    res.end();
  });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'postey-net-')), 'x.png');
  fs.writeFileSync(file, Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  try {
    const { code, body } = await run(['media:upload', '--file', file, '--platform', 'X'], { POSTEY_API_BASE: a.origin });
    assert.equal(code, 1);
    assert.match(body.error, /redirected to another site/);
    assert.deepEqual(other, []);
  } finally {
    a.server.close();
    b.server.close();
  }
});

test('a bad POSTEY_API_BASE does not stop commands that make no request', async () => {
  const { code } = await run(['config:show'], { POSTEY_API_BASE: 'srvr.postey.ai/v1' });
  assert.equal(code, 0);
});

test('upload polling follows a same-origin redirect and refuses a cross-origin one', async () => {
  const { pollUpload } = require('../skills/postey/scripts/mediaValidator.js');
  const other = [];
  const b = await listen((req, res) => { other.push(req.headers); res.end('{}'); });
  const a = await listen((req, res) => {
    if (req.url === '/moved') return res.end(JSON.stringify({ status: 'completed', result: { url: 'u' } }));
    res.writeHead(307, { location: req.url.includes('/evil/') ? `${b.origin}/steal` : '/moved' });
    res.end();
  });
  process.env.POSTEY_UPLOAD_POLL_MS = '5';
  const auth = { header: 'X-API-Key', value: 'mk_dummy' };
  try {
    assert.deepEqual(await pollUpload(a.origin, auth, 'ok'), { upload_id: 'ok', url: 'u' });
    await assert.rejects(pollUpload(a.origin, auth, 'evil'), { code: 'CROSS_ORIGIN_REDIRECT' });
    assert.deepEqual(other, []);
  } finally {
    delete process.env.POSTEY_UPLOAD_POLL_MS;
    a.server.close();
    b.server.close();
  }
});

test('an OAuth refresh token is never sent to another origin', async () => {
  const other = [];
  const b = await listen((req, res) => { other.push(req.url); res.end('{}'); });
  const a = await listen((req, res) => {
    req.resume();
    res.writeHead(307, { location: `${b.origin}/steal` });
    res.end();
  });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'postey-net-'));
  const dir = path.join(home, '.config', 'postey');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
    oauth: { access_token: 'x', refresh_token: 'r', client_id: 'c', expires_at: 1 },
  }), { mode: 0o600 });
  const file = path.join(home, 'x.png');
  fs.writeFileSync(file, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  try {
    const { body } = await run(['media:upload', '--file', file, '--platform', 'X'], {
      HOME: home, POSTEY_API_KEY: '', POSTEY_API_BASE: a.origin, POSTEY_OAUTH_TOKEN_URL: `${a.origin}/token`,
    });
    assert.match(body.error, /redirected to another site/);
    assert.deepEqual(other, []);
  } finally {
    a.server.close();
    b.server.close();
  }
});
