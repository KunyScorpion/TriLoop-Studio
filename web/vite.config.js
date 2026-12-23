import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const EXPORTS_DIR = fileURLToPath(new URL('../exports', import.meta.url));
const REFERENCES_DIR = fileURLToPath(new URL('../references', import.meta.url));
const PUBLIC_REFS_DIR = fileURLToPath(new URL('./public/refs', import.meta.url));

const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const REF_EXT_ORDER = ['.jpg', '.png', '.jpeg', '.webp'];

function listImageFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  try {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .filter((name) => Boolean(IMAGE_MIME_TYPES[path.extname(name).toLowerCase()]));
  } catch {
    return [];
  }
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(JSON.stringify(payload));
}

function resolveRefEntry(rawInput) {
  const cleaned = path.basename(String(rawInput || '').trim());
  if (!cleaned || cleaned === '.' || cleaned === '..') return null;

  const sources = [
    { dir: PUBLIC_REFS_DIR, urlPrefix: '/refs', source: 'public/refs' },
    { dir: REFERENCES_DIR, urlPrefix: '/references', source: 'references' },
  ];

  const lowerCleaned = cleaned.toLowerCase();
  const hasKnownExt = Boolean(IMAGE_MIME_TYPES[path.extname(cleaned).toLowerCase()]);

  for (const src of sources) {
    const files = listImageFiles(src.dir);
    if (files.length === 0) continue;

    // 1. 大文字小文字無視の完全一致
    const exact = files.find((f) => f.toLowerCase() === lowerCleaned);
    if (exact) {
      const baseName = path.basename(exact, path.extname(exact));
      return {
        name: baseName,
        filename: exact,
        url: `${src.urlPrefix}/${encodeURIComponent(exact)}`,
        source: src.source,
      };
    }

    // 2. 拡張子省略時の優先探索 (.jpg / .png / .jpeg / .webp)
    if (!hasKnownExt) {
      for (const ext of REF_EXT_ORDER) {
        const candidate = `${lowerCleaned}${ext}`;
        const matched = files.find((f) => f.toLowerCase() === candidate);
        if (matched) {
          const baseName = path.basename(matched, path.extname(matched));
          return {
            name: baseName,
            filename: matched,
            url: `${src.urlPrefix}/${encodeURIComponent(matched)}`,
            source: src.source,
          };
        }
      }
    }
  }

  return null;
}

function streamImageFile(req, res, filePath, safeName) {
  const ext = path.extname(safeName).toLowerCase();
  const mime = IMAGE_MIME_TYPES[ext];
  if (!mime) {
    res.statusCode = 403;
    res.end('Unsupported file type');
    return true;
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return false;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'no-cache');
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

/**
 * 参照画像の一覧・解決・配信ミドルウェア
 * - GET /api/refs : web/public/refs/ (優先) と ../references/ の画像一覧
 * - GET /api/resolve-ref?name=<name> : 404を出さずに実在ファイルURLを解決
 * - GET /refs/<filename> : public/refs/ に無ければ ../references/ へフォールバック
 * - GET /references/<filename> : ../references/ から直接配信
 */
function serveReferencesPlugin() {
  return {
    name: 'ai-modeler-serve-references',
    configureServer(server) {
      // 参照画像一覧API
      server.middlewares.use('/api/refs', (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
          return;
        }
        const seen = new Set();
        const refs = [];
        const sources = [
          { dir: PUBLIC_REFS_DIR, urlPrefix: '/refs', source: 'public/refs' },
          { dir: REFERENCES_DIR, urlPrefix: '/references', source: 'references' },
        ];
        for (const src of sources) {
          const files = listImageFiles(src.dir).sort((a, b) => a.localeCompare(b, 'ja'));
          for (const filename of files) {
            const baseName = path.basename(filename, path.extname(filename));
            const key = baseName.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            refs.push({
              name: baseName,
              filename,
              url: `${src.urlPrefix}/${encodeURIComponent(filename)}`,
              source: src.source,
            });
          }
        }
        sendJson(res, 200, { ok: true, refs });
      });

      // 参照画像パス解決API（未存在でもHTTP 200で404ネットワークエラーを防ぐ）
      server.middlewares.use('/api/resolve-ref', (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = reqUrl.searchParams.get('name') || '';
        const resolved = resolveRefEntry(rawName);
        if (resolved) {
          sendJson(res, 200, {
            ok: true,
            found: true,
            name: resolved.name,
            filename: resolved.filename,
            url: resolved.url,
            source: resolved.source,
          });
        } else {
          sendJson(res, 200, {
            ok: true,
            found: false,
            name: rawName,
          });
        }
      });

      // /refs/<filename> フォールバック（public/refs 優先で Vite 静的配信へ委譲）
      server.middlewares.use('/refs/', (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = decodeURIComponent(reqUrl.pathname.replace(/^\/+/, ''));
        const safeName = path.basename(rawName);
        if (!safeName || safeName !== rawName) {
          res.statusCode = 400;
          res.end('Invalid filename');
          return;
        }
        const publicPath = path.join(PUBLIC_REFS_DIR, safeName);
        if (fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
          next();
          return;
        }
        const fallbackPath = path.join(REFERENCES_DIR, safeName);
        if (streamImageFile(req, res, fallbackPath, safeName)) {
          return;
        }
        next();
      });

      // 既存の /references/<filename> 配信
      server.middlewares.use('/references/', (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = decodeURIComponent(reqUrl.pathname.replace(/^\/+/, ''));
        const safeName = path.basename(rawName);
        if (!safeName || safeName !== rawName) {
          res.statusCode = 400;
          res.end('Invalid filename');
          return;
        }
        const filePath = path.join(REFERENCES_DIR, safeName);
        if (!streamImageFile(req, res, filePath, safeName)) {
          res.statusCode = 404;
          res.end('Not Found');
        }
      });
    },
  };
}

/**
 * ファイル名を安全にサニタイズし、必ず .glb 拡張子を付与する
 */
function sanitizeGlbName(rawName) {
  const fallback = 'model.glb';
  if (!rawName || typeof rawName !== 'string') return fallback;
  const base = path.basename(rawName.trim()).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!base || base === '.' || base === '..') return fallback;
  return base.toLowerCase().endsWith('.glb') ? base : `${base}.glb`;
}

/**
 * Blender Live Watch 直結のバイナリ .GLB ローカル保存ミドルウェア
 * POST /api/save-glb?name=model.glb
 */
function saveGlbPlugin() {
  return {
    name: 'ai-modeler-save-glb',
    configureServer(server) {
      server.middlewares.use('/api/save-glb', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }

        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const filename = sanitizeGlbName(reqUrl.searchParams.get('name'));
        const targetPath = path.join(EXPORTS_DIR, filename);
        const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;

        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('error', (err) => {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: err.message }));
        });
        req.on('end', () => {
          try {
            const buffer = Buffer.concat(chunks);
            if (buffer.length === 0) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ ok: false, error: 'リクエストボディが空です' }));
              return;
            }

            fs.mkdirSync(EXPORTS_DIR, { recursive: true });
            // Live Watch が書き込み途中のファイルを読まないようアトミックに置換
            fs.writeFileSync(tmpPath, buffer);
            fs.renameSync(tmpPath, targetPath);

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                ok: true,
                filename,
                relativePath: `exports/${filename}`,
                path: targetPath,
                bytes: buffer.length,
              })
            );
          } catch (err) {
            try {
              if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
            } catch {
              // 一時ファイル削除失敗は無視
            }
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: err.message }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveGlbPlugin(), serveReferencesPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
});
