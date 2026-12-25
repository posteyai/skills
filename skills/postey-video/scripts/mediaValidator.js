'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const MIME_TYPES = {
  '.mp4':  'video/mp4',
  '.mov':  'video/quicktime',
  '.avi':  'video/x-msvideo',
  '.webm': 'video/webm',
  '.mkv':  'video/x-matroska',
  '.3gp':  'video/3gpp',
  '.flv':  'video/x-flv',
  '.wmv':  'video/x-ms-wmv',
  '.m4v':  'video/mp4',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png':  'image/png',
  '.gif':  'image/gif',
  '.webp': 'image/webp',
  '.pdf':  'application/pdf',
};

// Per-platform media constraints (ported from MediaValidatorSingleton)
const PLATFORM_MEDIA_CONSTRAINTS = {
  X: {
    video: {
      maxSizeBytes: 512 * 1024 * 1024,
      maxDurationSeconds: 140,
      minDurationSeconds: 0.5,
      allowedMimeTypes: ['video/mp4', 'video/quicktime'],
      maxWidth: 1920, maxHeight: 1200,
      minWidth: 32,   minHeight: 32,
      maxFrameRate: 60,
    },
    image: {
      maxSizeBytes: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    },
    gif: {
      maxSizeBytes: 15 * 1024 * 1024,
      allowedMimeTypes: ['image/gif'],
    },
  },
  INSTAGRAM: {
    video: {
      maxSizeBytes: 650 * 1024 * 1024,
      maxDurationSeconds: 90,
      minDurationSeconds: 3,
      allowedMimeTypes: ['video/mp4', 'video/quicktime'],
      maxWidth: 1920, maxHeight: 1920,
      minWidth: 320,  minHeight: 320,
      maxFrameRate: 60,
      minAspectRatio: 9 / 16,
      maxAspectRatio: 16 / 9,
    },
    image: {
      maxSizeBytes: 8 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png'],
      minAspectRatio: 4 / 5,
      maxAspectRatio: 1.91,
    },
  },
  TIKTOK: {
    video: {
      maxSizeBytes: 287 * 1024 * 1024,
      maxDurationSeconds: 600,
      minDurationSeconds: 3,
      allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
      maxWidth: 4096, maxHeight: 4096,
      minWidth: 360,  minHeight: 360,
      maxFrameRate: 60,
    },
    image: {
      maxSizeBytes: 20 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
  },
  LINKEDIN: {
    video: {
      maxSizeBytes: 5 * 1024 * 1024 * 1024,
      maxDurationSeconds: 900,
      minDurationSeconds: 3,
      allowedMimeTypes: ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm'],
      maxWidth: 4096, maxHeight: 2304,
      minWidth: 256,  minHeight: 144,
    },
    image: {
      maxSizeBytes: 100 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif'],
    },
  },
  YOUTUBE: {
    video: {
      maxSizeBytes: 128 * 1024 * 1024 * 1024,
      maxDurationSeconds: 43200,
      minDurationSeconds: 1,
      allowedMimeTypes: [
        'video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/webm',
        'video/x-matroska', 'video/3gpp', 'video/x-flv', 'video/x-ms-wmv',
      ],
      maxWidth: 7680, maxHeight: 4320,
      minWidth: 240,  minHeight: 144,
    },
    image: {
      maxSizeBytes: 2 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif'],
    },
  },
  BLUESKY: {
    video: {
      maxSizeBytes: 50 * 1024 * 1024,
      maxDurationSeconds: 60,
      minDurationSeconds: 1,
      allowedMimeTypes: ['video/mp4', 'video/quicktime', 'video/webm'],
      maxWidth: 1920, maxHeight: 1920,
      minWidth: 240,  minHeight: 240,
      maxFrameRate: 60,
    },
    image: {
      maxSizeBytes: 1 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
    },
  },
  THREADS: {
    video: {
      maxSizeBytes: 100 * 1024 * 1024,
      maxDurationSeconds: 90,
      minDurationSeconds: 1,
      allowedMimeTypes: ['video/mp4', 'video/quicktime'],
      maxWidth: 1920, maxHeight: 1920,
      minWidth: 320,  minHeight: 320,
    },
    image: {
      maxSizeBytes: 8 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png'],
    },
  },
};

function detectMediaCategory(mimeType) {
  if (mimeType === 'image/gif') return 'gif';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType === 'application/pdf') return 'pdf';
  return 'unknown';
}

