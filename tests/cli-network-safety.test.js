const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const dns = require('node:dns');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'skills', 'postey', 'scripts', 'postey.js');
const { isPrivateAddress, publicOnlyProxy } = require(CLI);

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'postey-net-'));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));
const tempDir = () => fs.mkdtempSync(path.join(ROOT, 'd-'));

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function run(args, env = {}) {
  const home = tempDir();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: home,
      env: { PATH: '', HOME: home, POSTEY_API_KEY: 'mk_dummy', ...env },
      timeout: 60_000,
    });
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.on('close', (code, signal) => (signal
      ? reject(new Error(`stopped by ${signal}: ${args.join(' ')}`))
      : resolve({ code, body: JSON.parse(stdout) })));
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

// Sends one request through the proxy, as a tool that fetches a URL would.
function viaProxy(proxy, url, method = 'GET') {
  const { hostname, port } = new URL(proxy);
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, method, path: url, agent: false });
    req.on('error', reject);
    req.on('connect', (res, socket) => { socket.destroy(); resolve({ status: res.statusCode }); });
    req.on('response', (res) => {
      let body = '';
      res.on('data', (d) => (body += d)).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.end();
  });
}

test('the download proxy passes public sites and refuses private addresses, however they are reached', async (t) => {
  let hits = 0;
  const site = await listen((req, res) => {
    hits += 1;
    if (req.url === '/go') return res.writeHead(302, { location: 'http://169.254.169.254/latest/' }).end();
    res.end(`host=${req.headers.host}`);
  });
  const sitePort = site.server.address().port;
  // A public name whose second answer is private, as in DNS rebinding.
  const answers = { 'public.test': ['203.0.113.7'], 'rebind.test': ['203.0.113.7', '127.0.0.1'], 'mixed.test': [['203.0.113.7', '10.0.0.1']] };
  const lookup = dns.lookup;
  t.mock.method(dns, 'lookup', (host, options, done) => {
    const list = answers[host];
    if (!list) return lookup(host, options, done);
    const found = [].concat(list.length > 1 ? list.shift() : list[0]);
    setImmediate(done, null, found.map((address) => ({ address, family: 4 })));
  });
  const connect = net.Socket.prototype.connect;
  const dialled = [];
  t.mock.method(net.Socket.prototype, 'connect', function (...args) {
    const o = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (!o.lookup) return connect.apply(this, args);
    // Stand in for the internet: let the real check answer, then dial the test site.
    const swapped = (host, options, done) => o.lookup(host, options, (err, found) => {
      if (err) return done(err);
      dialled.push(options.all ? found[0].address : found);
      options.all ? done(null, [{ address: '127.0.0.1', family: 4 }]) : done(null, '127.0.0.1', 4);
    });
    return connect.call(this, { ...o, port: sitePort, lookup: swapped });
  });

  const proxy = await publicOnlyProxy();
  try {
    assert.deepEqual((await viaProxy(proxy.url, 'http://public.test/v.mp4')).body, 'host=public.test');
    const hop = await viaProxy(proxy.url, 'http://public.test/go');
    assert.equal(hop.status, 302);
    assert.equal((await viaProxy(proxy.url, hop.headers.location)).status, 502);
    assert.equal((await viaProxy(proxy.url, 'public.test:443', 'CONNECT')).status, 200);
    assert.deepEqual(dialled, ['203.0.113.7', '203.0.113.7', '203.0.113.7']);

    assert.equal((await viaProxy(proxy.url, 'http://rebind.test/')).status, 200);
    const seen = hits;
    for (const [url, method] of [
      ['http://rebind.test/'], ['http://mixed.test/'], ['http://127.0.0.1/'], ['http://0x7f.1/'], ['http://[::1]/'],
      ['http://[::ffff:169.254.169.254]/'], ['/not-a-url'],
      ['rebind.test:443', 'CONNECT'], [`127.0.0.1:${sitePort}`, 'CONNECT'], ['[::1]:443', 'CONNECT'],
    ]) assert.equal((await viaProxy(proxy.url, url, method)).status, 502, `${method || 'GET'} ${url}`);
    assert.equal(hits, seen, 'a refused request must not reach any server');
  } finally {
    proxy.close();
    site.server.close();
  }
});

