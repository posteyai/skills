const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const CLI_PATH = path.resolve(__dirname, '..', 'skills', 'postey', 'scripts', 'postey.js');
const { checkMagic, pdfFacts, checkAgainstLimits } = require('../skills/postey/scripts/mediaValidator');

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = (n = 2000) => Buffer.concat([PNG_HEAD, Buffer.alloc(n - PNG_HEAD.length)]);
const pdf = ({ pages = 1, encrypt = false } = {}) =>
  Buffer.from(
    '%PDF-1.4\n' +
      Array.from({ length: pages }, (_, i) => `${i + 1} 0 obj\n<< /Type /Page /Parent 99 0 R >>\nendobj\n`).join('') +
      `trailer\n<< /Root 1 0 R${encrypt ? ' /Encrypt 7 0 R' : ''} >>\n%%EOF\n`,
    'latin1',
  );

const LIMITS = (over = {}) => ({
  platforms: {
    twitter: {
      image: { max_bytes: 5_000_000 },
      gif: { max_bytes: 15_000_000 },
      video: { max_bytes: 512_000_000 },
      pdf: { max_bytes: 100_000_000, max_pages: 100 },
      ...over,
    },
  },
});

// One local server plays the API and S3. `opts.limits` null = /media/limits answers 404.
function startServer(opts) {
  const log = [];
  let polls = 0;
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    try {
      for await (const c of req) chunks.push(c);
    } catch {
      return;
    }
    const body = Buffer.concat(chunks);
    log.push({ method: req.method, path: req.url.split('?')[0] });
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url === '/media/limits') return opts.limits ? json(200, opts.limits) : json(404, { detail: 'nope' });
    if (req.url === '/media/chunked/init/direct') {
      return json(201, {
        upload_id: 'up1',
        chunk_size: 30 * 1024 * 1024,
        total_chunks: 1,
        presigned_urls: [{ part_number: 1, upload_url: `${base}/s3/part1?sig=x` }],
      });
    }
    if (req.url.startsWith('/s3/')) {
      res.writeHead(200, { ETag: '"e1"' });
      return res.end();
    }
    if (req.url === '/media/chunked/up1/progress') return json(200, {});
    if (req.url === '/media/chunked/up1/complete') {
      if (opts.completeFlaky > 0) {
        opts.completeFlaky--;
        return json(503, { detail: 'try again' });
      }
      return opts.async ? json(202, { upload_id: 'up1', status: 'processing', filename: 'f' }) : json(200, { media_id: 'old', url: 'https://cdn/old' });
    }
    if (req.url === '/media/chunked/up1/status') {
      polls++;
      if (polls < 3) return json(200, { upload_id: 'up1', status: 'processing' });
      return opts.fail
        ? json(200, { upload_id: 'up1', status: 'failed', error_code: 'pdf_encrypted' })
        : json(200, { upload_id: 'up1', status: 'completed', result: { media_id: 'm1', url: 'https://cdn/m1' } });
    }
    return json(500, { error: 'unexpected', url: req.url });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, log, base: `http://127.0.0.1:${server.address().port}` })));
}

function run(base, file, home) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI_PATH, 'media:upload', '--file', file, '--platform', 'X'], {
      env: { ...process.env, HOME: home, POSTEY_API_KEY: 'k', POSTEY_API_BASE: base, POSTEY_UPLOAD_POLL_MS: '5' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.on('close', (code) => resolve({ code, stdout }));
  });
}

