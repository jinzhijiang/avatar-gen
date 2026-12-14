import crypto from 'node:crypto';
import http from 'node:http';
import {
  ApiGender,
  generateAvatarSvg,
  renderAvatarJpg,
  renderAvatarPng,
} from './avatar';
import {
  generateGuofengSvg,
  renderGuofengJpg,
  renderGuofengPng,
} from './guofeng';

const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

const MIN_SIZE = 64;
const MAX_SIZE = 1024;
const DEFAULT_SIZE = 300;
const JPEG_QUALITY = 85;

type AvatarFormat = 'svg' | 'png' | 'jpg';
type AvatarStyle = 'default' | 'guofeng';

function parseDimension(raw: string | null): number {
  if (!raw) return DEFAULT_SIZE;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed)) return DEFAULT_SIZE;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, parsed));
}

function parseGender(raw: string | null): ApiGender {
  const val = (raw || 'all').trim().toLowerCase();
  if (val === 'male' || val === '1') return 'male';
  if (val === 'female' || val === '2') return 'female';
  return 'all';
}

function parseFormat(raw: string | null): AvatarFormat | null {
  const val = (raw || 'svg').trim().toLowerCase();
  if (val === 'svg') return 'svg';
  if (val === 'png') return 'png';
  if (val === 'jpg' || val === 'jpeg') return 'jpg';
  return null;
}

function parseStyle(raw: string | null): AvatarStyle | null {
  const val = (raw || 'default').trim().toLowerCase();
  if (val === 'default') return 'default';
  if (val === 'guofeng') return 'guofeng';
  return null;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = http.createServer(async (req, res) => {
  if (!req.url) {
    sendJson(res, 400, { error: 'Bad Request' });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/health') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/face') {
    const rawId = url.searchParams.get('id')?.trim();
    const hasExplicitId = Boolean(rawId);
    const id = rawId || crypto.randomUUID();
    const width = parseDimension(url.searchParams.get('w'));
    const height = parseDimension(url.searchParams.get('h'));
    const format = parseFormat(url.searchParams.get('f'));
    const style = parseStyle(url.searchParams.get('style'));
    const gender = parseGender(url.searchParams.get('gender'));

    if (!format) {
      sendJson(res, 400, { error: 'Invalid format `f`. Expected `svg`, `png`, or `jpg`.' });
      return;
    }

    if (!style) {
      sendJson(res, 400, { error: 'Invalid style `style`. Expected `default` or `guofeng`.' });
      return;
    }

    try {
      const options = { id, gender, width, height };
      const cacheControl = hasExplicitId
        ? 'public, max-age=31536000, immutable'
        : 'no-store';
      const commonHeaders = {
        'Cache-Control': cacheControl,
        'X-Avatar-Id': id,
        'X-Avatar-Style': style,
      };

      if (format === 'jpg') {
        const jpg =
          style === 'guofeng'
            ? await renderGuofengJpg(options, JPEG_QUALITY)
            : await renderAvatarJpg(generateAvatarSvg(options), JPEG_QUALITY);
        res.writeHead(200, {
          ...commonHeaders,
          'Content-Type': 'image/jpeg',
          'Content-Length': jpg.length,
        });
        res.end(req.method === 'HEAD' ? undefined : jpg);
        return;
      }

      if (format === 'png') {
        const png =
          style === 'guofeng'
            ? await renderGuofengPng(options)
            : renderAvatarPng(generateAvatarSvg(options));
        res.writeHead(200, {
          ...commonHeaders,
          'Content-Type': 'image/png',
          'Content-Length': png.length,
        });
        res.end(req.method === 'HEAD' ? undefined : png);
        return;
      }

      const svg =
        style === 'guofeng'
          ? generateGuofengSvg(options)
          : generateAvatarSvg(options);
      const buf = Buffer.from(svg, 'utf8');
      res.writeHead(200, {
        ...commonHeaders,
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Length': buf.length,
      });
      res.end(req.method === 'HEAD' ? undefined : buf);
      return;
    } catch (err) {
      console.error('Failed to generate avatar:', err);
      sendJson(res, 500, { error: 'Failed to generate avatar' });
      return;
    }
  }

  sendJson(res, 404, { error: 'Not Found' });
});

server.listen(PORT, HOST, () => {
  console.log(`avatar-gen server listening on http://${HOST}:${PORT}`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
