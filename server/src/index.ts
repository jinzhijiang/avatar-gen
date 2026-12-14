import crypto from 'node:crypto';
import http from 'node:http';
import { ApiGender, generateAvatarSvg, renderAvatarPng } from './avatar';

const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';

const MIN_SIZE = 64;
const MAX_SIZE = 1024;
const DEFAULT_SIZE = 300;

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

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = http.createServer((req, res) => {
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
    const format = (url.searchParams.get('f') || 'svg').trim().toLowerCase();
    const gender = parseGender(url.searchParams.get('gender'));

    if (format !== 'svg' && format !== 'png') {
      sendJson(res, 400, { error: 'Invalid format `f`. Expected `svg` or `png`.' });
      return;
    }

    try {
      const svg = generateAvatarSvg({ id, gender, width, height });
      const cacheControl = hasExplicitId
        ? 'public, max-age=31536000, immutable'
        : 'no-store';

      if (format === 'png') {
        const png = renderAvatarPng(svg);
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Content-Length': png.length,
          'Cache-Control': cacheControl,
          'X-Avatar-Id': id,
        });
        res.end(req.method === 'HEAD' ? undefined : png);
        return;
      }

      const buf = Buffer.from(svg, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Length': buf.length,
        'Cache-Control': cacheControl,
        'X-Avatar-Id': id,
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