function getVideoInfo(filePath) {
  const result = spawnSync('ffprobe', [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_streams',
    '-show_format',
    filePath,
  ], { encoding: 'utf8' });

  if (result.status !== 0 || !result.stdout) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function validateMedia(filePath, platform, errorFn, { serverLimits = false } = {}) {
  const constraints = PLATFORM_MEDIA_CONSTRAINTS[platform];
  if (!constraints) return;

  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
  const category = detectMediaCategory(mimeType);
  if (category === 'pdf') return; // size, pages and encryption come from the server limits
  const limits = constraints[category] || constraints.video;
  if (!limits) return;

  const issues = [];

  // With server limits, size and format are the server's call; the table below is the fallback.
  if (!serverLimits && limits.maxSizeBytes && stat.size > limits.maxSizeBytes) {
    const mb = (stat.size / 1024 / 1024).toFixed(1);
    const maxMb = (limits.maxSizeBytes / 1024 / 1024).toFixed(0);
    issues.push(`File too large: ${mb} MB (max ${maxMb} MB for ${platform} ${category})`);
  }

  if (!serverLimits && limits.allowedMimeTypes && !limits.allowedMimeTypes.includes(mimeType)) {
    const allowed = limits.allowedMimeTypes.map(m => m.split('/')[1]).join(', ');
    issues.push(`Unsupported format ${ext} (${mimeType}) for ${platform} ${category}. Allowed: ${allowed}`);
  }

  if (issues.length > 0) {
    errorFn('Media validation failed', { platform, category, file: path.basename(filePath), issues });
    return;
  }

  if (category !== 'video') return;

  // ffprobe availability check
  const probeCheck = spawnSync('ffprobe', ['-version'], { encoding: 'utf8' });
  if (probeCheck.status !== 0) return;

  const info = getVideoInfo(filePath);
  if (!info) return;

  const videoStream = (info.streams || []).find(s => s.codec_type === 'video');
  const format = info.format || {};
  const durationSeconds = parseFloat(format.duration || 0);
  const videoIssues = [];

  if (limits.maxDurationSeconds && durationSeconds > limits.maxDurationSeconds)
    videoIssues.push(`Duration too long: ${durationSeconds.toFixed(1)}s (max ${limits.maxDurationSeconds}s)`);
  if (limits.minDurationSeconds && durationSeconds > 0 && durationSeconds < limits.minDurationSeconds)
    videoIssues.push(`Duration too short: ${durationSeconds.toFixed(1)}s (min ${limits.minDurationSeconds}s)`);

  if (videoStream) {
    const w = videoStream.width || 0;
    const h = videoStream.height || 0;

    if (limits.maxWidth  && w > limits.maxWidth)  videoIssues.push(`Width too large: ${w}px (max ${limits.maxWidth}px)`);
    if (limits.maxHeight && h > limits.maxHeight) videoIssues.push(`Height too large: ${h}px (max ${limits.maxHeight}px)`);
    if (limits.minWidth  && w > 0 && w < limits.minWidth)  videoIssues.push(`Width too small: ${w}px (min ${limits.minWidth}px)`);
    if (limits.minHeight && h > 0 && h < limits.minHeight) videoIssues.push(`Height too small: ${h}px (min ${limits.minHeight}px)`);

    if (w > 0 && h > 0) {
      const aspect = w / h;
      if (limits.minAspectRatio && aspect < limits.minAspectRatio)
        videoIssues.push(`Aspect ratio too narrow: ${aspect.toFixed(2)} (min ${limits.minAspectRatio.toFixed(2)})`);
      if (limits.maxAspectRatio && aspect > limits.maxAspectRatio)
        videoIssues.push(`Aspect ratio too wide: ${aspect.toFixed(2)} (max ${limits.maxAspectRatio.toFixed(2)})`);
    }

    if (limits.maxFrameRate) {
      const fpsStr = videoStream.r_frame_rate || videoStream.avg_frame_rate || '';
      const [num, den] = fpsStr.split('/').map(Number);
      const fps = den && den > 0 ? num / den : num || 0;
      if (fps > limits.maxFrameRate)
        videoIssues.push(`Frame rate too high: ${fps.toFixed(1)} fps (max ${limits.maxFrameRate} fps)`);
    }
  }

  if (videoIssues.length > 0) {
    errorFn('Media validation failed', { platform, category, file: path.basename(filePath), issues: videoIssues });
  }
}

// ---------------------------------------------------------------------------
// MD132: preflight from GET /v1/media/limits, magic bytes and a PDF read.
// Every check here fails open: a file the CLI cannot read or classify is sent,
// because the server stays the authority.
// ---------------------------------------------------------------------------

const KIND_LABEL = { jpeg: 'JPEG', png: 'PNG', gif: 'GIF', webp: 'WebP', mp4: 'MP4', mov: 'MOV', pdf: 'PDF' };
const EXT_KIND = {
  '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.gif': 'gif', '.webp': 'webp',
  '.mp4': 'mp4', '.m4v': 'mp4', '.mov': 'mov', '.pdf': 'pdf',
};

function matchesKind(kind, head) {
  const at = (off, s) => head.length >= off + s.length && head.toString('latin1', off, off + s.length) === s;
  switch (kind) {
    case 'jpeg': return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case 'png': return head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'gif': return at(0, 'GIF87a') || at(0, 'GIF89a');
    case 'webp': return at(0, 'RIFF') && at(8, 'WEBP');
    case 'mp4': return at(4, 'ftyp');
    // QuickTime may start with an atom other than ftyp.
    case 'mov': return at(4, 'ftyp') || at(4, 'moov') || at(4, 'mdat') || at(4, 'wide') || at(4, 'free') || at(4, 'skip');
    case 'pdf': return at(0, '%PDF-');
    default: return true;
  }
}

// null when the first bytes agree with the extension (or the extension is not one we sniff).
function checkMagic(filePath) {
  const kind = EXT_KIND[path.extname(filePath).toLowerCase()];
  if (!kind) return null;
  let head = Buffer.alloc(16);
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      head = head.subarray(0, fs.readSync(fd, head, 0, 16, 0));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
  if (matchesKind(kind, head)) return null;
  return `${path.basename(filePath)} does not look like a ${KIND_LABEL[kind]} file: its first bytes are something else. Check the file was not renamed or truncated.`;
}

const PDF_READ_CAP = 256 * 1024 * 1024;

// { encrypted, pages } from a plain read of the file. pages is null when it cannot be counted
// (page objects inside compressed object streams); callers must treat null as unknown.
function pdfFacts(filePath) {
  try {
    const size = fs.statSync(filePath).size;
    if (size > PDF_READ_CAP) return { encrypted: false, pages: null };
    const buf = fs.readFileSync(filePath);
    const edge = 8192;
    const ends = buf.length <= 2 * edge
      ? buf.toString('latin1')
      : buf.toString('latin1', 0, edge) + '\n' + buf.toString('latin1', buf.length - edge);
    // The reference the trailer or an xref-stream dictionary holds. A match counts only when
    // `trailer` or `/XRef` sits next to it, so the same text inside page content does not.
    let encrypted = false;
    for (const m of ends.matchAll(/\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/g)) {
      // The text since the last object boundary, and up to the next stream or object end.
      const before = ends.slice(Math.max(0, m.index - 600), m.index).split(/endstream|endobj/).pop();
      const after = ends.slice(m.index, m.index + 300).split(/stream|endobj/)[0];
      if (/trailer|\/XRef/.test(before + after)) {
        encrypted = true;
        break;
      }
    }
    // Page objects counted once per object number, so an incremental update that redefines
    // an object does not count it twice.
    const text = buf.toString('latin1');
    const pageObjects = new Set();
    for (const m of text.matchAll(/(\d+)\s+\d+\s+obj\b/g)) {
      const end = text.indexOf('endobj', m.index);
      const body = text.slice(m.index, end === -1 ? m.index + 2000 : Math.min(end, m.index + 4000));
      if (/\/Type\s*\/Page(?![A-Za-z])/.test(body)) pageObjects.add(m[1]);
    }
    // An incrementally updated file can keep page objects that are no longer in the page tree,
    // so its count is unknown (a linearized file has two %%EOF by design).
    const updated = (text.match(/%%EOF/g) || []).length > 1 && !/\/Linearized/.test(text.slice(0, 1024));
    const matches = pageObjects.size && !updated ? [...pageObjects] : null;
    return { encrypted, pages: matches ? matches.length : null };
  } catch {
    return { encrypted: false, pages: null };
  }
}

// Issues (strings) for a file of `category` against the server's limits for `mediaPlatform`.
// Null or missing caps are ignored; limits === null (not fetched) yields no issues.
// The server converts oversized images and GIFs for these platforms, so the platform cap
// is an output cap, not an input limit.
const CONVERTING_PLATFORMS = new Set(['twitter', 'bluesky']);

function checkAgainstLimits(limits, mediaPlatform, category, size, pages) {
  const spec = limits && limits.platforms && limits.platforms[mediaPlatform] && limits.platforms[mediaPlatform][category];
  if (!spec) return [];
  const issues = [];
  const mb = (n) => (n / 1024 / 1024).toFixed(1);
  const converted = CONVERTING_PLATFORMS.has(mediaPlatform) && (category === 'image' || category === 'gif');
  if (spec.max_bytes && size > spec.max_bytes && !converted) {
    issues.push(`File too large: ${mb(size)} MB (limit ${mb(spec.max_bytes)} MB for ${mediaPlatform} ${category})`);
  }
  if (category === 'pdf' && spec.max_pages && pages && pages > spec.max_pages) {
    issues.push(`Too many pages: ${pages} (limit ${spec.max_pages} for ${mediaPlatform})`);
  }
  return issues;
}

// fetch() drops Authorization on a cross-origin redirect but forwards X-API-Key and
// POST bodies, so follow only redirects that stay on the first URL's origin.
async function sameOriginFetch(url, options = {}) {
  const { origin } = new URL(url);
  let next = url;
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(next, { ...options, redirect: 'manual' });
    const location = res.headers.get('location');
    if (![301, 302, 303, 307, 308].includes(res.status) || !location) return res;
    const target = new URL(location, next);
    if (target.origin !== origin) {
      throw Object.assign(
        new Error('The API redirected to another site; refusing to send your credentials there'),
        { code: 'CROSS_ORIGIN_REDIRECT', redirectedTo: target.origin },
      );
    }
    if (res.status < 307 && options.method && options.method !== 'GET') return res;
    next = target.href;
  }
  throw new Error('Too many redirects from the API');
}