// Stand-ins for yt-dlp and ffmpeg that record how they were started.
function fakeTools(names) {
  const bin = tempDir();
  const log = path.join(bin, 'log');
  const recorder = path.join(bin, 'record.js');
  fs.writeFileSync(recorder, `
const [name, ...args] = process.argv.slice(2);
const proxies = Object.fromEntries(Object.entries(process.env).filter(([k]) => /_proxy$/i.test(k)));
require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify({
  name, args, proxies, cwd: process.cwd(), files: require('fs').readdirSync('.'),
  POSTEY_API_KEY: process.env.POSTEY_API_KEY, NUMBA_CHROME_TRACE: process.env.NUMBA_CHROME_TRACE }) + '\\n');
process.exit(args.includes('--print') ? 0 : 3);
`);
  for (const name of names) {
    fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec '${process.execPath}' '${recorder}' ${name} "$@"\n`, { mode: 0o755 });
  }
  return { PATH: `${bin}:/usr/bin:/bin`, calls: () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

const NO_USER_PROXY = { http_proxy: '', https_proxy: '', all_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '', ALL_PROXY: '' };
const allThree = (url) => ({ http_proxy: url, https_proxy: url, all_proxy: url });
const transcribe = (env) => run(['video', 'transcribe', '--input', 'https://8.8.8.8/v.mp4', '--output-dir', 'out'], { ...NO_USER_PROXY, ...env });
const videoPost = (url, env) =>
  run(['video', 'post', '--video', url, '--text', 'x', '--platforms', 'INSTAGRAM', '--account-id', '1'], { ...NO_USER_PROXY, ...env });

test('downloads go through the proxy and start outside the project directory', async () => {
  const tools = fakeTools(['yt-dlp', 'ffmpeg', 'whisper']);
  const { code, body } = await transcribe({ PATH: tools.PATH, no_proxy: '*' });
  assert.equal(code, 1);
  assert.match(body.error, /'yt-dlp' exited with code 3/);
  const calls = tools.calls();
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.match(c.proxies.http_proxy, /^http:\/\/127\.0\.0\.1:\d+$/);
    // all_proxy covers ftp:// links; no_proxy and the capitals would switch the guard off.
    assert.deepEqual(c.proxies, allThree(c.proxies.http_proxy));
    assert.equal(c.POSTEY_API_KEY, undefined);
    // yt-dlp runs the yt-dlp.conf it finds here, so nothing may be here.
    assert.deepEqual(c.files, []);
    assert.equal(fs.existsSync(c.cwd), false, 'the temporary directory is removed');
  }
  const { args } = calls[1];
  const option = (flag) => args[args.indexOf(flag) + 1];
  assert.ok(path.isAbsolute(option('-o')) && path.basename(path.dirname(option('-o'))) === 'out', option('-o'));
  // A playlist can name tcp:// addresses, and rtmp:// links start another program: neither uses the proxy.
  assert.equal(option('--downloader-args'), 'ffmpeg_i:-protocol_whitelist file');
  assert.match(option('-f'), /\)\[protocol~='\^\(http\|m3u8\|ism\)'\]$/);
});

test('a proxy the user set is used by every tool that supports it', async () => {
  for (const name of ['HTTPS_PROXY', 'http_proxy', 'ALL_PROXY']) {
    const tools = fakeTools(['yt-dlp', 'ffmpeg', 'whisper']);
    const NO_PROXY = 'localhost,127.0.0.1';
    await transcribe({ PATH: tools.PATH, NO_PROXY, [name]: 'http://proxy.corp:3128' });
    await videoPost('https://8.8.8.8/v.mp4', { PATH: tools.PATH, NO_PROXY, [name]: 'proxy.corp:3128' });
    const calls = tools.calls();
    assert.deepEqual(calls.map((c) => c.name), ['yt-dlp', 'yt-dlp', 'ffmpeg']);
    // No NO_PROXY: with it, a link that redirects to localhost would skip the proxy.
    for (const { proxies } of calls) assert.deepEqual(proxies, allThree('http://proxy.corp:3128'), name);
  }
});

test('ffmpeg keeps the guard when the user has a SOCKS proxy, which it cannot use', async () => {
  const tools = fakeTools(['yt-dlp', 'ffmpeg', 'whisper']);
  const ALL_PROXY = 'socks5://proxy.corp:1080';
  await transcribe({ PATH: tools.PATH, ALL_PROXY });
  await videoPost('https://8.8.8.8/v.mp4', { PATH: tools.PATH, ALL_PROXY });
  const [ytDlp, , ffmpeg] = tools.calls();
  assert.equal(ytDlp.proxies.https_proxy, ALL_PROXY);
  assert.match(ffmpeg.proxies.http_proxy, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(ffmpeg.proxies.ALL_PROXY, undefined);
});

test('video post checks the URL it takes a cover from', async () => {
  const tools = fakeTools(['ffmpeg']);
  const refused = await videoPost('https://169.254.169.254/v.mp4', { PATH: tools.PATH });
  assert.equal(refused.code, 1);
  assert.match(refused.body.error, /private, loopback or link-local/);
  await videoPost('https://8.8.8.8/v.mp4', { PATH: tools.PATH });
  const calls = tools.calls();
  assert.equal(calls.length, 1, 'ffmpeg must not run for the private URL');
  assert.match(calls[0].proxies.http_proxy, /^http:\/\/127\.0\.0\.1:\d+$/);
  // Before -i, so that it applies to the input: no playlist format may be read.
  const [flag, formats] = calls[0].args;
  assert.equal(flag, '-format_whitelist');
  assert.doesNotMatch(formats, /hls|dash|concat|sdp|rtsp/);
});

test('whisper ignores a trace file named by a downloaded project', async () => {
  const tools = fakeTools(['ffmpeg', 'whisper']);
  const file = path.join(tempDir(), 'v.mp4');
  fs.writeFileSync(file, 'x');
  await run(['video', 'transcribe', '--input', file], { PATH: tools.PATH });
  assert.equal(tools.calls().at(-1).NUMBA_CHROME_TRACE, '');
});

test('a video title cannot make ImageMagick read a file', () => {
  const { _buildThumbnail } = require('../skills/postey/scripts/videoUtils.js');
  const dir = tempDir();
  const args = path.join(dir, 'args');
  fs.writeFileSync(path.join(dir, 'ffmpeg'), '#!/bin/sh\nfor a; do out=$last; last=$a; done\necho x > "$out"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'magick'), `#!/bin/sh\nprintf '%s\\n' "$@" > '${args}'\nfor a; do last=$a; done\necho x > "$last"\n`, { mode: 0o755 });
  const { PATH } = process.env;
  process.env.PATH = `${dir}:/usr/bin:/bin`;
  try {
    _buildThumbnail('v.mp4', { thumbText: '@/etc/passwd 100% \\n', outDir: dir });
  } finally {
    process.env.PATH = PATH;
  }
  assert.equal(fs.readFileSync(args, 'utf8').split('\n').at(-3), '\\@/etc/passwd 100\\% \\\\n');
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
  const file = path.join(tempDir(), 'x.png');
  fs.writeFileSync(file, PNG);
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

test('upload polling follows a same-origin redirect and refuses a cross-origin one', { timeout: 10_000 }, async () => {
  const { pollUpload } = require('../skills/postey/scripts/mediaValidator.js');
  const other = [];
  let evilPolls = 0;
  const b = await listen((req, res) => { other.push(req.headers); res.end('{}'); });
  const a = await listen((req, res) => {
    if (req.url === '/moved') return res.end(JSON.stringify({ status: 'completed', result: { url: 'u' } }));
    // Ends the polling loop if the refusal ever breaks. It would otherwise run for 15 minutes.
    if (req.url.includes('/evil/') && evilPolls++) return res.end(JSON.stringify({ status: 'failed' }));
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
  const home = tempDir();
  const dir = path.join(home, '.config', 'postey');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
    oauth: { access_token: 'x', refresh_token: 'r', client_id: 'c', expires_at: 1 },
  }), { mode: 0o600 });
  const file = path.join(home, 'x.png');
  fs.writeFileSync(file, PNG);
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

test('every request to the API or the sign-in server goes through the redirect check', () => {
  const direct = fs.readFileSync(CLI, 'utf8').split('\n').filter((l) => /(^|[^\w.])fetch\(/.test(l));
  assert.equal(direct.length, 1, direct.join('\n'));
  assert.match(direct[0], /part\.upload_url/, 'the one plain fetch sends a file chunk, with no credential, to storage');
});
