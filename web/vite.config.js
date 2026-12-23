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

function sanitizeSceneId(rawScene) {
  if (!rawScene || typeof rawScene !== 'string') return null;
  const trimmed = rawScene.trim();
  if (!trimmed) return null;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed) ? trimmed : null;
}

/**
 * /refs/*・/references/* 用の安全なサブパス検証（1階層または <sceneId>/<filename> の2階層のみ許可）
 */
function parseSafeRefSubPath(rawPathname) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(String(rawPathname || '').replace(/^\/+/, ''));
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\\')) return null;

  const segments = decoded.split('/');
  if (segments.length < 1 || segments.length > 2) return null;

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return null;
  }

  if (segments.length === 2 && !sanitizeSceneId(segments[0])) {
    return null;
  }

  const filename = segments[segments.length - 1];
  if (!filename || path.basename(filename) !== filename) {
    return null;
  }

  return { segments, filename };
}

function resolveContainedPath(baseDir, segments) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  const prefix = resolvedBase.endsWith(path.sep) ? resolvedBase : `${resolvedBase}${path.sep}`;
  if (!resolvedTarget.startsWith(prefix)) return null;
  return resolvedTarget;
}

function buildRefSources(sceneId) {
  const sources = [];
  if (sceneId) {
    const encodedScene = encodeURIComponent(sceneId);
    sources.push(
      {
        dir: path.join(PUBLIC_REFS_DIR, sceneId),
        urlPrefix: `/refs/${encodedScene}`,
        source: `public/refs/${sceneId}`,
        scoped: true,
      },
      {
        dir: path.join(REFERENCES_DIR, sceneId),
        urlPrefix: `/references/${encodedScene}`,
        source: `references/${sceneId}`,
        scoped: true,
      }
    );
  }
  sources.push(
    { dir: PUBLIC_REFS_DIR, urlPrefix: '/refs', source: 'public/refs', scoped: false },
    { dir: REFERENCES_DIR, urlPrefix: '/references', source: 'references', scoped: false }
  );
  return sources;
}

function resolveRefEntry(rawInput, sceneId = null) {
  const cleaned = path.basename(String(rawInput || '').trim());
  if (!cleaned || cleaned === '.' || cleaned === '..') return null;

  const sources = buildRefSources(sceneId);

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

function collectRefsFromSources(sources) {
  const seen = new Set();
  const refs = [];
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
  return refs;
}

/**
 * 参照画像の一覧・解決・配信ミドルウェア
 * - GET /api/refs?scene=<sceneId> : シーン別サブフォルダ優先、0件時のみ直下フォールバック
 * - GET /api/resolve-ref?name=<name>&scene=<sceneId> : 404を出さずに実在ファイルURLを解決
 * - GET /refs/[<sceneId>/]<filename> : public/refs/ に無ければ ../references/ へフォールバック
 * - GET /references/[<sceneId>/]<filename> : ../references/ から直接配信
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
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const sceneId = sanitizeSceneId(reqUrl.searchParams.get('scene'));
        const allSources = buildRefSources(sceneId);

        let refs = [];
        if (sceneId) {
          // シーン専用フォルダを優先探索し、1件以上あればそれのみを返す
          const scopedSources = allSources.filter((s) => s.scoped);
          refs = collectRefsFromSources(scopedSources);
          if (refs.length === 0) {
            const fallbackSources = allSources.filter((s) => !s.scoped);
            refs = collectRefsFromSources(fallbackSources);
          }
        } else {
          refs = collectRefsFromSources(allSources.filter((s) => !s.scoped));
        }
        sendJson(res, 200, { ok: true, scene: sceneId, refs });
      });

      // 参照画像パス解決API（未存在でもHTTP 200で404ネットワークエラーを防ぐ）
      server.middlewares.use('/api/resolve-ref', (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const rawName = reqUrl.searchParams.get('name') || '';
        const sceneId = sanitizeSceneId(reqUrl.searchParams.get('scene'));
        const resolved = resolveRefEntry(rawName, sceneId);
        if (resolved) {
          sendJson(res, 200, {
            ok: true,
            found: true,
            scene: sceneId,
            name: resolved.name,
            filename: resolved.filename,
            url: resolved.url,
            source: resolved.source,
          });
        } else {
          sendJson(res, 200, {
            ok: true,
            found: false,
            scene: sceneId,
            name: rawName,
          });
        }
      });

      // /refs/[<sceneId>/]<filename> フォールバック（public/refs 優先で Vite 静的配信へ委譲）
      server.middlewares.use('/refs/', (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const parsed = parseSafeRefSubPath(reqUrl.pathname);
        if (!parsed) {
          res.statusCode = 400;
          res.end('Invalid filename');
          return;
        }
        const publicPath = resolveContainedPath(PUBLIC_REFS_DIR, parsed.segments);
        const fallbackPath = resolveContainedPath(REFERENCES_DIR, parsed.segments);
        if (!publicPath || !fallbackPath) {
          res.statusCode = 400;
          res.end('Invalid path');
          return;
        }
        if (fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
          next();
          return;
        }
        if (streamImageFile(req, res, fallbackPath, parsed.filename)) {
          return;
        }
        next();
      });

      // 既存の /references/[<sceneId>/]<filename> 配信
      server.middlewares.use('/references/', (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const parsed = parseSafeRefSubPath(reqUrl.pathname);
        if (!parsed) {
          res.statusCode = 400;
          res.end('Invalid filename');
          return;
        }
        const filePath = resolveContainedPath(REFERENCES_DIR, parsed.segments);
        if (!filePath) {
          res.statusCode = 400;
          res.end('Invalid path');
          return;
        }
        if (!streamImageFile(req, res, filePath, parsed.filename)) {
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
 * Live Watch が書き込み途中のファイルを読まないようアトミックに置換保存する
 */
function writeFileAtomic(targetPath, buffer) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // 一時ファイル削除失敗は無視
    }
    throw err;
  }
}

/**
 * Blender Live Watch 直結のバイナリ .GLB ローカル保存ミドルウェア
 * POST /api/save-glb?scene=<sceneId>&name=model.glb
 * シーン指定時は exports/<sceneId>/<filename> と exports/latest.glb の両方へアトミック出力する
 */
function saveGlbPlugin() {
  return {
    name: 'ai-modeler-save-glb',
    configureServer(server) {
      server.middlewares.use('/api/save-glb', (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
          return;
        }

        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const sceneId = sanitizeSceneId(reqUrl.searchParams.get('scene'));
        const filename = sanitizeGlbName(reqUrl.searchParams.get('name'));

        const targetPath = sceneId
          ? path.join(EXPORTS_DIR, sceneId, filename)
          : path.join(EXPORTS_DIR, filename);
        const relativePath = sceneId ? `exports/${sceneId}/${filename}` : `exports/${filename}`;
        const latestPath = path.join(EXPORTS_DIR, 'latest.glb');
        const latestRelativePath = 'exports/latest.glb';

        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('error', (err) => {
          sendJson(res, 500, { ok: false, error: err.message });
        });
        req.on('end', () => {
          try {
            const buffer = Buffer.concat(chunks);
            if (buffer.length === 0) {
              sendJson(res, 400, { ok: false, error: 'リクエストボディが空です' });
              return;
            }

            writeFileAtomic(targetPath, buffer);
            if (targetPath !== latestPath) {
              writeFileAtomic(latestPath, buffer);
            }

            sendJson(res, 200, {
              ok: true,
              scene: sceneId,
              filename,
              relativePath,
              latestRelativePath,
              path: targetPath,
              latestPath,
              bytes: buffer.length,
            });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: err.message });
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