// GET /media/limits; null on any failure (old server, network, bad body).
async function fetchLimits(apiBase, auth) {
  try {
    const res = await sameOriginFetch(`${apiBase}/media/limits`, {
      headers: { [auth.header]: auth.value },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body && typeof body.platforms === 'object' ? body : null;
  } catch {
    return null;
  }
}

const TERMINAL_FAILURES = new Set(['failed', 'cancelled', 'expired']);
const POLL_TIMEOUT_MS = 15 * 60 * 1000;

// After /complete answered 202 (media worker still running): poll /status until it is
// completed (returns its `result`, which carries `url`) or failed (returns { failed }).
async function pollUpload(apiBase, auth, uploadId) {
  const base = Number(process.env.POSTEY_UPLOAD_POLL_MS) || 1000;
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let wait = base;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait * 1.5, base * 3);
    let body = null;
    try {
      const res = await sameOriginFetch(`${apiBase}/media/chunked/${uploadId}/status`, {
        headers: { [auth.header]: auth.value },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) body = await res.json();
    } catch (e) {
      if (e.code === 'CROSS_ORIGIN_REDIRECT') throw e;
      body = null; // a missed poll is not a failed upload
    }
    if (!body) continue;
    const status = String(body.status || '').toLowerCase();
    if (status === 'completed') return { upload_id: uploadId, ...(body.result || {}) };
    if (TERMINAL_FAILURES.has(status)) return { failed: { status, error_code: body.error_code || null } };
  }
  return { failed: { status: 'timeout', error_code: null } };
}

module.exports = {
  validateMedia, MIME_TYPES, PLATFORM_MEDIA_CONSTRAINTS,
  checkMagic, pdfFacts, checkAgainstLimits, fetchLimits, pollUpload, sameOriginFetch,
};