async function withUpload(name, content, opts, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content);
  const srv = await startServer(opts);
  try {
    await fn({ ...srv, file, dir, paths: () => srv.log.map((e) => `${e.method} ${e.path}`) });
  } finally {
    srv.server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('checkMagic: png bytes under a .png name pass, text under a .png name fails', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magic-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.png'), png());
    fs.writeFileSync(path.join(dir, 'b.png'), 'not an image at all');
    fs.writeFileSync(path.join(dir, 'c.xyz'), 'anything');
    assert.equal(checkMagic(path.join(dir, 'a.png')), null);
    assert.match(checkMagic(path.join(dir, 'b.png')), /does not look like a PNG/i);
    assert.equal(checkMagic(path.join(dir, 'c.xyz')), null, 'unknown types are not sniffed');
    fs.writeFileSync(path.join(dir, 'd.mov'), Buffer.from('0000000c6d6f6f760000000000', 'hex'));
    assert.equal(checkMagic(path.join(dir, 'd.mov')), null, 'QuickTime may start with moov');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pdfFacts reads /Encrypt and the page count; unknown when pages cannot be counted', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.pdf'), pdf({ pages: 3 }));
    fs.writeFileSync(path.join(dir, 'b.pdf'), pdf({ pages: 1, encrypt: true }));
    fs.writeFileSync(path.join(dir, 'c.pdf'), '%PDF-1.5\n%%EOF\n');
    assert.deepEqual(pdfFacts(path.join(dir, 'a.pdf')), { encrypted: false, pages: 3 });
    assert.equal(pdfFacts(path.join(dir, 'b.pdf')).encrypted, true);
    assert.equal(pdfFacts(path.join(dir, 'c.pdf')).pages, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('pdfFacts: a bare /Encrypt word is not encryption; a redefined page object counts once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf2-'));
  try {
    const plain = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Page >>\nendobj\n(the word /Encrypt in a string)\ntrailer\n<< /Root 1 0 R >>\n', 'latin1');
    const updated = Buffer.concat([pdf({ pages: 2 }), Buffer.from('2 0 obj\n<< /Type /Page /Parent 99 0 R /Rotate 90 >>\nendobj\n', 'latin1')]);
    fs.writeFileSync(path.join(dir, 'a.pdf'), plain);
    fs.writeFileSync(path.join(dir, 'b.pdf'), updated);
    assert.equal(pdfFacts(path.join(dir, 'a.pdf')).encrypted, false);
    assert.equal(pdfFacts(path.join(dir, 'b.pdf')).pages, 2);
    const inStream = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length 30 >>\nstream\n/Encrypt 7 0 R\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
    fs.writeFileSync(path.join(dir, 'c.pdf'), inStream);
    assert.equal(pdfFacts(path.join(dir, 'c.pdf')).encrypted, false, 'text in a stream is not encryption');
    const twice = Buffer.concat([pdf({ pages: 3 }), Buffer.from('%%EOF\n', 'latin1')]);
    fs.writeFileSync(path.join(dir, 'd.pdf'), twice);
    assert.equal(pdfFacts(path.join(dir, 'd.pdf')).pages, null, 'an incrementally updated file has an unknown count');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkAgainstLimits: size and page caps from the server win; null caps are ignored', () => {
  const l = LIMITS({ image: { max_bytes: 1000 }, pdf: { max_bytes: null, max_pages: 2 } });
  assert.equal(checkAgainstLimits(l, 'twitter', 'image', 2000, null).length, 0, 'converted by the server');
  assert.equal(checkAgainstLimits({ platforms: { linkedin: { image: { max_bytes: 1000 } } } }, 'linkedin', 'image', 2000, null).length, 1);
  assert.equal(checkAgainstLimits(l, 'twitter', 'image', 500, null).length, 0);
  assert.equal(checkAgainstLimits(l, 'twitter', 'pdf', 10, 3).length, 1);
  assert.equal(checkAgainstLimits(l, 'twitter', 'pdf', 10, null).length, 0);
  assert.equal(checkAgainstLimits(null, 'twitter', 'image', 2000, null).length, 0);
});

test('a small file goes init/direct, never the relay', async () => {
  await withUpload('a.png', png(), { limits: LIMITS() }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 0, r.stdout);
    assert.ok(paths().includes('POST /media/chunked/init/direct'));
    assert.ok(!paths().some((p) => p.includes('/media/unlinked')));
  });
});

test('a renamed file is refused before any upload starts', async () => {
  await withUpload('a.png', 'plain text', { limits: LIMITS() }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /PNG/);
    assert.ok(!paths().some((p) => p.includes('init')));
  });
});

test('an encrypted PDF is refused before any upload starts', async () => {
  await withUpload('a.pdf', pdf({ encrypt: true }), { limits: LIMITS() }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /encrypt|password/i);
    assert.ok(!paths().some((p) => p.includes('init')));
  });
});

test('a PDF over the server page cap is refused', async () => {
  const limits = LIMITS({ pdf: { max_bytes: 100_000_000, max_pages: 2 } });
  await withUpload('a.pdf', pdf({ pages: 3 }), { limits }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /pages/i);
    assert.ok(!paths().some((p) => p.includes('init')));
  });
});

const MP4 = (n) => Buffer.concat([Buffer.from('00000018667479706d703432', 'hex'), Buffer.alloc(n - 12)]);

test('a server size cap smaller than the local table wins', async () => {
  await withUpload('a.mp4', MP4(3000), { limits: LIMITS({ video: { max_bytes: 1000 } }) }, async ({ base, file, dir }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /too large|limit/i);
  });
});

test('an image over the platform cap still uploads where the server converts it (X, Bluesky)', async () => {
  await withUpload('a.png', png(3000), { limits: LIMITS({ image: { max_bytes: 1000 } }) }, async ({ base, file, dir }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 0, r.stdout);
  });
});

test('limits that cannot be fetched fall back to the local table and the upload goes on', async () => {
  await withUpload('a.png', png(), { limits: null }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 0, r.stdout);
    assert.ok(paths().includes('POST /media/chunked/up1/complete'));
  });
});

test('a 202 from complete is polled on /status until completed, then the result is printed', async () => {
  await withUpload('a.png', png(), { limits: LIMITS(), async: true }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 0, r.stdout);
    assert.equal(paths().filter((p) => p === 'GET /media/chunked/up1/status').length, 3);
    assert.equal(JSON.parse(r.stdout).url, 'https://cdn/m1');
  });
});

test('a 5xx from complete is retried, then the upload finishes', async () => {
  await withUpload('a.png', png(), { limits: LIMITS(), completeFlaky: 1 }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 0, r.stdout);
    assert.equal(paths().filter((p) => p === 'POST /media/chunked/up1/complete').length, 2);
  });
});

test('a failed upload prints its error_code and exits 1', async () => {
  await withUpload('a.png', png(), { limits: LIMITS(), async: true, fail: true }, async ({ base, file, dir }) => {
    const r = await run(base, file, dir);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /pdf_encrypted/);
  });
});

test('a server without async complete (200 with a url) is returned as before, with no polling', async () => {
  await withUpload('a.png', png(), { limits: LIMITS() }, async ({ base, file, dir, paths }) => {
    const r = await run(base, file, dir);
    assert.equal(JSON.parse(r.stdout).url, 'https://cdn/old');
    assert.ok(!paths().some((p) => p.endsWith('/status')));
  });
});
